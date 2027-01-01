import { createHmac } from 'node:crypto';
import { afterAll, beforeEach, expect, test, vi } from 'vitest';
import { loadConfig } from '../src/config.ts';
import * as t from '../src/db/schema.ts';
import { NeedsConfirmation, syncCore } from '../src/integrations/core.ts';
import { createDiscord } from '../src/integrations/discord.ts';
import {
  catchUpAsUser,
  closedIssues,
  createGithub,
  processDeliveries,
} from '../src/integrations/github.ts';
import type { Fetch } from '../src/integrations/http.ts';
import { at, call, close, config, db, deliverable, reset, type World } from './world.ts';

let world: World;
beforeEach(async () => {
  world = await reset();
});
afterAll(close);

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

// --- LSCS Core ---

// Shaped like Core's GET /members. Extra fields that must never be kept are added too.
const ROLES: Record<string, string[]> = {
  boss: ['division_head'],
  head: ['head'],
  admin: ['admin'],
};
const member = (name: string, over = {}) => ({
  id: '6a1f0c2e-0000-4000-8000-000000000000',
  full_name: `${name} Test`,
  email: `${name}@dlsu.edu.ph`,
  position_id: 'JO',
  position_name: 'Junior Officer',
  committee_id: 'SI',
  committee_name: 'Systems and Infrastructure',
  division_id: 'TECH',
  division_name: 'Technology',
  positions: [],
  roles: ROLES[name] ?? ['member'],
  student_id: '12345678',
  contact_number: '09170000000',
  ...over,
});
const EVERYONE = ['ana', 'ben', 'cara', 'lead', 'lead2', 'head', 'boss', 'admin', 'outsider'];
const core =
  (members: unknown, status = 200): Fetch =>
  async () =>
    json(members, status);
const sync = (fetchFn: Fetch, confirmed = false) =>
  syncCore(db, config, at('01-18'), { fetchFn, confirmed });
const active = async () =>
  (await db.query.people.findMany({ where: (p, { eq }) => eq(p.active, true) }))
    .map((p) => p.email.split('@')[0])
    .sort();
const rolesOf = async (name: string) => {
  const person = await db.query.people.findFirst({
    where: (p, { eq }) => eq(p.email, `${name}@dlsu.edu.ph`),
  });
  const grants = await db.query.roleGrants.findMany({
    where: (g, { eq }) => eq(g.personId, person?.id ?? ''),
  });
  return grants.map((g) => g.role).sort();
};

test('the Core sync adds, updates and removes people, going by their dashboard roles', async () => {
  const list = EVERYONE.filter((n) => n !== 'cara').map((n) => member(n));
  await sync(
    core([
      ...list,
      member('dana', { email: 'Dana@DLSU.edu.ph', position_id: 'DVP', roles: ['head'] }),
      // An officer in another division, with no role in the dashboard.
      member('other', { committee_id: 'FIN', roles: [] }),
    ]),
  );
  expect(await active()).toEqual([
    'admin',
    'ana',
    'ben',
    'boss',
    'dana',
    'head',
    'lead',
    'lead2',
    'outsider',
  ]);
  expect((await call('cara', 'GET', '/me')).status).toBe(403); // removed people lose access right away
  expect(await rolesOf('dana')).toEqual(['head']);
  expect(await rolesOf('ana')).toEqual([]); // "member" gets them in, with no extra rights
});

test('roles in Core replace the ones given in the dashboard', async () => {
  // In the dashboard, admin is an admin and head is a head. In Core, it's the other way round.
  await sync(
    core(
      EVERYONE.map((n) =>
        member(n, n === 'admin' ? { roles: ['head'] } : n === 'head' ? { roles: ['admin'] } : {}),
      ),
    ),
  );
  expect(await rolesOf('admin')).toEqual(['head']);
  expect(await rolesOf('head')).toEqual(['admin']);
  expect(await rolesOf('boss')).toEqual(['division_head']);
  const me = (await call('admin', 'GET', '/me')).body;
  expect(me).toMatchObject({ roles: { head: true, admin: false } });
});

