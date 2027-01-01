import type { AddressInfo } from 'node:net';
import { eq } from 'drizzle-orm';
import { afterAll, beforeEach, expect, test } from 'vitest';
import { createApp } from '../src/app.ts';
import { requireMember } from '../src/auth.ts';
import * as t from '../src/db/schema.ts';
import { createCoreCheck, PAUSE_MS, RECHECK_MS } from '../src/integrations/core-check.ts';
import { NeedsConfirmation, syncCore } from '../src/integrations/core.ts';
import { createGithub } from '../src/integrations/github.ts';
import type { Fetch } from '../src/integrations/http.ts';
import { at, close, config, db, reset } from './world.ts';

// --- A made-up LSCS Core, answering POST /member like the real one ---

type Answer = { status: number; body: unknown } | 'down';
let answers: Map<string, Answer>;
let asked: { url: string; email: string; key: string | null }[];
const coreFetch: Fetch = async (input, init) => {
  const email = (JSON.parse(String(init?.body)) as { email: string }).email;
  const key = new Headers(init?.headers).get('authorization');
  asked.push({ url: String(input), email, key });
  const answer = answers.get(email) ?? {
    status: 404,
    body: { error: 'Not an LSCS member', state: 'absent' },
  };
  if (answer === 'down') throw new DOMException('timed out', 'TimeoutError');
  return Response.json(answer.body, { status: answer.status });
};
const person = (name: string, roles: string[]) => ({
  id: '6a1f0c2e-0000-4000-8000-000000000000',
  email: `${name}@dlsu.edu.ph`,
  full_name: `${name} Core`,
  position_id: 'JO',
  committee_id: 'SI',
  committee_name: 'Systems and Infrastructure',
  division_name: 'Technology',
  positions: [],
  roles,
});
const inCore = (name: string, roles: string[]) => {
  answers.set(`${name}@dlsu.edu.ph`, { status: 200, body: person(name, roles) });
};
const notInCore = (name: string) => {
  answers.delete(`${name}@dlsu.edu.ph`);
};

