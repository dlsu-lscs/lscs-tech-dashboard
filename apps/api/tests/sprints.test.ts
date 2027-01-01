import type { SprintOverview } from '@lscs/shared';
import { eq, sql } from 'drizzle-orm';
import { Octokit } from 'octokit';
import { afterAll, beforeEach, expect, test } from 'vitest';
import * as t from '../src/db/schema.ts';
import { phaseOf, ticketState } from '../src/features/sprints/status.ts';
import {
  BOARDS_NOT_READ,
  SHARED_BOARD_NOT_READ,
  syncSharedSprints,
  syncSprints,
} from '../src/integrations/github-sprints.ts';
import type { Fetch } from '../src/integrations/http.ts';
import { recordSync } from '../src/jobs.ts';
import { at, call, close, db, reset, setNow, type Name, type World } from './world.ts';

const REPO = { id: 1, fullName: 'dlsu-lscs/vault' };
let world: World;
beforeEach(async () => {
  world = await reset();
  await db.insert(t.repos).values({ ...REPO, projectId: world.project.id });
});
afterAll(close);

// --- Rules ---

const sprint = (over = {}) => ({
  startsOn: '2027-01-04',
  endsOn: '2027-01-17',
  closedAt: null,
  ...over,
});
const stay = (over = {}) => ({ closedAt: null, dropped: false, leftAt: null, ...over });

test('a sprint ends after its last day, in Manila', () => {
  expect(phaseOf(sprint(), '2027-01-03')).toBe('upcoming');
  expect(phaseOf(sprint(), '2027-01-17')).toBe('current');
  expect(phaseOf(sprint(), '2027-01-18')).toBe('ended');
  expect(phaseOf(sprint({ closedAt: at('01-10') }), '2027-01-11')).toBe('ended');
  expect(phaseOf(sprint({ startsOn: null, endsOn: null }), '2027-01-18')).toBe('no_end_date');
});

test('open issues are missed once their sprint is over, and stay missed', () => {
  const over = '2027-01-20';
  expect(ticketState(sprint(), stay(), '2027-01-17')).toBe('open');
  expect(ticketState(sprint(), stay(), over)).toBe('missed');
  // Finished just before and just after midnight in Manila.
  expect(ticketState(sprint(), stay({ closedAt: at('01-17', '23:59') }), over)).toBe('done');
  expect(ticketState(sprint(), stay({ closedAt: at('01-18', '00:01') }), over)).toBe('missed');
  // Moving it to the next sprint afterward doesn't erase the miss.
  expect(ticketState(sprint(), stay({ leftAt: at('01-18') }), over)).toBe('missed');
});

test('issues taken out or dropped before the end aren’t misses', () => {
  const over = '2027-01-20';
  expect(ticketState(sprint(), stay({ leftAt: at('01-12') }), over)).toBe('moved');
  // Taken out of this sprint, then finished in another one.
  const later = stay({ leftAt: at('01-12'), closedAt: at('01-14') });
  expect(ticketState(sprint(), later, over)).toBe('moved');
  // Finished, then tidied away.
  const tidied = stay({ closedAt: at('01-12'), leftAt: at('01-14') });
  expect(ticketState(sprint(), tidied, over)).toBe('done');
  const dropped = stay({ closedAt: at('01-12'), dropped: true });
  expect(ticketState(sprint(), dropped, over)).toBe('dropped');
});

test('nothing is missed in a sprint with no end date, until it’s closed', () => {
  const open = sprint({ startsOn: null, endsOn: null });
  expect(ticketState(open, stay(), '2027-06-01')).toBe('open');
  const closed = { ...open, closedAt: at('01-20') };
  expect(ticketState(closed, stay(), '2027-01-20')).toBe('missed');
});

// --- Reading from GitHub ---

