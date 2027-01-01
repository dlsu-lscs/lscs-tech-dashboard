import { afterAll, afterEach, beforeEach, expect, test } from 'vitest';
import { loadConfig } from '../src/config.ts';
import * as t from '../src/db/schema.ts';
import { hourly } from '../src/jobs.ts';
import { at, call, close, config, db, deliverable, reset, setNow, type World } from './world.ts';

let world: World;
const before = [...config.INTEGRATIONS];
beforeEach(async () => {
  world = await reset();
  // People are only added by hand while LSCS Core is off.
  config.INTEGRATIONS.splice(0, Infinity, 'github', 'discord');
});
afterEach(() => {
  config.INTEGRATIONS.splice(0, Infinity, ...before);
});
afterAll(close);

type Who = Parameters<typeof call>[0];
const add = (who: Who, members: object[], head = false) =>
  call(who, 'POST', '/admin/people', { head, members });
const person = (name: string, extra = {}) => ({
  name: `${name} New`,
  email: `${name}@dlsu.edu.ph`,
  ...extra,
});
const access = (who: Who, id: string, active: boolean) =>
  call(who, 'PUT', `/admin/people/${id}/access`, { active });
const asNew = (name: string) =>
  call(null, 'GET', '/me', undefined, { 'x-test-email': `${name}@dlsu.edu.ph` });

// --- Adding people ---

test('the division head adds members and heads, who can then use the dashboard', async () => {
  expect((await asNew('dana')).status).toBe(403);
  const added = await add('boss', [person('dana', { githubLogin: 'Dana-GH' }), person('eli')]);
  expect(added).toMatchObject({ status: 200, body: { added: 2, updated: 0 } });
  expect(await add('boss', [person('fay')], true)).toMatchObject({ body: { added: 1 } });

  expect((await asNew('dana')).body).toMatchObject({
    name: 'dana New',
    githubLogin: 'dana-gh',
    roles: { head: false },
  });
  expect((await asNew('fay')).body.roles.head).toBe(true);
  const people = (await call('boss', 'GET', '/admin/people')).body;
  expect(people.find((p: { name: string }) => p.name === 'eli New')).toMatchObject({
    active: true,
    position: 'MEM',
    committee: 'Technology Division',
  });
});

test('admins add members, but can’t make heads or change a head’s access', async () => {
  expect((await add('admin', [person('dana')])).body).toMatchObject({ added: 1 });
  expect((await add('admin', [person('eli')], true)).status).toBe(403);
  // Re-adding a head as a member would demote them, and re-adding themselves would do nothing new.
  expect((await add('admin', [{ name: 'Head', email: 'head@dlsu.edu.ph' }])).status).toBe(403);
  expect((await add('admin', [{ name: 'Boss', email: 'boss@dlsu.edu.ph' }])).status).toBe(403);
  expect((await asNew('eli')).status).toBe(403); // the refused batch added nobody
});

test('members, leads and signed-out visitors can’t add anyone', async () => {
  for (const who of ['ana', 'lead', 'head'] as const) {
    expect((await add(who, [person('dana')])).status).toBe(403);
  }
  expect((await add(null, [person('dana')])).status).toBe(401);
  expect((await asNew('dana')).status).toBe(403);
});

test('bad lists are refused as a whole, with a reason', async () => {
  const refused = async (members: object[], status = 400) => {
    const response = await add('boss', members);
    expect(response.status).toBe(status);
    expect((await asNew('dana')).status).toBe(403);
    return response.body.title as string;
  };
  await refused([person('dana', { email: 'dana@gmail.com' })]);
  await refused([person('dana'), person('dana')]);
  await refused([person('dana', { githubLogin: 'not valid!' })]);
  await refused([]);
  await db.insert(t.linkedAccounts).values({ personId: world.ids.ben, githubLogin: 'taken' });
  expect(await refused([person('dana'), person('eli', { githubLogin: 'Taken' })], 409)).toContain(
    'already linked',
  );
});

test('while LSCS Core is connected, people, access and roles are changed there instead', async () => {
  config.INTEGRATIONS.push('core');
  expect((await add('boss', [person('dana')])).status).toBe(409);
  expect((await access('boss', world.ids.ana, false)).status).toBe(409);
  const roles = { divisionHead: false, admin: true };
  expect((await call('boss', 'PUT', `/admin/people/${world.ids.ana}/roles`, roles)).status).toBe(
    409,
  );
  expect((await call('ana', 'GET', '/me')).body.roles.admin).toBe(false);
});

test('the division head can make a head a member again, and roles leave them a head', async () => {
  expect((await call('head', 'GET', '/me')).body.roles.head).toBe(true);
  const roles = { divisionHead: false, admin: true };
  await call('boss', 'PUT', `/admin/people/${world.ids.head}/roles`, roles);
  expect((await call('head', 'GET', '/me')).body.roles).toMatchObject({ head: true, admin: true });
  await add('boss', [{ name: 'Head', email: 'head@dlsu.edu.ph' }]);
  expect((await call('head', 'GET', '/me')).body.roles.head).toBe(false);
});