test('the EVP is shown under the division, because Core gives EVPs no committee', async () => {
  await sync(
    core(
      EVERYONE.map((n) =>
        n === 'boss'
          ? member(n, { position_id: 'EVP', committee_id: 'CORE', committee_name: 'Core' })
          : member(n),
      ),
    ),
  );
  const people = (await call('boss', 'GET', '/admin/people')).body;
  expect(people.find((p: { name: string }) => p.name === 'boss Test')).toMatchObject({
    position: 'EVP',
    committee: 'Technology',
    divisionHead: true,
  });
});

test('student IDs and contact details from Core are never stored', async () => {
  await sync(core(EVERYONE.map((n) => member(n))));
  const everything = JSON.stringify([
    await db.query.people.findMany(),
    await db.query.positions.findMany(),
    await db.query.linkedAccounts.findMany(),
  ]);
  for (const secret of ['12345678', '09170000000', '6a1f0c2e'])
    expect(everything).not.toContain(secret);
});

test('a sudden drop is refused until an admin confirms it', async () => {
  const few = core(['ana', 'boss'].map((n) => member(n)));
  await expect(sync(few)).rejects.toBeInstanceOf(NeedsConfirmation);
  expect(await active()).toHaveLength(9);
  await sync(few, true);
  expect(await active()).toEqual(['ana', 'boss']);
});

test.each([
  ['no members', core([])],
  ['nobody with a dashboard role', core(EVERYONE.map((n) => member(n, { roles: [] })))],
  [
    'nobody who is division head',
    core(EVERYONE.map((n) => member(n, n === 'boss' ? { roles: ['head'] } : {}))),
  ],
  ['an error', core([], 500)],
  ['the wrong shape', core({ nope: true })],
  [
    'nothing before the timeout',
    async () => Promise.reject(new DOMException('timed out', 'TimeoutError')),
  ],
] as [string, Fetch][])('if Core returns %s, nobody loses access', async (_name, fetchFn) => {
  await expect(sync(fetchFn, true)).rejects.toThrow();
  expect(await active()).toHaveLength(9);
  expect(await rolesOf('boss')).toEqual(['division_head']);
});

// --- GitHub ---

const REPO = { id: 1, full_name: 'dlsu-lscs/vault' };
const pr = (over = {}) => ({
  id: 20,
  number: 8,
  title: 'Add sign-in',
  html_url: 'https://github.com/dlsu-lscs/vault/pull/8',
  state: 'open',
  merged_at: null,
  draft: false,
  body: 'Closes #7',
  created_at: '2027-01-18T00:00:00Z',
  updated_at: '2027-01-18T00:00:00Z',
  base: { ref: 'dev' },
  user: { login: 'ana-gh', type: 'User' },
  requested_reviewers: [{ login: 'lead-gh' }],
  ...over,
});
const sign = (raw: string, secret = 'test-webhook-secret') =>
  `sha256=${createHmac('sha256', secret).update(raw).digest('hex')}`;
let delivery = 0;
async function hook(
  event: string,
  payload: object,
  { secret, id }: { secret?: string; id?: string } = {},
) {
  const raw = JSON.stringify(payload);
  delivery += 1;
  const response = await call(null, 'POST', '/webhooks/github', raw, {
    'x-hub-signature-256': sign(raw, secret),
    'x-github-event': event,
    'x-github-delivery': id ?? `delivery-${delivery}`,
  });
  await processDeliveries(db, at('01-18'));
  return response;
}
const link = () =>
  db.insert(t.repos).values({ id: 1, fullName: REPO.full_name, projectId: world.project.id });

test('events are only accepted with GitHub’s signature', async () => {
  await link();
  const payload = { action: 'opened', pull_request: pr(), repository: REPO };
  expect((await hook('pull_request', payload, { secret: 'wrong' })).status).toBe(401);
  expect((await call(null, 'POST', '/webhooks/github', payload)).status).toBe(401);
  expect(await db.query.webhookDeliveries.findMany()).toHaveLength(0);
  expect((await hook('pull_request', payload)).status).toBe(202);
  expect(await db.query.pullRequests.findMany()).toMatchObject([
    { closesIssues: [7], state: 'open', baseBranch: 'dev', mergedAt: null },
  ]);
});