const board = (id: string, startDate: string) => ({
  project: { title: 'Vault board', url: 'https://github.com/orgs/dlsu-lscs/projects/1' },
  fieldValues: {
    nodes: [
      {},
      {
        iterationId: id,
        title: `Sprint ${id}`,
        startDate,
        duration: 14,
        field: { id: 'field' },
      },
    ],
  },
});
const issue = (id: number, over = {}) => ({
  fullDatabaseId: String(id),
  closedAt: null,
  stateReason: null,
  updatedAt: '2027-01-18T00:00:00Z',
  assignees: { nodes: [] },
  labels: { nodes: [] },
  parent: null,
  timelineItems: { nodes: [] },
  milestone: null,
  projectItems: { nodes: [] },
  ...over,
});
const milestone = (title: string, dueOn: string | null = null) => ({
  number: 1,
  title,
  dueOn,
  closedAt: null,
  url: 'https://github.com/dlsu-lscs/vault/milestone/1',
});
const page = (nodes: unknown[], endCursor: string | null = null) => ({
  data: { repository: { issues: { pageInfo: { hasNextPage: !!endCursor, endCursor }, nodes } } },
});
const refused = (type: string) => ({ data: null, errors: [{ type, message: 'No' }] });

/** Syncs with made-up answers. Each one can depend on what was asked. */
function sync(answer: (asked: { query: string; after: string | null }) => unknown, now: Date) {
  const fetchFn: Fetch = async (_input, init) => {
    const { query, variables } = JSON.parse(String(init?.body));
    return new Response(JSON.stringify(answer({ query, after: variables.after })), {
      headers: { 'content-type': 'application/json' },
    });
  };
  const octokit = new Octokit({ request: { fetch: fetchFn }, throttle: { enabled: false } });
  return syncSprints(db, octokit, { owner: 'dlsu-lscs', repo: 'vault' }, REPO, now);
}
const addIssues = (...ids: number[]) =>
  db.insert(t.issues).values(
    ids.map((id) => ({
      id,
      repoId: 1,
      number: id,
      title: `Issue ${id}`,
      url: `https://github.com/dlsu-lscs/vault/issues/${id}`,
      open: true,
      updatedAt: at('01-05'),
    })),
  );
const overview = async (who: Name, query = ''): Promise<SprintOverview> =>
  (await call(who, 'GET', `/sprints${query}`)).body;

test('an issue moved to the next sprint is still shown as missed in the first', async () => {
  await addIssues(1, 2);
  const one = { projectItems: { nodes: [board('1', '2027-01-04')] } };
  const two = { projectItems: { nodes: [board('2', '2027-01-18')] } };
  await sync(() => page([issue(1, one), issue(2, one)]), at('01-10'));
  await sync(() => page([issue(1, two), issue(2)]), at('01-19'));
  setNow(at('01-20'));

  const [project] = (await overview('boss')).projects;
  expect(project).toMatchObject({
    missedOpen: 2,
    unplanned: { count: 1, tickets: [{ id: 2 }] },
    sprints: [
      {
        title: 'Sprint 2',
        phase: 'current',
        startsOn: '2027-01-18',
        endsOn: '2027-01-31',
        source: 'Vault board',
        tickets: [{ id: 1, state: 'open', missedIn: ['Sprint 1'] }],
      },
      {
        title: 'Sprint 1',
        phase: 'ended',
        endsOn: '2027-01-17',
        tickets: [
          { id: 1, state: 'missed', nowIn: 'Sprint 2' },
          { id: 2, state: 'missed', nowIn: null },
        ],
      },
    ],
  });
  // Putting it back undoes the move.
  await sync(() => page([issue(1, one), issue(2, one)]), at('01-20'));
  expect(await db.query.sprintIssues.findMany({ orderBy: t.sprintIssues.issueId })).toMatchObject([
    { issueId: 1, leftAt: null },
    { issueId: 1, leftAt: at('01-20') },
    { issueId: 2, leftAt: null },
  ]);
});

test('only milestones named as sprints count, and a moved end date is shown', async () => {
  await addIssues(1, 2);
  const read = (dueOn: string | null) => () =>
    page([
      issue(1, { milestone: milestone('Sprint 1: Access and browsing', dueOn) }),
      issue(2, { milestone: { ...milestone('page/home-page', '2027-01-10'), number: 2 } }),
    ]);
  const sprints = async () => (await overview('boss')).projects[0]?.sprints;
  await sync(read(null), at('01-05'));
  expect(await sprints()).toMatchObject([
    { title: 'Sprint 1: Access and browsing', phase: 'no_end_date', source: 'vault' },
  ]);
  await sync(read('2027-01-17T00:00:00Z'), at('01-06'));
  expect(await sprints()).toMatchObject([
    { phase: 'ended', endsOn: '2027-01-17', movedFrom: null },
  ]);
  await sync(read('2027-01-29T00:00:00Z'), at('01-18'));
  expect(await sprints()).toMatchObject([
    { phase: 'current', endsOn: '2027-01-29', movedFrom: '2027-01-17' },
  ]);
});

