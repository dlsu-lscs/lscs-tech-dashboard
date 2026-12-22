import { afterAll, beforeEach, expect, test } from 'vitest';
import { createAuth, requireMember } from '../src/auth.ts';
import * as t from '../src/db/schema.ts';
import { assertLocal, createSession } from '../src/db/dev-session.ts';
import { close, config, db, reset } from './world.ts';

beforeEach(async () => void (await reset()));
afterAll(close);

const auth = createAuth(config, db);
const session = (cookie: string) => auth.api.getSession({ headers: new Headers({ cookie }) });

test('only verified emails of active members can create an account', async () => {
  await expect(
    requireMember(db, { email: 'Ana@dlsu.edu.ph', emailVerified: true }),
  ).resolves.toBeUndefined();
  await expect(
    requireMember(db, { email: 'ana@dlsu.edu.ph', emailVerified: false }),
  ).rejects.toThrow();
  await expect(
    requireMember(db, { email: 'gone@dlsu.edu.ph', emailVerified: true }),
  ).rejects.toThrow();
  await expect(
    requireMember(db, { email: 'stranger@dlsu.edu.ph', emailVerified: true }),
  ).rejects.toThrow();
});

test('Google sign-in asks for a DLSU account and nothing beyond the basics', async () => {
  const { url } = await auth.api.signInSocial({ body: { provider: 'google', callbackURL: '/' } });
  const query = new URL(url ?? '').searchParams;
  expect(query.get('hd')).toBe('dlsu.edu.ph');
  expect(query.get('scope')?.split(' ').sort()).toEqual(['email', 'openid', 'profile']);
  expect(query.get('redirect_uri')).toBe('http://localhost:3000/api/auth/callback/google');
});

test('a session cookie works only with a valid signature and before it expires', async () => {
  const { name, value } = await createSession(db, 'ana@dlsu.edu.ph', config.BETTER_AUTH_SECRET);
  expect((await session(`${name}=${value}`))?.user.email).toBe('ana@dlsu.edu.ph');
  const forged = await createSession(db, 'ana@dlsu.edu.ph', 'some-other-secret');
  expect(await session(`${forged.name}=${forged.value}`)).toBeNull();
  await db.update(t.session).set({ expiresAt: new Date(Date.now() - 1000) });
  expect(await session(`${name}=${value}`)).toBeNull();
});

test('the local sign-in shortcut refuses real databases', () => {
  expect(() => assertLocal('postgres://u:p@db.example.org/dashboard_dev')).toThrow();
  expect(() => assertLocal('postgres://u:p@localhost/dashboard')).toThrow();
  expect(() => assertLocal('postgres://u:p@localhost/dashboard_dev')).not.toThrow();
});
