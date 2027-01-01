import type { Teams } from '@lscs/shared';
import { eq } from 'drizzle-orm';
import { afterAll, beforeEach, expect, test } from 'vitest';
import * as t from '../src/db/schema.ts';
import { findPings } from '../src/features/pings/find.ts';
import { whoActs } from '../src/features/projects/ladder.ts';
import { addDays } from '../src/time.ts';
import { at, call, close, db, deliverable, reset, setNow, type Name, type World } from './world.ts';

const SPRINT = { kind: 'board' as const, source: 'Tech', url: 'https://x.test', shared: true };
const sprint = (n: number, startsOn: string) => {
  const endsOn = addDays(startsOn, 13);
  return { ...SPRINT, id: `s${n}`, title: `Sprint ${n}`, startsOn, endsOn, firstEndsOn: endsOn };
};
let world: World;
beforeEach(async () => {
  world = await reset();
  // The team's Tech Lead is someone else, so it's clear who gets which problem.
  await db.update(t.projectAssignments).set({ techLeadId: world.ids.ben });
  await db.update(t.projects).set({ createdAt: at('01-01') });
  await db
    .insert(t.repos)
    .values({ id: 701, fullName: 'dlsu-lscs/vault', projectId: world.project.id });
});
afterAll(close);

/** The day it is, with GitHub read just before. */
const on = async (day: string) => {
  setNow(at(day));
  await db.insert(t.syncRuns).values({
    source: 'github',
    ok: true,
    startedAt: at(day, '09:30'),
    finishedAt: at(day, '09:30'),
  });
};
const teams = async (who: Name = 'boss'): Promise<Teams> => (await call(who, 'GET', '/teams')).body;
const vault = async (day: string) => {
  await on(day);
  return (await teams()).teams[0];
};
const alarms = async (day: string) =>
  (await vault(day))?.alarms.map((a) => [a.kind, a.level, a.with.map((p) => p.name)]);
const issue = (id: number, over: Partial<typeof t.issues.$inferInsert> = {}) =>
  db.insert(t.issues).values({
    id,
    repoId: 701,
    number: id,
    title: `[STORY] Story ${id}`,
    url: `https://x.test/${id}`,
    open: true,
    updatedAt: at('01-18'),
    ...over,
  });
const pull = (id: number, over: Partial<typeof t.pullRequests.$inferInsert> = {}) =>
  db.insert(t.pullRequests).values({
    id,
    repoId: 701,
    number: id,
    title: `Pull ${id}`,
    url: `https://x.test/${id}`,
    state: 'open',
    draft: false,
    bot: false,
    authorLogin: 'x',
    baseBranch: 'dev',
    readyAt: at('01-18'),
    updatedAt: at('01-18'),
    ...over,
  });

test('a problem moves up after 2 and 4 days, and never to the person it’s about', () => {
  const [pm, head, boss] = ['pm', 'head', 'boss'].map((id) => ({ id, name: id }));
  const ladder = { first: pm ?? null, head: head ?? null, divisionHeads: boss ? [boss] : [] };
  const who = (days: number, owner?: string, over = {}) =>
    whoActs({ ...ladder, ...over }, days, owner)?.people.map((p) => p.id);
  expect([0, 1, 2, 3, 4, 30].map((days) => who(days))).toEqual([
    ['pm'],
    ['pm'],
    ['head'],
    ['head'],
    ['boss'],
    ['boss'],
  ]);
  expect(who(0, 'pm')).toEqual(['head']);
  expect(who(2, 'head')).toEqual(['boss']);
  expect(who(0, undefined, { first: null })).toEqual(['head']);
  // With nobody above, it stays with the last person who could act.
  expect(who(9, undefined, { divisionHeads: [] })).toEqual(['head']);
  expect(who(9, 'pm', { head: null, divisionHeads: [] })).toBeUndefined();
});

test('a team with nothing planned by the end of day 2 raises an alarm, until it plans', async () => {
  await db.insert(t.sprints).values(sprint(2, '2027-01-18'));
  await issue(1);
  expect(await alarms('01-19')).toEqual([]);
  expect(await alarms('01-20')).toEqual([['no_plan', 'lead', ['lead Test']]]);
  expect(await alarms('01-22')).toEqual([['no_plan', 'head', ['head Test']]]);
  expect(await alarms('01-24')).toEqual([['no_plan', 'division_head', ['boss Test']]]);
  await db.insert(t.sprintIssues).values({ sprintId: 's2', issueId: 1 });
  expect(await alarms('01-24')).toEqual([]);
});