test('without access to boards, milestones still work and nothing seems to have left', async () => {
  await addIssues(1);
  const both = issue(1, {
    milestone: milestone('Sprint A'),
    projectItems: { nodes: [board('1', '2027-01-04')] },
  });
  expect(await sync(() => page([both]), at('01-10'))).toBe(true);
  const limited = ({ query }: { query: string }) =>
    query.includes('projectItems')
      ? refused('INSUFFICIENT_SCOPES')
      : page([{ ...both, projectItems: undefined }]);
  expect(await sync(limited, at('01-12'))).toBe(false);
  expect(await db.query.sprintIssues.findMany()).toMatchObject([
    { leftAt: null },
    { leftAt: null },
  ]);
  // Any other failure stops the sync, and what we had stays.
  await expect(sync(() => refused('INTERNAL'), at('01-12'))).rejects.toThrow();
  await expect(sync(() => page([{ nonsense: true }]), at('01-12'))).rejects.toThrow();
  expect(await db.query.sprintIssues.findMany()).toHaveLength(2);

  await recordSync(db, 'github', async () => BOARDS_NOT_READ);
  expect((await overview('ana')).boardsRead).toBe(false);
  await recordSync(db, 'github', async () => '');
  expect((await overview('ana')).boardsRead).toBe(true);
});

test('misses that are still open come before ones finished late', async () => {
  await addIssues(1, 2);
  const inSprint = { projectItems: { nodes: [board('1', '2027-01-04')] } };
  await sync(() => page([issue(1, inSprint), issue(2, inSprint)]), at('01-10'));
  await db
    .update(t.issues)
    .set({ open: false, closedAt: at('01-18') })
    .where(eq(t.issues.id, 1));
  setNow(at('01-20'));
  const [project] = (await overview('boss')).projects;
  expect(project?.missedOpen).toBe(1);
  expect(project?.sprints[0]?.tickets).toMatchObject([
    { id: 2, state: 'missed', finishedOn: null },
    { id: 1, state: 'missed', finishedOn: '2027-01-18' },
  ]);
});

test('an active project whose sprints stopped gets a warning', async () => {
  await addIssues(1, 2);
  const warning = async () => (await overview('ana')).projects[0]?.noneRunning;
  const inSprint = (id: string, startDate: string) => ({
    projectItems: { nodes: [board(id, startDate)] },
  });
  const [one, two] = [inSprint('1', '2027-01-04'), inSprint('2', '2027-01-25')];
  await sync(() => page([issue(1, one), issue(2, one)]), at('01-10'));

  // On the last day it's still running. The day after, it isn't.
  setNow(at('01-17', '23:59'));
  expect(await warning()).toBeNull();
  setNow(at('01-18', '00:01'));
  const stopped = { missingFrom: null, last: { title: 'Sprint 1', endedOn: '2027-01-17' } };
  expect(await warning()).toEqual(stopped);

  // Planning the next one is enough, until every issue is taken out of it again.
  await sync(() => page([issue(1, one), issue(2, two)]), at('01-18'));
  expect(await warning()).toBeNull();
  await sync(() => page([issue(1, one), issue(2)]), at('01-18'));
  expect(await warning()).toEqual(stopped);

  // It can't be sure without the boards.
  await recordSync(db, 'github', async () => BOARDS_NOT_READ);
  expect(await warning()).toBeNull();
  await recordSync(db, 'github', async () => '');
  expect(await warning()).toEqual(stopped);

  // Exams don't stop the work. Not being worked on does.
  const exams = { startsOn: '2027-01-18', endsOn: '2027-01-20', createdById: world.ids.boss };
  await db.insert(t.examModes).values(exams);
  expect(await warning()).toEqual(stopped);
  await db.update(t.projects).set({ stage: 'paused' });
  expect(await warning()).toBeNull();
});

