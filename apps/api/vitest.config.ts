import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globalSetup: './tests/global-setup.ts',
    // The files share one database, so they run one at a time.
    fileParallelism: false,
  },
});