test('the same event twice, or events out of order, don’t change the result', async () => {
  await link();
  const merged = {
    action: 'closed',
    repository: REPO,
    pull_request: pr({
      state: 'closed',
      merged_at: '2027-01-19T00:00:00Z',
      updated_at: '2027-01-19T00:00:00Z',
    }),
  };
  await hook('pull_request', merged, { id: 'same' });
  await hook('pull_request', merged, { id: 'same' });
  await hook('pull_request', { action: 'opened', repository: REPO, pull_request: pr() }); // older, arrives late
  expect(await db.query.pullRequests.findMany()).toMatchObject([{ state: 'merged' }]);
  expect(await db.query.webhookDeliveries.findMany()).toHaveLength(2);
});

test('the first review by someone else counts, but not the author’s or a bot’s', async () => {
  await link();
  await hook('pull_request', { action: 'opened', repository: REPO, pull_request: pr() });
  const reviewed = (login: string, submitted_at: string, type = 'User') =>
    hook('pull_request_review', {
      action: 'submitted',
      repository: REPO,
      pull_request: { id: 20 },
      review: { submitted_at, user: { login, type } },
    });
  await reviewed('Ana-GH', '2027-01-18T01:00:00Z');
  await reviewed('helper[bot]', '2027-01-18T02:00:00Z', 'Bot');
  expect((await db.query.pullRequests.findFirst())?.firstReviewAt).toBeNull();
  await reviewed('lead-gh', '2027-01-18T05:00:00Z');
  await reviewed('ben-gh', '2027-01-18T04:00:00Z');
  expect((await db.query.pullRequests.findFirst())?.firstReviewAt).toEqual(
    new Date('2027-01-18T04:00:00Z'),
  );
});

test('events from other repos, or with unexpected data, are ignored safely', async () => {
  await hook('issues', {
    action: 'opened',
    repository: { id: 99, full_name: 'x/y' },
    issue: {
      id: 1,
      number: 1,
      title: 'x',
      html_url: 'https://x.test',
      state: 'open',
      updated_at: '2027-01-18T00:00:00Z',
    },
  });
  await hook('issues', { surprise: true });
  await hook('star', { action: 'created' });
  expect(await db.query.issues.findMany()).toHaveLength(0);
  expect(await db.query.webhookDeliveries.findMany()).toMatchObject([
    { error: null },
    { error: 'Unexpected data from GitHub' },
  ]);
});

test('a closed issue is asked about once, and asked again only if it’s closed again', async () => {
  await link();
  const work = await deliverable(world);
  const event = (action: string, over = {}) =>
    hook('issues', {
      action,
      repository: REPO,
      issue: {
        id: 10,
        number: 7,
        title: '[STORY] Sign in',
        html_url: 'https://github.com/x',
        state: 'open',
        labels: [{ name: 'blocked' }, 'backend'],
        updated_at: '2027-01-18T00:00:00Z',
        ...over,
      },
    });
  await event('opened');
  await db.update(t.issues).set({ deliverableId: work.id });
  let asked = 0;
  const github = createGithub(config, async (input) => {
    const url = String(input instanceof Request ? input.url : input);
    const answer = url.endsWith('/installation')
      ? { id: 5 }
      : url.endsWith('/access_tokens')
        ? { token: 't', expires_at: '2099-01-01T00:00:00Z', permissions: {} }
        : {
            data: {
              repository: {
                issue: {
                  closedAt: (await db.query.issues.findFirst())?.closedAt,
                  timelineItems: {
                    nodes: [{ actor: { __typename: 'User', login: 'lead-gh' }, closer: null }],
                  },
                },
              },
            },
          };
    if (url.endsWith('/graphql')) asked += 1;
    return new Response(JSON.stringify(answer), {
      headers: { 'content-type': 'application/json' },
    });
  });
  const issue = () => db.query.issues.findFirst();
  const read = () => github.readClosings(db, at('01-18', '11:00'));
  await read();
  expect(asked).toBe(0);

  const first = { state: 'closed', closed_at: '2027-01-18T02:00:00Z' };
  await event('closed', { ...first, updated_at: '2027-01-18T02:00:00Z' });
  expect(await issue()).toMatchObject({ closedVia: null, labels: ['blocked', 'backend'] });
  await read();
  await read();
  expect(asked).toBe(1);
  // Something else about it changes, and it's still the same closing.
  await event('labeled', { ...first, labels: [], updated_at: '2027-01-18T02:10:00Z' });
  expect(await issue()).toMatchObject({
    closedVia: 'person',
    closedByLogin: 'lead-gh',
    labels: [],
  });
  await event('closed', {
    state: 'closed',
    closed_at: '2027-01-18T02:30:00Z',
    updated_at: '2027-01-18T02:30:00Z',
  });
  expect(await issue()).toMatchObject({ closedVia: null, closedByLogin: null });
});

