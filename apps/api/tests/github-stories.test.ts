import { eq } from 'drizzle-orm';
import { Octokit } from 'octokit';
import { afterAll, beforeEach, expect, test } from 'vitest';
import * as t from '../src/db/schema.ts';
import { applyGithub, nextStep, type Work } from '../src/features/deliverables/github.ts';
import { openFollowUps } from '../src/features/follow-ups/service.ts';
import { readClosing, syncSprints } from '../src/integrations/github-sprints.ts';
import type { Fetch } from '../src/integrations/http.ts';
import { at, call, close, db, deliverable, reset, setNow, type World } from './world.ts';

const REPO = { id: 701, fullName: 'dlsu-lscs/vault' };
let world: World;
beforeEach(async () => {
  world = await reset();
  await db.insert(t.repos).values({ ...REPO, projectId: world.project.id });
  await db.insert(t.linkedAccounts).values([
    { personId: world.ids.lead, githubLogin: 'lead-gh' },
    { personId: world.ids.ana, githubLogin: 'ana-gh' },
  ]);
});
afterAll(close);

// --- The rule ---

const open = { open: true, dropped: false, closedAt: null, closedVia: null, closedByLogin: null };
const closed = (over = {}) => ({
  open: false,
  dropped: false,
  closedAt: at('01-20'),
  closedVia: 'person' as const,
  closedByLogin: 'Lead-GH',
  ...over,
});
const step = (over: Partial<Work>) =>
  nextStep({
    acceptance: 'accepted',
    progress: 'on_track',
    githubClosedAt: null,
    stories: [closed()],
    checker: 'lead-gh',
    ...over,
  });

test('only the Project Manager closing a story by hand finishes it', () => {
  expect(step({})).toEqual({ to: 'done', at: at('01-20') });
  for (const other of [
    { closedByLogin: 'ana-gh' },
    { closedByLogin: null },
    { closedVia: 'pull_request' as const },
    { closedVia: 'board' as const },
  ]) {
    expect(step({ stories: [closed(other)] })).toEqual({ to: 'ready', at: at('01-20') });
  }
  // Nobody checks their own work, and it's unknown who to trust without a linked account.
  expect(step({ checker: null })).toEqual({ to: 'ready', at: at('01-20') });
});

test('a story kept in two repos is finished when both are, and dropped ones don’t count', () => {
  expect(step({ stories: [closed(), open] })).toBeNull();
  const later = closed({ closedAt: at('01-21') });
  expect(step({ stories: [closed(), later] })).toEqual({ to: 'done', at: at('01-21') });
  expect(step({ stories: [closed(), closed({ dropped: true, closedVia: 'board' })] })?.to).toBe(
    'done',
  );
  expect(step({ stories: [closed({ dropped: true })] })).toBeNull();
  expect(step({ stories: [] })).toBeNull();
});

test('each closing is acted on once, and never before we know how it was closed', () => {
  expect(step({ stories: [closed({ closedVia: null })] })).toBeNull();
  expect(step({ githubClosedAt: at('01-20') })).toBeNull(); // such as after it was sent back
  expect(step({ githubClosedAt: at('01-19') })?.to).toBe('done'); // closed again since
  expect(step({ progress: 'done' })?.to).toBe('seen');
  expect(step({ stories: [open], githubClosedAt: at('01-20') })?.to).toBe('reopened');
  expect(step({ stories: [open] })).toBeNull();
});

test('work nobody accepted can be finished, but never waits to be checked', () => {
  expect(step({ acceptance: 'pending' })?.to).toBe('done');
  expect(step({ acceptance: 'pending', stories: [closed({ closedVia: 'board' })] })).toBeNull();
});

// --- The whole path ---

const story = (id: number, over: Partial<typeof t.issues.$inferInsert> = {}) =>
  db.insert(t.issues).values({
    id,
    repoId: REPO.id,
    number: id,
    title: `[STORY] Story ${id}`,
    url: `https://github.com/dlsu-lscs/vault/issues/${id}`,
    open: true,
    updatedAt: at('01-05'),
    ...over,
  });
const change = (id: number, values: Partial<typeof t.issues.$inferInsert>) =>
  db.update(t.issues).set(values).where(eq(t.issues.id, id));
const pull = (over: Partial<typeof t.pullRequests.$inferInsert> = {}) =>
  db.insert(t.pullRequests).values({
    id: 50,
    repoId: REPO.id,
    number: 50,
    title: 'x',
    url: 'https://x.test',
    state: 'merged',
    draft: false,
    bot: false,
    authorLogin: 'ana-gh',
    closesIssues: [1],
    readyAt: at('01-06'),
    updatedAt: at('01-20'),
    ...over,
  });
const see = async (id: string, who: Parameters<typeof call>[0] = 'lead') =>
  (await call(who, 'GET', `/deliverables/${id}`)).body;

