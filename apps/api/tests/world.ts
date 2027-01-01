import { generateKeyPairSync } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { sql } from 'drizzle-orm';
import { createApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { connect } from '../src/db/client.ts';
import * as t from '../src/db/schema.ts';
import { createGithub } from '../src/integrations/github.ts';
import { testDatabaseUrl } from './database-url.ts';

const { privateKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs1', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});
export const config = loadConfig({
  NODE_ENV: 'test',
  DATABASE_URL: testDatabaseUrl,
  BETTER_AUTH_SECRET: 'made-up-secret-for-tests-only-000000',
  BETTER_AUTH_URL: 'http://localhost:3000',
  GOOGLE_CLIENT_ID: 'test',
  GOOGLE_CLIENT_SECRET: 'test',
  CORE_API_URL: 'http://core.test',
  CORE_API_KEY: 'test',
  GITHUB_APP_ID: '1',
  GITHUB_APP_PRIVATE_KEY: privateKey,
  GITHUB_WEBHOOK_SECRET: 'test-webhook-secret',
  DISCORD_BOT_TOKEN: 'test',
  DISCORD_HEADS_CHANNEL_ID: '999',
});
export const { db, pool } = connect(testDatabaseUrl);

/** January 18, 2027 is a Monday. Times are in Manila. */
export const at = (day: string, time = '10:00') => new Date(`2027-${day}T${time}:00+08:00`);

const NAMES = [
  'ana',
  'ben',
  'cara',
  'lead',
  'lead2',
  'head',
  'boss',
  'admin',
  'outsider',
  'gone',
] as const;
export type Name = (typeof NAMES)[number];

let clock = at('01-18');
export const setNow = (now: Date) => {
  clock = now;
};

const github = createGithub(config);
const server = createApp({
  config,
  db,
  github,
  emailOf: async (req) => req.get('x-test-email') ?? null,
  now: () => clock,
}).listen(0);
const base = () => `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1`;
export const close = async () => {
  server.close();
  await pool.end();
};

/** Calls the real API over HTTP as one of the made-up people, or signed out. */
export async function call(
  who: Name | null,
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = {},
) {
  const response = await fetch(`${base()}${path}`, {
    method,
    headers: {
      ...(body !== undefined && { 'content-type': 'application/json' }),
      ...(who && { 'x-test-email': `${who}@dlsu.edu.ph` }),
      ...headers,
    },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });
  const text = await response.text();
  return {
    status: response.status,
    body: text ? JSON.parse(text) : undefined,
    headers: response.headers,
  };
}

/** Empties the database and sets up one officer year with a team and an active project. */
export async function reset() {
  clock = at('01-18');
  await db.execute(
    sql`truncate officer_years, people, projects, sprints, "user", verification, webhook_deliveries, sync_runs cascade`,
  );
  const [year] = await db
    .insert(t.officerYears)
    .values({ name: '41st LSCS', startsOn: '2026-10-01', endsOn: '2027-09-30' })
    .returning();
  if (!year) throw new Error('no year');
  const [term, nextTerm] = await db
    .insert(t.terms)
    .values([
      { officerYearId: year.id, name: 'Term 2', startsOn: '2027-01-04', endsOn: '2027-04-17' },
      { officerYearId: year.id, name: 'Term 3', startsOn: '2027-05-03', endsOn: '2027-08-14' },
    ])
    .returning();
  const people = await db
    .insert(t.people)
    .values(
      NAMES.map((name) => ({
        email: `${name}@dlsu.edu.ph`,
        fullName: `${name} Test`,
        active: name !== 'gone',
      })),
    )
    .returning();
  const ids = Object.fromEntries(people.map((p) => [p.email.split('@')[0], p.id])) as Record<
    Name,
    string
  >;
  await db.insert(t.positions).values(
    NAMES.map((name) => ({
      personId: ids[name],
      officerYearId: year.id,
      positionCode: name === 'head' ? 'VP' : 'MEM',
      committeeCode: 'SI',
      committeeName: 'Systems and Infrastructure',
    })),
  );
  await db.insert(t.roleGrants).values([
    { personId: ids.boss, officerYearId: year.id, role: 'division_head' },
    { personId: ids.head, officerYearId: year.id, role: 'head' },
    { personId: ids.admin, officerYearId: year.id, role: 'admin' },
  ]);
  const [team, team2] = await db
    .insert(t.teams)
    .values([
      { officerYearId: year.id, name: 'Team 1', discordChannelId: '111' },
      { officerYearId: year.id, name: 'Team 2', discordChannelId: '222' },
    ])
    .returning();
  const [project] = await db
    .insert(t.projects)
    .values({ slug: 'vault', name: 'CCS Vault', stage: 'active' })
    .returning();
  if (!term || !nextTerm || !team || !team2 || !project) throw new Error('setup failed');
  await db.insert(t.teamMembers).values([
    { teamId: team.id, personId: ids.lead, isLead: true },
    { teamId: team.id, personId: ids.ana },
    { teamId: team.id, personId: ids.ben },
    { teamId: team2.id, personId: ids.lead2, isLead: true },
    { teamId: team2.id, personId: ids.outsider },
  ]);
  await db.insert(t.projectAssignments).values({
    projectId: project.id,
    officerYearId: year.id,
    teamId: team.id,
    leadId: ids.lead,
    techLeadId: ids.lead,
    headId: ids.head,
  });
  return { year, term, nextTerm, team, team2, project, ids };
}
export type World = Awaited<ReturnType<typeof reset>>;

let title = 0;
/** A deliverable Ana has already accepted, unless told otherwise. */
export async function deliverable(
  world: World,
  values: Partial<typeof t.deliverables.$inferInsert> = {},
) {
  title += 1;
  const dueOn = values.dueOn ?? '2027-01-29';
  const [row] = await db
    .insert(t.deliverables)
    .values({
      projectId: world.project.id,
      title: `Deliverable ${title}`,
      ownerId: world.ids.ana,
      headId: world.ids.head,
      createdById: world.ids.lead,
      acceptance: 'accepted',
      acceptedAt: at('01-05'),
      originalDueOn: dueOn,
      ...values,
      dueOn,
    })
    .returning();
  if (!row) throw new Error('no deliverable');
  return row;
}