const NO_SPRINTS = {
  data: {
    repository: { issues: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: [] } },
  },
};

test('the hourly check fills in what webhooks missed, for connected repos only', async () => {
  await db.insert(t.repos).values({
    id: 1,
    fullName: REPO.full_name,
    projectId: world.project.id,
    syncedAt: at('01-18'),
  });
  const issue = {
    id: 10,
    number: 7,
    title: 'Sign in',
    html_url: 'https://github.com/x',
    state: 'open',
    updated_at: '2027-01-18T00:00:00Z',
  };
  const asked: string[] = [];
  const answers: [RegExp, unknown][] = [
    [/\/installation$/, { id: 5 }],
    [
      /\/access_tokens$/,
      {
        token: 't',
        expires_at: '2099-01-01T00:00:00Z',
        permissions: {},
        repository_selection: 'selected',
      },
    ],
    [/\/issues\?/, [issue, { ...issue, id: 11, number: 8, pull_request: {} }]],
    [/\/graphql$/, NO_SPRINTS],
    [/\/pulls\/8$/, pr()],
    [
      /\/pulls\/8\/reviews/,
      [{ submitted_at: '2027-01-18T03:00:00Z', user: { login: 'lead-gh', type: 'User' } }],
    ],
  ];
  const fetchFn: Fetch = async (input) => {
    const url = String(input instanceof Request ? input.url : input);
    asked.push(url);
    const found = answers.find(([pattern]) => pattern.test(url));
    return new Response(JSON.stringify(found?.[1] ?? {}), {
      status: found ? 200 : 404,
      headers: { 'content-type': 'application/json' },
    });
  };
  await createGithub(config, fetchFn).catchUp(db, new Date('2027-01-17T00:00:00Z'));
  expect(await db.query.issues.findMany()).toMatchObject([{ id: 10, number: 7 }]);
  expect(await db.query.pullRequests.findMany()).toMatchObject([
    { id: 20, closesIssues: [7], firstReviewAt: new Date('2027-01-18T03:00:00Z') },
  ]);
  expect(asked.find((url) => url.includes('/issues?'))).toContain('since=2027-01-17');
  expect(asked.every((url) => url.startsWith('https://api.github.com/'))).toBe(true);
});

