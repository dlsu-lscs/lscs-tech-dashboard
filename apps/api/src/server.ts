import { fromNodeHeaders } from 'better-auth/node';
import { createApp } from './app.ts';
import { createAuth } from './auth.ts';
import { loadConfig } from './config.ts';
import { connect } from './db/client.ts';
import { createCoreCheck } from './integrations/core-check.ts';
import { createDiscord } from './integrations/discord.ts';
import { createGithub, githubOff } from './integrations/github.ts';
import { startJobs } from './jobs.ts';

const config = loadConfig();
const { db, pool } = connect(config.DATABASE_URL);
// Without a listener, a dropped idle connection would stop the whole app.
pool.on('error', (error) =>
  console.error(JSON.stringify({ level: 'error', where: 'database pool', error: error.name })),
);
const checkWithCore = createCoreCheck(db, config, {
  // A database error's message can hold member data, so only our own messages are logged.
  onError: (error) => {
    const ours = error instanceof Error && !('query' in error);
    console.error(
      JSON.stringify({
        level: 'error',
        where: 'core check',
        error: ours ? error.message : 'unknown',
      }),
    );
  },
});
const auth = createAuth(config, db, checkWithCore);
// The GitHub App can't be set up without its settings, which are optional while it's off.
const github = config.INTEGRATIONS.includes('github') ? createGithub(config) : githubOff;

const app = createApp({
  config,
  db,
  github,
  auth,
  emailOf: async (req) =>
    (await auth.api.getSession({ headers: fromNodeHeaders(req.headers) }))?.user.email ?? null,
  checkWithCore,
});
const server = app.listen(config.PORT, (error) => {
  if (error) throw error;
  console.log(JSON.stringify({ level: 'info', message: 'API is running', port: config.PORT }));
});
const stopJobs = startJobs({ config, db, pool, github, discord: createDiscord(config) });

let stopping = false;
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.on(signal, () => {
    if (stopping) return;
    stopping = true;
    // Finish what's in progress, then close. Give up after 10 seconds.
    setTimeout(() => process.exit(1), 10_000).unref();
    server.close(() => {
      void stopJobs()
        .then(() => pool.end())
        .then(() => process.exit(0));
    });
  });
}