test('a story closed by the Project Manager is done, and reopening it opens the work again', async () => {
  const { id } = await deliverable(world);
  await story(1, { deliverableId: id });
  expect(await applyGithub(db, at('01-20'))).toBe(0);

  await change(1, closed());
  expect(await applyGithub(db, at('01-20'))).toBe(1);
  expect(await applyGithub(db, at('01-20'))).toBe(0); // nothing left to do
  setNow(at('01-20', '12:00'));
  expect(await see(id)).toMatchObject({
    status: 'done',
    history: [{ by: 'lead Test', text: 'Done: Checked, and its story was closed on GitHub.' }],
  });

  await change(1, open);
  await applyGithub(db, at('01-21'));
  setNow(at('01-21', '12:00'));
  const again = await see(id);
  expect(again.status).toBe('on_track');
  expect(again.history[0]).toMatchObject({ by: 'GitHub' });
});

test('a story closed any other way waits to be checked, and stays sent back', async () => {
  const { id } = await deliverable(world);
  await story(1, { deliverableId: id });
  await change(1, closed({ closedVia: 'pull_request', closedByLogin: 'lead-gh' }));
  await applyGithub(db, at('01-20'));
  setNow(at('01-20', '12:00'));
  expect((await see(id)).status).toBe('ready');
  await call('lead', 'POST', `/deliverables/${id}/completion`, { done: false, note: 'No search' });
  await applyGithub(db, at('01-21'));
  expect((await see(id)).status).toBe('on_track');
});

test('finished here first, then closed on GitHub, keeps its first date', async () => {
  const { id } = await deliverable(world);
  await story(1, { deliverableId: id });
  setNow(at('01-19'));
  await call('lead', 'POST', `/deliverables/${id}/completion`, { done: true });
  await change(1, closed());
  await applyGithub(db, at('01-20'));
  const row = await db.query.deliverables.findFirst();
  expect(row).toMatchObject({ progress: 'done', doneAt: at('01-19') });
  // Linking another story to finished work isn't the same as reopening it.
  await story(2);
  await call('lead', 'PUT', `/deliverables/${id}/issues`, { issueIds: [1, 2] });
  await applyGithub(db, at('01-21'));
  expect((await see(id)).status).toBe('done');
});

test('the “blocked” label on a story or its sub-issue blocks the work, until it’s taken off', async () => {
  const { id } = await deliverable(world);
  await story(1, { deliverableId: id });
  await story(2, { parentId: 1, title: '[BACKEND] Endpoint', labels: ['Blocked'] });
  await applyGithub(db, at('01-18'));
  await applyGithub(db, at('01-18'));
  expect(await see(id)).toMatchObject({
    status: 'blocked',
    blockedReason: 'vault#2 is marked as blocked on GitHub',
    blockedUrl: 'https://github.com/dlsu-lscs/vault/issues/2',
    openBlockerId: null,
    parts: [{ id: 2, label: 'vault#2', open: true }],
    history: [{ kind: 'blocked', by: 'GitHub' }],
  });
  const [blocker] = await db.query.blockers.findMany();
  const tried = await call('ana', 'DELETE', `/blockers/${blocker?.id}`);
  expect(tried).toMatchObject({ status: 409 });
  expect(await see(id, 'outsider')).toMatchObject({ blockedReason: null, blockedUrl: null });

  await change(2, { labels: [] });
  await applyGithub(db, at('01-18'));
  expect((await see(id)).blockedReason).toBeNull();
  // One marked here by hand isn't GitHub's to clear.
  await call('ana', 'POST', `/deliverables/${id}/blockers`, { reason: 'No course list' });
  await applyGithub(db, at('01-18'));
  expect((await see(id)).blockedReason).toBe('No course list');
});

test('work on a story’s pull requests counts as the weekly update', async () => {
  const { id } = await deliverable(world, { dueOn: '2027-02-12', acceptedAt: at('01-05') });
  await story(1, { deliverableId: id });
  await story(2, { parentId: 1 });
  setNow(at('01-30'));
  expect((await see(id)).status).toBe('at_risk');
  await pull({ closesIssues: [2], mergedAt: at('01-26'), bot: true });
  expect((await see(id)).status).toBe('at_risk'); // a bot’s doesn’t count
  await db.update(t.pullRequests).set({ bot: false });
  expect((await see(id)).status).toBe('on_track');
});

test('a date missed while a pull request was moving isn’t silent, but one gone quiet is', async () => {
  const { id } = await deliverable(world, { dueOn: '2027-01-22' });
  await story(1, { deliverableId: id });
  await story(2, { parentId: 1 });
  await pull({ closesIssues: [2], lastReviewAt: at('01-21'), firstReviewAt: at('01-07') });
  const check = () => openFollowUps(db, world.year.id, at('01-25'));
  expect(await check()).toBe(0);
  await db.update(t.pullRequests).set({ lastReviewAt: at('01-12') });
  expect(await check()).toBe(1);
});