test('the shared sprint board is read once, and forgotten when it’s turned off', async () => {
  const repos = [
    { id: 1, fullName: 'dlsu-lscs/vault' },
    { id: 2, fullName: 'dlsu-lscs/vault-web' },
  ];
  await db.insert(t.repos).values(repos.map((r) => ({ ...r, projectId: world.project.id })));
  const sprint = { id: '1', title: 'Sprint 1', startDate: '2027-01-18', duration: 14 };
  const configuration = { iterations: [sprint], completedIterations: [] };
  const projectV2 = {
    title: 'Tech sprints',
    url: 'https://github.com/orgs/dlsu-lscs/projects/30',
    fields: { nodes: [{ id: 'field', configuration }] },
  };
  const asked: unknown[] = [];
  const fetchFn: Fetch = async (input, init) => {
    const { variables } = JSON.parse(String(init?.body ?? '{}'));
    if (variables?.org) asked.push(variables);
    const body = !String(input).endsWith('/graphql')
      ? []
      : variables.org
        ? { data: { organization: { projectV2 } } }
        : NO_SPRINTS;
    return new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });
  };
  const shared = async () => (await db.query.sprints.findMany()).map((s) => s.shared);
  expect(await catchUpAsUser(db, at('01-18'), 'token', fetchFn, 30)).toBe('');
  expect(asked).toEqual([{ org: 'dlsu-lscs', number: 30 }]);
  expect(await shared()).toEqual([true]);
  await catchUpAsUser(db, at('01-18'), 'token', fetchFn);
  expect(await shared()).toEqual([false]);
}, 20_000);

test('a newly connected repo gets its whole history, and the others only what changed', async () => {
  await db.insert(t.repos).values([
    {
      id: 1,
      fullName: 'dlsu-lscs/vault',
      projectId: world.project.id,
      syncedAt: at('01-18', '09:00'),
    },
    { id: 2, fullName: 'dlsu-lscs/vault-web', projectId: world.project.id },
  ]);
  const since = new Map<string, string | null>();
  const reply = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  let webFails = true;
  const fetchFn: Fetch = async (input) => {
    const url = new URL(String(input));
    const repo = url.pathname.split('/')[3] ?? '';
    if (url.pathname.endsWith('/graphql')) return reply(NO_SPRINTS);
    since.set(repo, url.searchParams.get('since'));
    if (repo === 'vault-web' && webFails) return reply({ message: 'Not Found' }, 404);
    return reply([]);
  };
  const repo = async (id: number) =>
    (await db.query.repos.findFirst({ where: (r, { eq }) => eq(r.id, id) }))?.syncedAt;

  // A failed read leaves the repo to be read in full again.
  await expect(catchUpAsUser(db, at('01-18', '08:30'), 'token', fetchFn)).rejects.toThrow(
    'Not Found',
  );
  expect(since.get('vault')).toBe(at('01-18', '08:00').toISOString()); // an hour before its last read
  // No date at all means everything. GitHub answers 1970 with nothing.
  expect(since.get('vault-web')).toBeNull();
  expect(await repo(1)).not.toBeNull();
  expect(await repo(2)).toBeNull();

  webFails = false;
  await catchUpAsUser(db, at('01-18', '08:30'), 'token', fetchFn);
  expect(since.get('vault-web')).toBeNull();
  expect(await repo(2)).not.toBeNull();
  await catchUpAsUser(db, at('01-18', '08:30'), 'token', fetchFn);
  expect(since.get('vault-web')).not.toBeNull();
  // Asking for everything, as the import does, never sends a date either.
  await catchUpAsUser(db, new Date(0), 'token', fetchFn);
  expect(since.get('vault')).toBeNull();
  expect(since.get('vault-web')).toBeNull();
}, 20_000);

test('a repo that can’t be connected says why, in words an admin can act on', async () => {
  /** `app` is how GitHub answers the app checking itself. A wrong App ID gets a 404. */
  const github = (status: number, over = {}, app = 200) =>
    createGithub({ ...config, ...over }, async (input) => {
      const url = String(input instanceof Request ? input.url : input);
      const [code, body] = url.endsWith('/installation')
        ? [status, status === 200 ? { id: 5 } : { message: 'No' }]
        : url.endsWith('/app')
          ? [app, app === 200 ? { slug: 'lscs-tech-dashboard' } : { message: 'No' }]
          : [404, {}];
      return new Response(JSON.stringify(body), {
        status: code,
        headers: { 'content-type': 'application/json' },
      });
    });
  const reason = (g: ReturnType<typeof github>) =>
    g.addRepo(db, 'dlsu-lscs/vault', world.project.id).then(
      () => 'connected',
      (error: Error) => error.message,
    );
  expect(await reason(github(404))).toContain('isn’t installed on that repo');
  expect(await reason(github(401))).toContain('Check GITHUB_APP_ID and GITHUB_APP_PRIVATE_KEY');
  expect(await reason(github(403))).toContain('isn’t allowed to read');
  expect(await reason(github(200, { GITHUB_APP_PRIVATE_KEY: 'not a key' }))).toContain(
    'private key can’t be used',
  );
  // A wrong App ID gets a 404 like a missing repo, but it's the app that's wrong.
  expect(await reason(github(404, {}, 404))).toContain('Check GITHUB_APP_ID');
  expect(await db.query.repos.findMany()).toHaveLength(0);
});

