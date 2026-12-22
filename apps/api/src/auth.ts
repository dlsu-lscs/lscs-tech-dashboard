import { drizzleAdapter } from '@better-auth/drizzle-adapter';
import { betterAuth } from 'better-auth';
import { APIError } from 'better-auth/api';
import { and, eq } from 'drizzle-orm';
import type { Config } from './config.ts';
import type { Database } from './db/client.ts';
import * as schema from './db/schema.ts';

export function createAuth(config: Config, db: Database) {
  return betterAuth({
    appName: 'LSCS Tech Dashboard',
    baseURL: config.BETTER_AUTH_URL,
    basePath: '/api/auth',
    secret: config.BETTER_AUTH_SECRET,
    database: drizzleAdapter(db, { provider: 'pg', schema, transaction: true }),
    socialProviders: {
      google: {
        clientId: config.GOOGLE_CLIENT_ID,
        clientSecret: config.GOOGLE_CLIENT_SECRET,
        hd: 'dlsu.edu.ph',
        prompt: 'select_account',
      },
    },
    session: { expiresIn: 60 * 60 * 24 * 7, updateAge: 60 * 60 * 24 },
    databaseHooks: {
      user: {
        create: {
          before: async (user) => {
            await requireMember(db, user);
          },
        },
      },
    },
  });
}
export type Auth = ReturnType<typeof createAuth>;

/** Google proves who someone is. The member list decides whether they get in. */
export async function requireMember(db: Database, user: { email: string; emailVerified: boolean }) {
  const member =
    user.emailVerified &&
    (await db.query.people.findFirst({
      where: and(eq(schema.people.email, user.email.toLowerCase()), eq(schema.people.active, true)),
    }));
  if (!member) throw new APIError('FORBIDDEN', { message: 'not_a_member' });
}
