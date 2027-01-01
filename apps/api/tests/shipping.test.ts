import { eq } from 'drizzle-orm';
import { afterAll, beforeEach, expect, test } from 'vitest';
import * as t from '../src/db/schema.ts';
import { at, call, close, db, reset, setNow, type Name, type World } from './world.ts';

let world: World;
beforeEach(async () => {
  world = await reset();
  await db
    .insert(t.repos)
    .values({ id: 701, fullName: 'dlsu-lscs/vault', projectId: world.project.id });
});
afterAll(close);

const merged = (id: number, day: string, over: Partial<typeof t.pullRequests.$inferInsert> = {}) =>
  db.insert(t.pullRequests).values({
    id,
    repoId: 701,
    number: id,
    title: `Pull ${id}`,
    url: `https://github.com/dlsu-lscs/vault/pull/${id}`,
    state: 'merged',
    draft: false,
    bot: false,
    authorLogin: 'ana-gh',
    baseBranch: 'main',
    readyAt: at('01-04'),
    updatedAt: at(day),
    mergedAt: at(day),
    ...over,
  });
const vault = async (who: Name = 'lead') => (await call(who, 'GET', '/projects/vault')).body;
const answer = (who: Name, body: object) =>
  call(who, 'POST', `/projects/${world.project.id}/releases`, body);
const launch = (who: Name, body: object) =>
  call(who, 'POST', `/projects/${world.project.id}/launch-dates`, body);
const LINK = 'https://vault.test';

test('only merges to main by people ask whether something is live', async () => {
  await merged(1, '01-05', { baseBranch: 'dev' });
  await merged(2, '01-06', { bot: true });
  await merged(3, '01-07', { state: 'closed', mergedAt: null });
  expect((await vault()).shipping).toEqual({ lastAt: null, waiting: null });
  await merged(4, '01-08');
  await merged(5, '01-10');
  expect((await vault()).shipping).toEqual({
    lastAt: null,
    waiting: {
      count: 2,
      since: at('01-08').toISOString(),
      through: at('01-10').toISOString(),
      pulls: [
        expect.objectContaining({ id: 5, title: 'Pull 5' }),
        expect.objectContaining({ id: 4 }),
      ],
    },
  });
});

test('one answer covers what it was shown, and nothing merged since', async () => {
  await merged(1, '01-08');
  await merged(2, '01-10');
  const { through } = (await vault()).shipping.waiting;
  await merged(3, '01-12'); // while they were answering
  expect((await answer('lead', { through, live: true })).status).toBe(409); // no link yet
  expect((await answer('lead', { through, live: true, liveUrl: LINK })).status).toBe(204);
  const after = await vault();
  expect(after.liveUrl).toBe(LINK);
  // It counts from when it was merged, so answering late doesn't look like shipping late.
  expect(after.shipping).toMatchObject({
    lastAt: at('01-10').toISOString(),
    waiting: { count: 1, pulls: [{ id: 3 }] },
  });
  // Someone else answering the same thing is told, and changes nothing.
  expect((await answer('head', { through, live: false })).status).toBe(409);
  expect(await db.query.releases.findMany()).toHaveLength(1);

  // “Nothing new” stops the question without counting as shipped.
  const rest = after.shipping.waiting.through;
  expect((await answer('lead', { through: rest, live: false })).status).toBe(204);
  expect((await vault()).shipping).toEqual({ lastAt: at('01-10').toISOString(), waiting: null });
});

test('two answers at the same moment save once', async () => {
  await merged(1, '01-08');
  const through = at('01-08').toISOString();
  const both = await Promise.all([
    answer('lead', { through, live: true, liveUrl: LINK }),
    answer('boss', { through, live: false }),
  ]);
  expect(both.map((r) => r.status).sort()).toEqual([204, 409]);
  expect(await db.query.releases.findMany()).toHaveLength(1);
});

test('only the people who run a project confirm what shipped', async () => {
  await merged(1, '01-08');
  const body = { through: at('01-08').toISOString(), live: false };
  for (const who of ['ana', 'lead2', 'outsider', 'admin'] as const) {
    expect((await answer(who, body)).status).toBe(403);
  }
  expect((await call(null, 'POST', `/projects/${world.project.id}/releases`, body)).status).toBe(
    401,
  );
  expect((await answer('lead', { ...body, through: 'soon' })).status).toBe(400);
  const badLink = { ...body, live: true, liveUrl: 'javascript:alert(1)' };
  expect((await answer('lead', badLink)).status).toBe(400);
  expect((await answer('head', body)).status).toBe(204);
});

test('the team sets a launch date once, and their head moves it with a reason', async () => {
  expect((await vault()).launch).toBeNull();
  expect((await vault()).can.setLaunch).toBe(true);
  expect((await launch('ana', { launchOn: '2027-03-01' })).status).toBe(403);
  expect((await launch('lead', { launchOn: '2027-01-17' })).status).toBe(409); // has passed
  expect((await launch('lead', { launchOn: '2027-03-01' })).status).toBe(204);
  expect((await launch('lead', { launchOn: '2027-03-01' })).status).toBe(204); // sent twice
  expect(await db.query.launchDates.findMany()).toHaveLength(1);

  expect((await vault()).can.setLaunch).toBe(false);
  expect((await launch('lead', { launchOn: '2027-04-01', reason: 'x' })).status).toBe(403);
  setNow(at('01-19'));
  expect((await launch('head', { launchOn: '2027-04-01' })).status).toBe(409); // no reason
  const moved = { launchOn: '2027-04-01', reason: 'Payments took longer' };
  expect((await launch('head', moved)).status).toBe(204);
  setNow(at('04-02'));
  expect((await vault()).launch).toEqual({
    on: '2027-04-01',
    firstOn: '2027-03-01',
    timesMoved: 1,
    reason: 'Payments took longer',
    isLate: true,
  });
});

test('a launched project has no launch date to set, and isn’t late', async () => {
  await launch('lead', { launchOn: '2027-01-20' });
  await db.update(t.projects).set({ liveUrl: LINK }).where(eq(t.projects.id, world.project.id));
  setNow(at('01-25'));
  const project = await vault('boss');
  expect(project.launch.isLate).toBe(false);
  expect(project.can.setLaunch).toBe(false);
  expect((await launch('boss', { launchOn: '2027-02-01', reason: 'x' })).status).toBe(409);
});