const story = (id: number, title: string, over = {}) => ({
  id,
  number: id,
  title,
  url: `https://github.com/x/${id}`,
  open: true,
  updatedAt: at('01-18'),
  repoId: 1,
  ...over,
});
const proposal = (issueIds: number[]) => ({
  title: 'User Login',
  ownerId: world.ids.ana,
  headId: world.ids.head,
  dueOn: '2027-02-05',
  issueIds,
});
const propose = (issueIds: number[]) =>
  call('lead', 'POST', `/projects/${world.project.id}/deliverables`, proposal(issueIds));

test('new stories are listed once each, until someone adds them', async () => {
  await link();
  await db
    .insert(t.repos)
    .values({ id: 2, fullName: 'dlsu-lscs/vault-web', projectId: world.project.id });
  await db
    .insert(t.issues)
    .values([
      story(1, '[STORY] User Login'),
      story(2, '[story]  user login', { repoId: 2 }),
      story(3, '[US-04] Course search'),
      story(4, 'CR-US-02 — Audit documents'),
      story(5, '[BACKEND] Create endpoint'),
      story(6, '[STORY] Finished one', { open: false }),
    ]);
  const page = async () => (await call('lead', 'GET', '/projects/vault')).body;
  const titles = async () => (await page()).stories.map((s: { title: string }) => s.title);
  expect(await titles()).toEqual(['User Login', 'Course search', 'Audit documents']);
  expect((await call('ana', 'GET', '/projects')).body.projects[0].newStories).toBe(3);

  const created = await propose([1, 2]);
  expect(created.status).toBe(201);
  expect(await titles()).toEqual(['Course search', 'Audit documents']);
  expect((await call('ana', 'GET', `/deliverables/${created.body.id}`)).body.issues).toHaveLength(
    2,
  );
});

test('two leads can’t add the same story at once', async () => {
  await link();
  await db.insert(t.issues).values(story(1, '[STORY] User Login'));
  const results = await Promise.all([propose([1]), propose([1])]);
  expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
  expect(await db.query.deliverables.findMany()).toHaveLength(1); // the refused one leaves nothing behind
});

