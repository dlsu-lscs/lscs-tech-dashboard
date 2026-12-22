// Starts both apps on the test database, runs the browser tests, and stops them again.
// To run it beside your own copy, use other ports. The web app keeps the API's address from when
// it was built, so build with it too:
//   API_URL=http://127.0.0.1:4100 npm run build
//   E2E_WEB_PORT=3100 E2E_API_PORT=4100 npm run test:e2e
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { connect } from 'node:net';

const webPort = process.env.E2E_WEB_PORT ?? '3000';
const apiPort = process.env.E2E_API_PORT ?? '4000';
const site = `http://localhost:${webPort}`;
const env = {
  ...process.env,
  NODE_ENV: 'test',
  DATABASE_URL:
    process.env.TEST_DATABASE_URL ??
    'postgres://dashboard:local-only@127.0.0.1:5434/dashboard_test',
  BETTER_AUTH_SECRET: 'made-up-secret-for-tests-only-000000',
  BETTER_AUTH_URL: site,
  CYPRESS_BASE_URL: site,
  INTEGRATIONS: '',
};
const isTaken = (port) =>
  new Promise((resolve) => {
    const socket = connect(port, '127.0.0.1', () => resolve(socket.destroy() && true));
    socket.on('error', () => resolve(false));
  });
for (const port of [webPort, apiPort]) {
  if (await isTaken(port))
    throw new Error(`Port ${port} is in use. Stop the app that's using it first.`);
}
const node = (args, cwd, extra = {}) =>
  spawn('node', args, { cwd, env: { ...env, ...extra }, stdio: ['ignore', 'ignore', 'inherit'] });

spawnSync('node', ['src/db/migrate.ts'], { cwd: 'apps/api', env, stdio: 'inherit' });
const apps = [
  node(['--env-file=../../.env.example', 'src/server.ts'], 'apps/api', { PORT: apiPort }),
  node(['../../node_modules/next/dist/bin/next', 'start', '-p', webPort], 'apps/web', {
    NODE_ENV: 'production',
  }),
];
let code = 1;
try {
  let ready = false;
  for (let i = 0; i < 60 && !ready; i += 1) {
    ready = await fetch(`http://127.0.0.1:${webPort}/api/v1/health/ready`).then(
      (r) => r.ok,
      () => false,
    );
    if (!ready) await new Promise((resolve) => setTimeout(resolve, 500));
  }
  if (!ready) throw new Error('The apps did not start. Run "npm run build" first.');
  code =
    spawnSync('npx', ['cypress', 'run', '--quiet'], { cwd: 'apps/web', env, stdio: 'inherit' })
      .status ?? 1;
} finally {
  // Next.js sometimes stops serving but never exits, which would leave CI hanging.
  await Promise.all(
    apps.map(async (app) => {
      if (app.exitCode !== null || app.signalCode !== null) return;
      const exited = once(app, 'exit');
      app.kill();
      const force = setTimeout(() => app.kill('SIGKILL'), 5000);
      await exited;
      clearTimeout(force);
    }),
  );
}
process.exitCode = code;
