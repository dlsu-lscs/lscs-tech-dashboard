export const testDatabaseUrl =
  process.env.TEST_DATABASE_URL ?? 'postgres://dashboard:local-only@127.0.0.1:5434/dashboard_test';

// Tests erase everything, so they only run on a database that is clearly for testing.
if (!new URL(testDatabaseUrl).pathname.endsWith('_test')) {
  throw new Error('Refusing to run: the test database name has to end in _test.');
}