test('refreshing from GitHub keeps everything entered in the dashboard', async () => {
  await link();
  await db.insert(t.issues).values(story(1, '[STORY] User Login'));
  const { body } = await propose([1]);
  await call('ana', 'POST', `/deliverables/${body.id}/acceptance`, { accept: true });
  const asked: { url: string; method: string; auth: string | null; body: string }[] = [];
  const fetchFn: Fetch = async (input, init) => {
    const headers = new Headers(init?.headers);
    asked.push({
      url: String(input),
      method: init?.method ?? 'GET',
      auth: headers.get('authorization'),
      body: String(init?.body ?? ''),
    });
    const changed = {
      id: 1,
      number: 1,
      title: '[STORY] Login, renamed',
      html_url: 'https://github.com/x/1',
      state: 'closed',
      updated_at: '2027-01-20T00:00:00Z',
    };
    const answer = String(input).endsWith('/graphql') ? NO_SPRINTS : [changed];
    return new Response(JSON.stringify(answer), {
      headers: { 'content-type': 'application/json' },
    });
  };
  await catchUpAsUser(db, at('01-18'), 'my-token', fetchFn);
  expect(await db.query.issues.findFirst()).toMatchObject({
    title: '[STORY] Login, renamed',
    open: false,
    deliverableId: body.id,
  });
  expect((await call('ana', 'GET', `/deliverables/${body.id}`)).body).toMatchObject({
    title: 'User Login',
    dueOn: '2027-02-05',
    acceptance: 'accepted',
  });
  expect(asked.length).toBeGreaterThan(0);
  // GitHub's sprint data only comes through POST, so check that it asks and never changes.
  const reads = (a: (typeof asked)[number]) =>
    a.url === 'https://api.github.com/graphql'
      ? /^\s*query\(/.test(JSON.parse(a.body).query) && !a.body.includes('mutation')
      : a.method === 'GET' && a.url.startsWith('https://api.github.com/repos/dlsu-lscs/vault/');
  expect(asked.every((a) => reads(a) && a.auth === 'token my-token')).toBe(true);
});

test('issues are linked only within the same project', async () => {
  await link();
  const issue = {
    id: 10,
    number: 7,
    title: 'Sign in',
    html_url: 'https://github.com/x',
    state: 'open',
    updated_at: '2027-01-18T00:00:00Z',
  };
  await hook('issues', { action: 'opened', repository: REPO, issue });
  const { deliverable } = await import('./world.ts');
  const mine = await deliverable(world);
  const other = await deliverable(world);
  const put = (id: string, issueIds: number[], who: 'ana' | 'ben' = 'ana') =>
    call(who, 'PUT', `/deliverables/${id}/issues`, { issueIds });
  expect((await put(mine.id, [10], 'ben')).status).toBe(403);
  expect((await put(mine.id, [10])).status).toBe(204);
  expect((await put(other.id, [10])).status).toBe(409); // already taken
  expect((await put(other.id, [555])).status).toBe(409); // doesn't exist
  expect((await call('ana', 'GET', `/deliverables/${mine.id}`)).body.issues).toMatchObject([
    { label: 'vault#7' },
  ]);
  // A later sync keeps the link.
  await hook('issues', {
    action: 'edited',
    repository: REPO,
    issue: { ...issue, title: 'New title', updated_at: '2027-01-19T00:00:00Z' },
  });
  expect((await call('ana', 'GET', `/deliverables/${mine.id}`)).body.issues).toMatchObject([
    { title: 'New title' },
  ]);
});

test.each([
  ['Closes #12', [12]],
  ['fixes: #3 and resolves #4, closes #3', [3, 4]],
  ['closes \\#61', [61]],
  ['See #9 for background', []],
  [null, []],
])('reads the issues in %j', (body, expected) => {
  expect(closedIssues(body)).toEqual(expected);
});

// --- Discord and settings ---

test('Discord is told exactly who may be pinged', async () => {
  const fetchFn = vi.fn<Fetch>(async () => json({ id: '77' }));
  const discord = createDiscord(config, fetchFn);
  await discord.toChannel('5', '@everyone hi', '1001');
  await discord.toPerson('1001', 'hi');
  const sent = fetchFn.mock.calls.map(([url, init]) => [
    String(url).replace('https://discord.com/api/v10', ''),
    JSON.parse(String(init?.body)),
  ]);
  expect(sent).toEqual([
    [
      '/channels/5/messages',
      { content: '@everyone hi', allowed_mentions: { parse: [], users: ['1001'] } },
    ],
    ['/users/@me/channels', { recipient_id: '1001' }],
    ['/channels/77/messages', { content: 'hi', allowed_mentions: { parse: [], users: [] } }],
  ]);
  expect(fetchFn.mock.calls.every(([, init]) => init?.signal instanceof AbortSignal)).toBe(true);
});

test('the app refuses to start with missing settings, and names them without values', () => {
  expect(() => loadConfig({ DATABASE_URL: 'postgres://user:hunter2@x/y' })).toThrow(
    /BETTER_AUTH_SECRET.*DISCORD_BOT_TOKEN/,
  );
  expect(() => loadConfig({ DATABASE_URL: 'postgres://user:hunter2@x/y' })).not.toThrow(/hunter2/);
});
