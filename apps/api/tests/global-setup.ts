import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { connect } from '../src/db/client.ts';
import { migrationsFolder } from '../src/db/migrate.ts';
import { testDatabaseUrl } from './database-url.ts';

export default async function setup() {
  const { db, pool } = connect(testDatabaseUrl);
  await migrate(db, { migrationsFolder });
  await pool.end();
}