test('a sprint with no end date counts as running, until it’s closed', async () => {
  await addIssues(1, 2);
  const old = { ...milestone('Sprint 1', '2027-01-08'), closedAt: '2027-01-08T00:00:00Z' };
  const read = (closedAt: string | null) => () =>
    page([
      issue(1, { milestone: old }),
      issue(2, { milestone: { ...milestone('Sprint 2'), number: 2, closedAt } }),
    ]);
  setNow(at('01-20'));
  const project = async () => (await overview('ana')).projects[0];
  await sync(read(null), at('01-15'));
  expect((await project())?.noneRunning).toBeNull();
  // It has no end date, but closing it still makes it the latest one that ended.
  await sync(read('2027-01-15T04:00:00Z'), at('01-15'));
  expect((await project())?.noneRunning).toEqual({
    missingFrom: null,
    last: { title: 'Sprint 2', endedOn: '2027-01-15' },
  });
  expect((await project())?.sprints.map((s) => s.title)).toEqual(['Sprint 2', 'Sprint 1']);
});

test('every page of issues is read, with who has them and how they ended', async () => {
  await addIssues(1, 2);
  await sync(
    ({ after }) =>
      after
        ? page([issue(2, { closedAt: '2027-01-15T00:00:00Z', stateReason: 'NOT_PLANNED' })])
        : page([issue(1, { assignees: { nodes: [{ login: 'Ana-GH' }] } }), issue(99)], 'next'),
    at('01-18'),
  );
  expect(await db.query.issues.findMany({ orderBy: t.issues.id })).toMatchObject([
    { id: 1, assigneeLogins: ['Ana-GH'], dropped: false },
    { id: 2, closedAt: new Date('2027-01-15T00:00:00Z'), dropped: true },
  ]);
});

// --- The sprint every team shares ---

const iteration = (id: string, startDate: string, title = `Sprint ${id}`) => ({
  id,
  title,
  startDate,
  duration: 14,
});
const sharedBoard = (iterations: unknown[], completedIterations: unknown[] = []) => ({
  data: {
    organization: {
      projectV2: {
        title: 'Tech sprints',
        url: 'https://github.com/orgs/dlsu-lscs/projects/30',
        fields: {
          nodes: [{}, { id: 'field', configuration: { iterations, completedIterations } }],
        },
      },
    },
  },
});
const syncShared = (body: unknown) => {
  const fetchFn: Fetch = async () =>
    new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });
  const octokit = new Octokit({ request: { fetch: fetchFn }, throttle: { enabled: false } });
  return syncSharedSprints(db, octokit, { org: 'dlsu-lscs', number: 30 });
};

test('every active project needs something in the shared sprint', async () => {
  await db.insert(t.projects).values([
    { slug: 'align', name: 'Align', stage: 'active' },
    { slug: 'old', name: 'Old', stage: 'live' },
  ]);
  await addIssues(1);
  setNow(at('01-20'));
  expect((await overview('boss')).shared).toBeNull();
  await syncShared(
    sharedBoard(
      [iteration('2', '2027-01-18'), iteration('3', '2027-02-01')],
      [iteration('1', '2027-01-04')],
    ),
  );
  const inSecond = { projectItems: { nodes: [board('2', '2027-01-18')] } };
  await sync(() => page([issue(1, inSecond)]), at('01-20'));
  const found = await overview('boss');
  expect(found.shared).toMatchObject({
    last: { title: 'Sprint 1' },
    current: { title: 'Sprint 2', startsOn: '2027-01-18', endsOn: '2027-01-31' },
    next: { title: 'Sprint 3' },
  });
  expect(found.projects.map((p) => [p.project.slug, p.noneRunning])).toEqual([
    ['align', { missingFrom: 'Sprint 2', last: null }],
    ['vault', null],
  ]);
  expect(found.without).toEqual([]);

  // Having a sprint of its own isn't the same as being in the shared one.
  const own = { projectItems: { nodes: [board('9', '2027-01-18')] } };
  await sync(() => page([issue(1, own)]), at('01-20'));
  const vault = (await overview('boss', '?project=vault')).projects[0];
  expect(vault?.noneRunning).toMatchObject({ missingFrom: 'Sprint 2' });
});