test('a project that just became active gets its own two days', async () => {
  await db.insert(t.sprints).values([sprint(1, '2027-01-04'), sprint(2, '2027-01-18')]);
  await db.insert(t.projectStageChanges).values({
    projectId: world.project.id,
    fromStage: 'paused',
    toStage: 'active',
    reason: 'x',
    changedById: world.ids.boss,
    createdAt: at('01-20'),
  });
  await issue(1);
  expect(await alarms('01-21')).toEqual([]); // and isn't blamed for Sprint 1
  expect(await alarms('01-22')).toMatchObject([['no_plan', 'lead', ['lead Test']]]);
});

test('a week of silence raises an alarm, and bots don’t break it', async () => {
  await issue(1, { updatedAt: at('01-10') });
  expect(await alarms('01-16')).toEqual([]);
  expect(await alarms('01-17')).toEqual([['quiet', 'lead', ['lead Test']]]);
  expect((await vault('01-18'))?.alarms[0]?.text).toContain('for 8 days');
  await pull(1, { bot: true, updatedAt: at('01-17') });
  expect(await alarms('01-17')).toHaveLength(1);
  // Posting an update here counts as much as working on GitHub.
  const { id } = await deliverable(world);
  await db.insert(t.updates).values({
    deliverableId: id,
    authorId: world.ids.ana,
    progress: 'on_track',
    createdAt: at('01-16'),
  });
  expect(await alarms('01-18')).toEqual([]);
});

test('before launch, a sprint has to end with a story someone checked', async () => {
  await db.insert(t.sprints).values(sprint(1, '2027-01-04'));
  await db.insert(t.linkedAccounts).values({ personId: world.ids.lead, githubLogin: 'lead-gh' });
  await issue(1);
  await db.insert(t.sprintIssues).values({ sprintId: 's1', issueId: 1 });
  expect(await alarms('01-17')).toEqual([]);
  expect(await alarms('01-18')).toEqual([['nothing_delivered', 'lead', ['lead Test']]]);

  const closed = { open: false, closedAt: at('01-12'), closedByLogin: 'Lead-GH' };
  const close = (over: object) =>
    db
      .update(t.issues)
      .set({ ...closed, closedVia: 'person', ...over })
      .where(eq(t.issues.id, 1));
  await close({ closedVia: 'board' }); // nobody checked it
  expect(await alarms('01-18')).toHaveLength(1);
  await close({ closedByLogin: 'ana-gh' });
  expect(await alarms('01-18')).toHaveLength(1);
  await close({});
  expect(await alarms('01-18')).toEqual([]);

  // Finishing it here counts the same.
  await db.delete(t.issues);
  await issue(2);
  expect(await alarms('01-18')).toHaveLength(1);
  await deliverable(world, { progress: 'done', doneAt: at('01-18', '09:00') });
  expect(await alarms('01-18')).toEqual([]);
});

test('after launch, a sprint has to end with something live', async () => {
  await db.insert(t.sprints).values(sprint(1, '2027-01-04'));
  await db.update(t.projects).set({ liveUrl: 'https://vault.test' });
  await issue(1);
  await deliverable(world, { progress: 'done', doneAt: at('01-12') });
  expect((await vault('01-18'))?.alarms).toMatchObject([
    { kind: 'nothing_delivered', text: 'Nothing has shipped since Sprint 1 started.' },
  ]);
  await pull(1, { state: 'merged', baseBranch: 'main', mergedAt: at('01-15') });
  const asked = await vault('01-18');
  expect(asked?.waitingMerges).toBe(1);
  expect(asked?.alarms[0]?.text).toContain('nobody has confirmed');
  const body = { through: at('01-15').toISOString(), live: true };
  await call('lead', 'POST', `/projects/${world.project.id}/releases`, body);
  expect(await vault('01-18')).toMatchObject({
    alarms: [],
    waitingMerges: 0,
    shippedAt: at('01-15').toISOString(),
  });
});

test('reviews waiting over 48 hours go to the Tech Lead first', async () => {
  await pull(1, { readyAt: at('01-18', '09:00') });
  await pull(2, { readyAt: at('01-18', '09:30') });
  await pull(3, { readyAt: at('01-10'), draft: true });
  await pull(4, { readyAt: at('01-10'), firstReviewAt: at('01-11') });
  expect(await alarms('01-19')).toEqual([]);
  expect((await vault('01-20'))?.alarms).toMatchObject([
    { kind: 'stuck_review', level: 'lead', with: [{ name: 'ben Test' }], since: '2027-01-20' },
  ]);
  expect((await vault('01-20'))?.alarms[0]?.text).toContain('2 pull requests have');
  expect(await alarms('01-22')).toMatchObject([['stuck_review', 'head', ['head Test']]]);
});