// The check keeps a short pause after a failure, so each test gets its own.
let check: ReturnType<typeof createCoreCheck>;
let clock: Date;
const later = (ms: number) => {
  clock = new Date(clock.getTime() + ms);
};
const server = createApp({
  config,
  db,
  github: createGithub(config),
  emailOf: async (req) => req.get('x-test-email') ?? null,
  checkWithCore: (email, now) => check(email, now),
  now: () => clock,
}).listen(0);
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1`;
const me = async (who: string) => {
  const response = await fetch(`${base}/me`, { headers: { 'x-test-email': `${who}@dlsu.edu.ph` } });
  return { status: response.status, roles: (await response.json()).roles };
};
const signIn = (email: string, emailVerified = true) =>
  requireMember(db, { email, emailVerified }, check);

beforeEach(async () => {
  await reset();
  answers = new Map();
  asked = [];
  check = createCoreCheck(db, config, { fetchFn: coreFetch });
  clock = at('01-18');
  inCore('ana', ['member']);
  inCore('head', ['head']);
  inCore('boss', ['division_head']);
  inCore('admin', ['admin']);
});
afterAll(async () => {
  server.close();
  await close();
});

test('someone given a role in Core today can sign in, without waiting for the sync', async () => {
  inCore('new', ['head']);
  await signIn('New@dlsu.edu.ph');
  expect(await db.query.people.findFirst({ where: eq(t.people.email, 'new@dlsu.edu.ph') })).toEqual(
    expect.objectContaining({ fullName: 'new Core', active: true }),
  );
});

test('someone Core doesn’t know, or gives no dashboard role, can’t sign in', async () => {
  inCore('norole', []);
  await expect(signIn('stranger@dlsu.edu.ph')).rejects.toThrow();
  await expect(signIn('norole@dlsu.edu.ph')).rejects.toThrow();
  const people = (await db.query.people.findMany()).map((p) => p.email);
  expect(people).not.toContain('stranger@dlsu.edu.ph');
  expect(people).not.toContain('norole@dlsu.edu.ph');
});

test('Core isn’t asked about an email Google hasn’t verified', async () => {
  await expect(signIn('ana@dlsu.edu.ph', false)).rejects.toThrow();
  expect(asked).toEqual([]);
});

test('Core is asked with the key, and the email stays out of the address', async () => {
  await me('ana');
  expect(asked).toEqual([
    { url: 'http://core.test/member', email: 'ana@dlsu.edu.ph', key: 'Bearer test' },
  ]);
});

test('Core is asked again only after a few minutes', async () => {
  await me('ana');
  later(RECHECK_MS - 1000);
  await me('ana');
  expect(asked).toHaveLength(1);
  later(2000);
  await me('ana');
  expect(asked).toHaveLength(2);
});

test('a change in Core shows within minutes: a new head, then someone removed', async () => {
  expect((await me('ana')).roles).toMatchObject({ head: false });
  inCore('ana', ['head']);
  later(RECHECK_MS);
  expect((await me('ana')).roles).toMatchObject({ head: true });
  inCore('ana', ['member']);
  later(RECHECK_MS);
  expect((await me('ana')).roles).toMatchObject({ head: false });
  notInCore('ana');
  later(RECHECK_MS);
  expect((await me('ana')).status).toBe(403);
  inCore('ana', ['member']); // a mistake in Core, now fixed
  later(RECHECK_MS);
  expect((await me('ana')).status).toBe(200);
});

test('roles given in the dashboard before Core was connected don’t count', async () => {
  inCore('admin', ['member']);
  expect(await me('admin')).toMatchObject({ status: 200, roles: { admin: false } });
});

test.each([
  ['isn’t in Core', () => notInCore('boss')],
  ['loses the role', () => inCore('boss', ['member'])],
])('the last division head who %s keeps it until the next one is here', async (_name, change) => {
  change();
  expect((await me('boss')).roles).toMatchObject({ divisionHead: true });
  inCore('ana', ['division_head']);
  expect((await me('ana')).roles).toMatchObject({ divisionHead: true });
  later(RECHECK_MS);
  expect((await me('boss')).roles?.divisionHead ?? false).toBe(false);
});

test('while Core is down, the last answer is kept and requests stop waiting on it', async () => {
  answers.set('head@dlsu.edu.ph', 'down');
  expect((await me('head')).roles).toMatchObject({ head: true });
  expect((await me('ana')).status).toBe(200); // not asked: Core just failed
  expect(asked.map((a) => a.email)).toEqual(['head@dlsu.edu.ph']);
  later(PAUSE_MS);
  await me('ana');
  expect(asked.map((a) => a.email)).toEqual(['head@dlsu.edu.ph', 'ana@dlsu.edu.ph']);
});

test.each([
  ['an error', { status: 500, body: { error: 'oops' } }],
  ['a refused key', { status: 401, body: { error: 'Send a working LSCS Core key' } }],
  ['a 404 that isn’t “absent”', { status: 404, body: 'Not Found' }],
  ['someone else', { status: 200, body: person('other', ['admin']) }],
  ['the wrong shape', { status: 200, body: { nope: true } }],
] as [string, Answer][])('an answer with %s changes nothing', async (_name, answer) => {
  answers.set('head@dlsu.edu.ph', answer);
  expect((await me('head')).roles).toMatchObject({ head: true, admin: false });
  expect((await db.query.people.findMany()).map((p) => p.email)).not.toContain('other@dlsu.edu.ph');
});

test('several requests at once, during a sync, all work', async () => {
  const list = ['ana', 'head', 'boss', 'admin'].map((n) => {
    const answer = answers.get(`${n}@dlsu.edu.ph`);
    return typeof answer === 'object' ? answer.body : undefined;
  });
  const sync = syncCore(db, config, clock, {
    confirmed: true,
    fetchFn: async () => Response.json(list),
  });
  const results = await Promise.all([me('head'), me('head'), me('head'), me('admin'), sync]);
  expect(results.slice(0, 4).map((r) => r?.status)).toEqual([200, 200, 200, 200]);
  expect((await me('head')).roles).toMatchObject({ head: true });
  expect((await me('admin')).roles).toMatchObject({ admin: true });
});

test('signing in during a new officer year doesn’t skip confirming its first sync', async () => {
  await db.delete(t.positions);
  await me('boss');
  const everyone = (await db.query.people.findMany()).map((p) =>
    person(
      p.email.split('@')[0] ?? '',
      p.email.startsWith('boss') ? ['division_head'] : ['member'],
    ),
  );
  await expect(
    syncCore(db, config, clock, { fetchFn: async () => Response.json(everyone) }),
  ).rejects.toBeInstanceOf(NeedsConfirmation);
});

test('while Core is off, nobody is asked about', async () => {
  check = createCoreCheck(db, { ...config, INTEGRATIONS: ['github'] }, { fetchFn: coreFetch });
  notInCore('ana');
  expect((await me('ana')).status).toBe(200);
  expect(asked).toEqual([]);
});