test('a shared sprint that’s moved, or taken off its board, is followed', async () => {
  await syncShared(sharedBoard([iteration('1', '2027-01-04'), iteration('2', '2027-01-18')]));
  await syncShared(sharedBoard([iteration('1', '2027-01-11')]));
  expect(await db.query.sprints.findMany({ orderBy: t.sprints.id })).toMatchObject([
    { startsOn: '2027-01-11', endsOn: '2027-01-24', firstEndsOn: '2027-01-17', shared: true },
    { title: 'Sprint 2', shared: false },
  ]);
  // Reading a repo afterward doesn't make it a board of its own again.
  await addIssues(1);
  const inFirst = { projectItems: { nodes: [board('1', '2027-01-11')] } };
  await sync(() => page([issue(1, inFirst)]), at('01-20'));
  expect((await overview('boss')).shared?.current).toMatchObject({ title: 'Sprint 1' });
});

test('a shared board that can’t be read keeps what we had, and says why', async () => {
  await syncShared(sharedBoard([iteration('1', '2027-01-11')]));
  expect(await syncShared(refused('NOT_FOUND'))).toBe(SHARED_BOARD_NOT_READ);
  expect(await syncShared(refused('FORBIDDEN'))).toBe(BOARDS_NOT_READ);
  await expect(syncShared(refused('INTERNAL'))).rejects.toThrow();
  const bare = sharedBoard([]);
  bare.data.organization.projectV2.fields.nodes = [{}];
  expect(await syncShared(bare)).toBe(SHARED_BOARD_NOT_READ);
  expect(await db.query.sprints.findMany()).toMatchObject([{ shared: true }]);
  // The admin page shows it, though the rest of the sync worked.
  await recordSync(db, 'github', async () => SHARED_BOARD_NOT_READ);
  const { body } = await call('admin', 'GET', '/admin/integrations');
  expect(body[1]).toMatchObject({ name: 'github', lastError: SHARED_BOARD_NOT_READ });
});

test('a new story is due when its shared sprint ends', async () => {
  await addIssues(1, 2);
  await db.update(t.issues).set({ title: sql`'[STORY] ' || ${t.issues.title}` });
  setNow(at('01-20'));
  const due = async () =>
    (await call('lead', 'GET', '/projects/vault')).body.stories.map(
      (s: { dueOn: string }) => s.dueOn,
    );
  expect(await due()).toEqual([null, null]);
  await syncShared(sharedBoard([iteration('2', '2027-01-18'), iteration('3', '2027-02-01')]));
  const inThird = { projectItems: { nodes: [board('3', '2027-02-01')] } };
  await sync(() => page([issue(1, inThird), issue(2)]), at('01-20'));
  expect(await due()).toEqual(['2027-02-14', '2027-01-31']);
});

// --- Who sees what ---

test('names on missed issues are only for the people involved', async () => {
  await addIssues(1, 2);
  await db.insert(t.linkedAccounts).values({ personId: world.ids.ana, githubLogin: 'ana-gh' });
  const inSprint = {
    assignees: { nodes: [{ login: 'Ana-GH' }] },
    projectItems: { nodes: [board('1', '2027-01-04')] },
  };
  const closed = { ...inSprint, closedAt: '2027-01-12T00:00:00Z' };
  await sync(() => page([issue(1, inSprint), issue(2, closed)]), at('01-12'));
  const names = async (who: Name) =>
    (await overview(who)).projects[0]?.sprints[0]?.tickets.map((x) => [x.state, x.assignees]);
  const all = [
    ['missed', ['ana Test']],
    ['done', ['ana Test']],
  ];
  for (const who of ['ana', 'lead', 'head', 'boss'] as const) expect(await names(who)).toEqual(all);
  for (const who of ['ben', 'lead2', 'outsider', 'admin'] as const) {
    expect(await names(who)).toEqual([['missed', []], all[1]]);
  }
  expect((await call(null, 'GET', '/sprints')).status).toBe(401);
  expect((await call('gone', 'GET', '/sprints')).status).toBe(403);
});

test('one project’s sprints can be asked for, and projects without any are named', async () => {
  await db.insert(t.projects).values([
    { slug: 'align', name: 'Align', stage: 'active' },
    { slug: 'old', name: 'Old', stage: 'live' },
  ]);
  expect((await overview('ana')).without.map((p) => p.name)).toEqual(['Align', 'CCS Vault']);
  expect((await overview('ana', '?project=old')).without.map((p) => p.name)).toEqual(['Old']);
  expect((await call('ana', 'GET', '/sprints?project=nope')).status).toBe(404);
  expect((await call('ana', 'GET', '/sprints?project=a&project=b')).status).toBe(400);
});