test('old or missing GitHub data never raises an alarm', async () => {
  await db.insert(t.sprints).values([sprint(1, '2027-01-04'), sprint(2, '2027-01-18')]);
  setNow(at('01-24'));
  expect(await teams()).toMatchObject({ githubStale: true, teams: [{ alarms: [] }] });
  await on('01-24');
  expect((await teams()).teams[0]?.alarms.map((a) => a.kind)).toEqual([
    'no_plan',
    'quiet',
    'nothing_delivered',
  ]);
  setNow(at('01-24', '13:00'));
  expect((await teams()).teams[0]?.alarms).toEqual([]);
});

test('a card shows the sprint’s stories once each, and what’s stuck', async () => {
  await db.insert(t.sprints).values(sprint(2, '2027-01-18'));
  await db
    .insert(t.repos)
    .values({ id: 702, fullName: 'dlsu-lscs/vault-web', projectId: world.project.id });
  await issue(1, { title: '[STORY] Sign in', open: false });
  await issue(2, { title: '[STORY] Sign in', repoId: 702 });
  await issue(3, { title: '[STORY] Search', open: false });
  await issue(4, { title: '[BACKEND] Endpoint' });
  await issue(5, { title: '[STORY] Dropped', open: false, dropped: true });
  await db
    .insert(t.sprintIssues)
    .values([1, 2, 3, 4, 5].map((issueId) => ({ sprintId: 's2', issueId })));
  await deliverable(world, { dueOn: '2027-01-18' });
  await deliverable(world, { acceptance: 'pending', acceptedAt: null });
  expect(await vault('01-19')).toMatchObject({
    plan: {
      stories: [
        { title: 'Sign in', done: false },
        { title: 'Search', done: true },
      ],
      otherIssues: 1,
    },
    stuck: { late: 1, needsDecision: 1, notReady: 1, blocked: 0, ready: 0 },
    isLive: false,
    launch: null,
    hasRepos: true,
  });
});

test('heads see every team, leads see their own, and nobody else sees any', async () => {
  const [other] = await db
    .insert(t.projects)
    .values({ slug: 'align', name: 'Align', stage: 'active' })
    .returning();
  if (!other) throw new Error('no project');
  await db.insert(t.projectAssignments).values({
    projectId: other.id,
    officerYearId: world.year.id,
    teamId: world.team2.id,
    leadId: world.ids.lead2,
  });
  const seen = async (who: Name) => (await teams(who)).teams.map((c) => c.project.slug);
  expect(await seen('boss')).toEqual(['align', 'vault']);
  expect(await seen('head')).toEqual(['align', 'vault']);
  expect(await seen('lead')).toEqual(['vault']);
  expect(await seen('ben')).toEqual(['vault']); // the Tech Lead
  expect(await seen('lead2')).toEqual(['align']);
  for (const who of ['ana', 'outsider', 'admin'] as const) expect(await seen(who)).toEqual([]);
  expect((await call(null, 'GET', '/teams')).status).toBe(401);
});

test('an alarm pings each person once, when it becomes their turn', async () => {
  await db.insert(t.sprints).values(sprint(2, '2027-01-18'));
  await issue(1);
  await pull(1, { readyAt: at('01-18') });
  await db.insert(t.linkedAccounts).values({ personId: world.ids.ben, githubLogin: 'ben-gh' });
  const pinged = async (day: string) => {
    await on(day);
    await findPings(db, world.year.id, at(day), 'https://dash.test');
    return (await db.query.notifications.findMany({ orderBy: t.notifications.createdAt }))
      .filter((n) => n.createdAt.getTime() === at(day).getTime())
      .map((n) => [n.dedupeKey.split(':').slice(0, 2).join(' ').slice(0, 18), n.recipientId]);
  };
  // The Tech Lead is pinged about the pull request itself, and not twice.
  expect(await pinged('01-20')).toEqual([
    ['review 1', world.ids.ben],
    ['alarm no_plan', world.ids.lead],
  ]);
  expect(await pinged('01-21')).toEqual([]);
  expect(await pinged('01-22')).toEqual([
    ['alarm no_plan', world.ids.head],
    ['alarm stuck_review', world.ids.head],
  ]);
  await db
    .insert(t.examModes)
    .values({ startsOn: '2027-01-24', endsOn: '2027-01-24', createdById: world.ids.boss });
  expect(await pinged('01-24')).toEqual([]);
  // Exams quiet the pings, but the alarm is still there for the division head to see.
  expect((await teams()).teams[0]?.alarms).toHaveLength(2);
});