test('work finished in time and reopened later isn’t a silent miss', async () => {
  const { id } = await deliverable(world, { dueOn: '2027-01-22' });
  await story(1, { deliverableId: id });
  await change(1, closed({ closedAt: at('01-12') }));
  await applyGithub(db, at('01-12'));
  await change(1, open);
  await applyGithub(db, at('01-25'));
  expect(await openFollowUps(db, world.year.id, at('01-26'))).toBe(0);
  // Sent back long before the date is different. There was time to say something.
  const late = await deliverable(world, { dueOn: '2027-01-22' });
  await db.insert(t.updates).values([
    { deliverableId: late.id, authorId: world.ids.ana, progress: 'ready', createdAt: at('01-08') },
    {
      deliverableId: late.id,
      authorId: world.ids.lead,
      progress: 'on_track',
      createdAt: at('01-09'),
    },
  ]);
  expect(await openFollowUps(db, world.year.id, at('01-26'))).toBe(1);
});

test('someone else being assigned on GitHub is shown, and changes nothing here', async () => {
  const { id } = await deliverable(world);
  await story(1, { deliverableId: id, assigneeLogins: ['Ben-GH'] });
  await applyGithub(db, at('01-18'));
  expect(await see(id)).toMatchObject({
    owner: { id: world.ids.ana },
    assignedOnGithub: ['ben-gh'],
  });
  expect((await see(id, 'outsider')).assignedOnGithub).toEqual([]);
  await change(1, { assigneeLogins: ['Ben-GH', 'Ana-GH'] });
  expect((await see(id)).assignedOnGithub).toEqual([]);
  // A new story suggests whoever has it as the owner.
  await story(2, { assigneeLogins: ['stranger', 'Ana-GH'] });
  expect((await call('lead', 'GET', '/projects/vault')).body.stories).toMatchObject([
    { ownerId: world.ids.ana },
  ]);
});

// --- Reading it from GitHub ---

const event = (closer: string | null, type = 'User') => ({
  nodes: [
    { actor: { __typename: type, login: 'lead-gh' }, closer: closer && { __typename: closer } },
  ],
});
const answering = (body: unknown) => {
  const fetchFn: Fetch = async () =>
    new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });
  return new Octokit({ request: { fetch: fetchFn }, throttle: { enabled: false } });
};
const AT = { owner: 'dlsu-lscs', repo: 'vault' };
const CLOSED = '2027-01-20T02:00:00Z';

test.each([
  ['by hand', null, 'User', 'person'],
  ['by a pull request', 'PullRequest', 'User', 'pull_request'],
  ['by a commit', 'Commit', 'User', 'pull_request'],
  ['by a project board', 'ProjectV2', 'User', 'board'],
  ['by an app', null, 'Bot', 'board'],
])('an issue closed %s is recorded as that', async (_name, closer, type, expected) => {
  await story(1, { open: false, closedAt: new Date(CLOSED) });
  const issue = { closedAt: CLOSED, timelineItems: event(closer, type) };
  await readClosing(db, answering({ data: { repository: { issue } } }), { ...AT, number: 1 }, 1);
  expect(await db.query.issues.findFirst()).toMatchObject({
    closedVia: expected,
    closedByLogin: 'lead-gh',
  });
});

test('the hourly check reads labels, parents and how each issue was closed', async () => {
  await story(1);
  await story(2);
  const node = (id: number, over = {}) => ({
    fullDatabaseId: String(id),
    closedAt: null,
    stateReason: null,
    updatedAt: '2027-01-20T03:00:00Z',
    assignees: { nodes: [] },
    labels: { nodes: [] },
    parent: null,
    timelineItems: { nodes: [] },
    milestone: null,
    projectItems: { nodes: [] },
    ...over,
  });
  const nodes = [
    node(1, { closedAt: CLOSED, timelineItems: event(null) }),
    // Opened again: how it was closed before no longer matters.
    node(2, {
      parent: { fullDatabaseId: '1' },
      labels: { nodes: [{ name: 'blocked' }] },
      timelineItems: event('ProjectV2'),
    }),
  ];
  const page = { pageInfo: { hasNextPage: false, endCursor: null }, nodes };
  await syncSprints(db, answering({ data: { repository: { issues: page } } }), AT, REPO);
  expect(await db.query.issues.findMany({ orderBy: t.issues.id })).toMatchObject([
    { closedVia: 'person', closedByLogin: 'lead-gh', parentId: null },
    { closedVia: null, closedByLogin: null, parentId: 1, labels: ['blocked'] },
  ]);
});
