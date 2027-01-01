import { eq } from 'drizzle-orm';
import { afterAll, beforeEach, expect, test } from 'vitest';
import * as t from '../src/db/schema.ts';
import { deleteOldFollowUps, openFollowUps } from '../src/features/follow-ups/service.ts';
import { addDays } from '../src/time.ts';
import { at, call, close, db, deliverable, reset, setNow, type Name, type World } from './world.ts';

let world: World;
beforeEach(async () => {
  world = await reset();
});
afterAll(close);

const LATE = '2027-01-22';
const NOW = at('01-25');
const open = (now = NOW) => openFollowUps(db, world.year.id, now);
const all = () => db.query.followUps.findMany({ orderBy: (f, { asc }) => asc(f.step) });

test('a silent miss opens one follow-up, however often it’s checked', async () => {
  const { id } = await deliverable(world, { dueOn: LATE });
  expect(await open(at('01-22', '23:00'))).toBe(0); // not late yet
  expect(await Promise.all([open(), open()])).toContain(1);
  expect(await open()).toBe(0);
  expect(await all()).toMatchObject([
    { deliverableId: id, step: 1, personId: world.ids.ana, handlerId: world.ids.lead },
  ]);
});

test('the steps go up, and the right person handles each one', async () => {
  for (let i = 0; i < 4; i += 1) await deliverable(world, { dueOn: LATE });
  await open();
  const rows = await all();
  expect(rows.map((r) => r.step)).toEqual([1, 2, 3, 3]);
  expect(rows.map((r) => r.handlerId)).toEqual([
    world.ids.lead,
    world.ids.head,
    world.ids.boss,
    world.ids.boss,
  ]);
});

test('nobody handles their own follow-up', async () => {
  await deliverable(world, { dueOn: LATE, ownerId: world.ids.lead });
  await open();
  expect(await all()).toMatchObject([{ personId: world.ids.lead, handlerId: world.ids.head }]);
});

test.each([
  [
    'an update in the last days',
    async (id: string) =>
      void (await db.insert(t.updates).values({
        deliverableId: id,
        authorId: world.ids.ana,
        progress: 'at_risk',
        createdAt: at('01-21'),
      })),
  ],
  [
    'a blocker flagged before the date',
    async (id: string) =>
      void (await db.insert(t.blockers).values({
        deliverableId: id,
        reason: 'x',
        openedById: world.ids.ana,
        openedAt: at('01-12'),
      })),
  ],
  [
    'a linked pull request stuck in review',
    async (id: string) => {
      await db
        .insert(t.repos)
        .values({ id: 1, fullName: 'dlsu-lscs/vault', projectId: world.project.id });
      await db.insert(t.issues).values({
        id: 10,
        repoId: 1,
        number: 7,
        title: 'x',
        url: 'https://x.test',
        open: true,
        deliverableId: id,
        updatedAt: NOW,
      });
      await db.insert(t.pullRequests).values({
        id: 20,
        repoId: 1,
        number: 8,
        title: 'x',
        url: 'https://x.test',
        state: 'open',
        draft: false,
        bot: false,
        authorLogin: 'ana',
        closesIssues: [7],
        readyAt: at('01-19'),
        updatedAt: NOW,
      });
    },
  ],
])('doesn’t count when there was %s', async (_name, excuse) => {
  const { id } = await deliverable(world, { dueOn: LATE });
  await excuse(id);
  expect(await open()).toBe(0);
});

test('an old update or a quickly reviewed pull request is no excuse', async () => {
  const { id } = await deliverable(world, { dueOn: LATE });
  await db.insert(t.updates).values({
    deliverableId: id,
    authorId: world.ids.ana,
    progress: 'on_track',
    createdAt: at('01-13'),
  });
  await db
    .insert(t.repos)
    .values({ id: 1, fullName: 'dlsu-lscs/vault', projectId: world.project.id });
  await db.insert(t.issues).values({
    id: 10,
    repoId: 1,
    number: 7,
    title: 'x',
    url: 'https://x.test',
    open: true,
    deliverableId: id,
    updatedAt: NOW,
  });
  await db.insert(t.pullRequests).values({
    id: 20,
    repoId: 1,
    number: 8,
    title: 'x',
    url: 'https://x.test',
    state: 'open',
    draft: false,
    bot: false,
    authorLogin: 'ana',
    closesIssues: [7],
    readyAt: at('01-13'),
    firstReviewAt: at('01-14'),
    updatedAt: NOW,
  });
  expect(await open()).toBe(1);
});

test('exams quiet pings, but a date missed during them still counts', async () => {
  await db
    .insert(t.examModes)
    .values({ startsOn: '2027-01-18', endsOn: '2027-01-30', createdById: world.ids.boss });
  await deliverable(world, { dueOn: LATE });
  expect(await open()).toBe(1);
});

const emergency = async (day: string) => {
  const { id } = await deliverable(world, { dueOn: day });
  const body = { kind: 'emergency', dueOn: addDays(day, 3) };
  expect((await call('ana', 'POST', `/deliverables/${id}/extensions`, body)).status).toBe(204);
  return id;
};

test('a second emergency in a term opens one private check-in with their lead', async () => {
  await emergency('2027-02-01');
  expect(await all()).toEqual([]);
  await emergency('2027-02-02');
  await emergency('2027-02-03'); // one conversation at a time
  expect(await all()).toMatchObject([
    { kind: 'emergency', step: 1, personId: world.ids.ana, handlerId: world.ids.lead },
  ]);
  const [seen] = (await call('lead', 'GET', '/follow-ups')).body;
  expect(seen).toMatchObject({ kind: 'emergency', canHandle: true });
  expect(seen.draft).toContain('You don’t need to tell me what happened');
  for (const who of ['ben', 'admin', 'lead2'] as const) {
    expect((await call(who, 'GET', '/follow-ups')).body).toEqual([]);
  }

  // A new term starts from zero.
  setNow(at('05-10'));
  await emergency('2027-05-20');
  expect(await all()).toHaveLength(1);
});