test('an admin adding someone again keeps the position they already have', async () => {
  await db.update(t.positions).set({ positionCode: 'AVP' });
  await add('admin', [{ name: 'Ana Again', email: 'ana@dlsu.edu.ph' }]);
  const people = (await call('boss', 'GET', '/admin/people')).body;
  expect(people.find((p: { name: string }) => p.name === 'Ana Again').position).toBe('AVP');
});

test('adding someone again updates their name and gives back their access', async () => {
  await access('boss', world.ids.ana, false);
  expect((await call('ana', 'GET', '/me')).status).toBe(403);
  const again = await add('admin', [{ name: 'Ana Renamed', email: 'ANA@dlsu.edu.ph' }]);
  expect(again.body).toMatchObject({ added: 0, updated: 1 });
  expect((await call('ana', 'GET', '/me')).body.name).toBe('Ana Renamed');
});

// --- Access ---

test('removing access takes effect on the next click, and keeps their work', async () => {
  const work = await deliverable(world);
  expect((await access('admin', world.ids.ana, false)).status).toBe(204);
  expect((await call('ana', 'GET', '/me')).status).toBe(403);
  expect((await call('lead', 'GET', `/deliverables/${work.id}`)).body.owner.id).toBe(world.ids.ana);
  expect((await access('admin', world.ids.ana, true)).status).toBe(204);
  expect((await call('ana', 'GET', '/me')).status).toBe(200);
});

test('only the division head changes a head’s or admin’s access, and nobody their own', async () => {
  expect((await access('admin', world.ids.head, false)).status).toBe(403);
  expect((await access('admin', world.ids.boss, false)).status).toBe(403);
  expect((await access('admin', world.ids.admin, false)).status).toBe(409);
  expect((await access('boss', world.ids.boss, false)).status).toBe(409);
  expect((await access('lead', world.ids.ana, false)).status).toBe(403);
  expect((await access('boss', world.ids.head, false)).status).toBe(204);
  expect((await call('head', 'GET', '/me')).status).toBe(403);
  const missing = '00000000-0000-4000-8000-000000000000';
  expect((await access('boss', missing, false)).status).toBe(404);
});

// --- Dormant integrations ---

const base = {
  DATABASE_URL: 'postgres://x',
  BETTER_AUTH_SECRET: 'made-up-secret-for-tests-only-000000',
  BETTER_AUTH_URL: 'http://localhost:3000',
  GOOGLE_CLIENT_ID: 'x',
  GOOGLE_CLIENT_SECRET: 'x',
};

test('integrations that are off need no settings, and ones that are on need all of theirs', () => {
  expect(loadConfig({ ...base, INTEGRATIONS: '' }).INTEGRATIONS).toEqual([]);
  expect(() => loadConfig({ ...base, INTEGRATIONS: 'core, discord' })).toThrow(
    'Missing or invalid settings: CORE_API_URL, CORE_API_KEY, DISCORD_BOT_TOKEN, DISCORD_HEADS_CHANNEL_ID.',
  );
  // Left unset, every integration is on, so a forgotten setting stops the app instead of hiding.
  expect(() => loadConfig(base)).toThrow('GITHUB_APP_ID');
  expect(() => loadConfig({ ...base, INTEGRATIONS: 'discrod' })).toThrow('INTEGRATIONS');
  const github = loadConfig({
    ...base,
    INTEGRATIONS: 'github',
    GITHUB_APP_ID: '1',
    GITHUB_APP_PRIVATE_KEY: 'line one\\nline two',
    GITHUB_WEBHOOK_SECRET: 's',
  });
  expect(github.GITHUB_APP_PRIVATE_KEY).toBe('line one\nline two');
});

test('while Discord is off, follow-ups still open but no pings pile up for later', async () => {
  // Late, with no update in the last 3 days, so it's both a ping and a follow-up.
  await deliverable(world, { dueOn: '2027-01-15', acceptedAt: at('01-04') });
  const now = at('01-18', '10:00');
  setNow(now);
  config.INTEGRATIONS.splice(0, Infinity, 'github');
  await hourly(db, config, now);
  expect(await db.query.followUps.findMany()).toHaveLength(1);
  expect(await db.query.notifications.findMany()).toHaveLength(0);
  expect((await call('ana', 'GET', '/me')).body.discord.enabled).toBe(false);

  config.INTEGRATIONS.push('discord');
  await hourly(db, config, now);
  expect((await db.query.notifications.findMany()).length).toBeGreaterThan(0);
  expect((await call('ana', 'GET', '/me')).body.discord.enabled).toBe(true);
});
