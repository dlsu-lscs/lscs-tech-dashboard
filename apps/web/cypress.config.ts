import { execFileSync } from 'node:child_process';
import { defineConfig } from 'cypress';

/** Runs one of the API's local-only scripts, which refuse any real database. */
const script = (name: string, ...args: string[]) =>
  execFileSync('node', [`../api/src/db/${name}.ts`, ...args], { encoding: 'utf8' });

export default defineConfig({
  e2e: {
    baseUrl: 'http://localhost:3000',
    supportFile: false,
    video: false,
    screenshotOnRunFailure: false,
    viewportWidth: 375,
    viewportHeight: 800,
    setupNodeEvents(on) {
      on('task', {
        seed: () => script('seed'),
        cookie: (who: string) =>
          /session_token=(\S+)/.exec(script('dev-session', who))?.[1] ?? null,
      });
    },
  },
});