test('an emergency check-in isn’t a miss, and doesn’t move anyone up a step', async () => {
  await emergency('2027-01-25');
  const id = await emergency('2027-01-26');
  await open(at('02-01')); // both were still missed in silence after that
  const rows = await db.query.followUps.findMany();
  expect(
    rows
      .filter((f) => f.kind === 'missed')
      .map((f) => f.step)
      .sort(),
  ).toEqual([1, 2]);
  // The same deliverable and date can have one of each.
  await db.update(t.deliverables).set({ dueOn: '2027-01-26' }).where(eq(t.deliverables.id, id));
  await open(at('02-01'));
  const same = (await db.query.followUps.findMany()).filter((f) => f.dueOn === '2027-01-26');
  expect(same.map((f) => f.kind).sort()).toEqual(['emergency', 'missed']);
});

test('misses start again each term, and dismissed ones don’t count', async () => {
  await deliverable(world, { dueOn: LATE });
  await open();
  const [first] = await all();
  await call('boss', 'PATCH', `/follow-ups/${first?.id}`, {
    action: 'dismiss',
    note: 'The date was wrong',
  });
  await deliverable(world, { dueOn: '2027-01-23' });
  await open();
  await deliverable(world, { dueOn: '2027-05-14' });
  await open(at('05-17'));
  expect((await all()).map((r) => [r.step, r.termId])).toEqual([
    [1, world.term.id],
    [1, world.term.id],
    [1, world.nextTerm.id],
  ]);
});

test('only the member, the handler, the head and the division head can see or guess at a record', async () => {
  const { id: deliverableId } = await deliverable(world, { dueOn: LATE });
  await deliverable(world, { dueOn: '2027-01-23' }); // step 2, handled by the head and not the lead
  await open();
  const [first, second] = await all();
  const count = async (who: Name) => (await call(who, 'GET', '/follow-ups')).body.length;
  expect(await count('ana')).toBe(2);
  expect(await count('lead')).toBe(1);
  expect(await count('head')).toBe(2);
  expect(await count('boss')).toBe(2);
  for (const who of ['admin', 'ben', 'lead2', 'outsider'] as const) {
    expect(await count(who)).toBe(0);
    for (const f of [first, second]) {
      const tried = await call(who, 'PATCH', `/follow-ups/${f?.id}`, { action: 'skip', note: 'x' });
      const missing = await call(who, 'PATCH', `/follow-ups/${deliverableId}`, {
        action: 'skip',
        note: 'x',
      });
      expect(tried.status).toBe(404);
      expect(tried.body.title).toBe(missing.body.title);
    }
  }
  expect(
    (await call('lead', 'PATCH', `/follow-ups/${second?.id}`, { action: 'skip', note: 'x' }))
      .status,
  ).toBe(404);
  // Nothing about it leaks through other pages.
  for (const path of ['/projects/vault', `/deliverables/${deliverableId}`, '/attention']) {
    expect(JSON.stringify((await call('admin', 'GET', path)).body)).not.toMatch(
      /follow|silent|miss(ed)? /i,
    );
  }
});

test('the handler records what happened once, and skipping needs a reason from anyone', async () => {
  await deliverable(world, { dueOn: LATE });
  await open();
  const [f] = await all();
  const path = `/follow-ups/${f?.id}`;
  expect((await call('ana', 'PATCH', path, { action: 'dismiss', note: 'Not me' })).status).toBe(
    403,
  );
  expect((await call('boss', 'PATCH', path, { action: 'skip', note: '  ' })).status).toBe(400);
  expect(
    (
      await call('lead', 'PATCH', path, {
        action: 'complete',
        outcome: 'stuck',
        note: 'Needed help with OAuth',
      })
    ).status,
  ).toBe(204);
  expect((await call('boss', 'PATCH', path, { action: 'skip', note: 'x' })).status).toBe(409);
  expect((await call('ana', 'GET', '/follow-ups')).body[0]).toMatchObject({
    status: 'done',
    outcome: 'stuck',
    mine: true,
    draft: null,
  });
});

test('members can answer, and only about their own', async () => {
  await deliverable(world, { dueOn: LATE });
  await open();
  const [f] = await all();
  const path = `/follow-ups/${f?.id}/response`;
  expect((await call('lead', 'PUT', path, { response: 'x', disputed: true })).status).toBe(403);
  expect((await call('ben', 'PUT', path, { response: 'x', disputed: true })).status).toBe(404);
  expect(
    (await call('ana', 'PUT', path, { response: 'I told my lead in person', disputed: true }))
      .status,
  ).toBe(204);
  expect((await call('lead', 'GET', '/follow-ups')).body[0]).toMatchObject({
    disputed: true,
    memberResponse: 'I told my lead in person',
  });
});

test('records are deleted when the officer year ends', async () => {
  await deliverable(world, { dueOn: LATE });
  await open();
  await deleteOldFollowUps(db, at('09-30'));
  expect(await all()).toHaveLength(1);
  setNow(at('10-01'));
  await deleteOldFollowUps(db, at('10-01'));
  expect(await all()).toHaveLength(0);
});

test('nothing opens between terms', async () => {
  const { id } = await deliverable(world, { dueOn: '2027-04-24' });
  expect(await open(at('04-26'))).toBe(0);
  expect(
    await db.query.followUps.findFirst({ where: eq(t.followUps.deliverableId, id) }),
  ).toBeUndefined();
});
