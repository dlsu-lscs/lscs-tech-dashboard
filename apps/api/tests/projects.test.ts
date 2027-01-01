import { eq } from 'drizzle-orm';
import { afterAll, beforeEach, expect, onTestFinished, test } from 'vitest';
import * as t from '../src/db/schema.ts';
import { RULES } from '../src/features/settings.ts';
import { call, close, config, db, reset, type World } from './world.ts';

let world: World;
beforeEach(async () => {
  world = await reset();
});
afterAll(close);

/** A proposed project with its own team, ready to be activated. */
async function project(slug: string) {
  const [team] = await db
    .insert(t.teams)
    .values({ officerYearId: world.year.id, name: slug })
    .returning();
  const [row] = await db.insert(t.projects).values({ slug, name: slug }).returning();
  if (!team || !row) throw new Error('setup failed');
  await db.insert(t.projectAssignments).values({
    projectId: row.id,
    officerYearId: world.year.id,
    teamId: team.id,
    leadId: world.ids.lead2,
  });
  return row;
}
const stage = (id: string, to: string, who: Parameters<typeof call>[0] = 'boss') =>
  call(who, 'PATCH', `/projects/${id}/stage`, { stage: to, reason: 'Planned at kickoff' });

test('one project past the limit can’t start, even when several people try at once', async () => {
  // The test world already has one active project. Fill all but the last place.
  for (let i = 2; i < RULES.activeProjects; i += 1) {
    expect((await stage((await project(`p${i}`)).id, 'active')).status).toBe(204);
  }
  // Six at once for the last place, so a missing lock shows up every time, not by luck.
  const racing = await Promise.all(['r1', 'r2', 'r3', 'r4', 'r5', 'r6'].map(project));
  const results = await Promise.all(racing.map((p) => stage(p.id, 'active')));
  expect(results.filter((r) => r.status === 204)).toHaveLength(1);
  expect(results.filter((r) => r.status === 409)).toHaveLength(racing.length - 1);
  const active = await db.query.projects.findMany({ where: eq(t.projects.stage, 'active') });
  expect(active).toHaveLength(RULES.activeProjects);

  // Pausing one frees a place again.
  await stage(world.project.id, 'paused');
  const refused = racing[results.findIndex((r) => r.status === 409)];
  expect((await stage(refused?.id ?? '', 'active')).status).toBe(204);
});

test('a stage change waits for any other one in progress, so the limit can’t be raced', async () => {
  // Racing requests usually finish one after another, so this holds the lock on purpose.
  // Without the lock, the request below would finish straight away.
  const candidate = await project('p');
  let release = () => {};
  let locked = () => {};
  const isLocked = new Promise<void>((resolve) => (locked = resolve));
  const holding = db.transaction(async (tx) => {
    await tx
      .select({ id: t.officerYears.id })
      .from(t.officerYears)
      .where(eq(t.officerYears.id, world.year.id))
      .for('update');
    locked();
    await new Promise<void>((resolve) => (release = resolve));
  });
  await isLocked;
  const request = stage(candidate.id, 'active');
  const wait = new Promise((resolve) => setTimeout(() => resolve('still waiting'), 500));
  expect(await Promise.race([request.then(() => 'finished'), wait])).toBe('still waiting');
  release();
  await holding;
  expect((await request).status).toBe(204);
});

test('only the division head changes a stage, and a reason is required and kept', async () => {
  for (const who of ['ana', 'lead', 'head', 'admin'] as const) {
    expect((await stage(world.project.id, 'paused', who)).status).toBe(403);
  }
  expect(
    (
      await call('boss', 'PATCH', `/projects/${world.project.id}/stage`, {
        stage: 'paused',
        reason: '',
      })
    ).status,
  ).toBe(400);
  await stage(world.project.id, 'paused');
  await stage(world.project.id, 'paused'); // sent twice
  expect(await db.query.projectStageChanges.findMany()).toMatchObject([
    { fromStage: 'active', toStage: 'paused', reason: 'Planned at kickoff' },
  ]);
});

test('a project needs a team and a lead, and a team has one active project', async () => {
  const created = await call('boss', 'POST', '/projects', { name: 'Align', slug: 'align' });
  expect(created.status).toBe(200);
  expect((await call('boss', 'POST', '/projects', { name: 'Again', slug: 'align' })).status).toBe(
    409,
  );
  const row = await db.query.projects.findFirst({ where: eq(t.projects.slug, 'align') });
  const id = row?.id ?? '';
  expect((await stage(id, 'active')).status).toBe(409);
  const assign = (teamId: string, leadId: string, over = {}) =>
    call('boss', 'PUT', `/projects/${id}/assignment`, {
      teamId,
      leadId,
      techLeadId: leadId,
      headId: world.ids.head,
      ...over,
    });
  expect((await assign(world.team.id, world.ids.lead2)).status).toBe(409); // not on that team
  expect((await assign(world.team.id, world.ids.lead)).status).toBe(204);
  expect((await stage(id, 'active')).body.title).toContain('already working on CCS Vault');
  expect((await assign(world.team2.id, world.ids.lead2)).status).toBe(204);
  expect((await stage(id, 'active')).status).toBe(204);
});

test('a project names its Project Manager, Tech Lead and head, and all three can run it', async () => {
  const assign = (who: Parameters<typeof call>[0], over = {}) =>
    call(who, 'PUT', `/projects/${world.project.id}/assignment`, {
      teamId: world.team.id,
      leadId: world.ids.lead,
      techLeadId: world.ids.ben,
      headId: world.ids.head,
      ...over,
    });
  for (const who of ['lead', 'head', 'admin'] as const) {
    expect((await assign(who)).status).toBe(403);
  }
  expect((await assign('boss', { techLeadId: world.ids.lead2 })).status).toBe(409); // another team
  expect((await assign('boss', { headId: world.ids.ana })).status).toBe(409); // not a head
  expect((await assign('boss', { techLeadId: undefined })).status).toBe(400);
  expect((await assign('boss')).status).toBe(204);

  const as = async (who: Parameters<typeof call>[0]) =>
    (await call(who, 'GET', '/projects/vault')).body;
  expect(await as('ana')).toMatchObject({
    lead: { name: 'lead Test' },
    techLead: { name: 'ben Test' },
    head: { name: 'head Test' },
    can: { edit: false, propose: false },
  });
  for (const who of ['lead', 'ben', 'head'] as const) {
    expect((await as(who)).can).toMatchObject({ edit: true, propose: true });
  }
  // Someone who stops being a head stops running the project too.
  await db.delete(t.roleGrants).where(eq(t.roleGrants.personId, world.ids.head));
  expect((await as('head')).can).toMatchObject({ edit: false, propose: false });
});

test('notes are edited by the lead or division head, and links must be web addresses', async () => {
  const notes = {
    summary: '',
    works: 'Sign-in',
    missing: 'Search',
    liveUrl: '',
    docsUrl: 'https://docs.example/vault',
    handoffUrl: '',
  };
  const save = (who: Parameters<typeof call>[0], over = {}) =>
    call(who, 'PUT', `/projects/${world.project.id}/notes`, { ...notes, ...over });
  expect((await save('ana')).status).toBe(403);
  expect((await save('lead2')).status).toBe(403);
  expect((await save('lead', { liveUrl: 'javascript:alert(1)' })).status).toBe(400);
  expect((await save('lead')).status).toBe(204);
  expect((await call('outsider', 'GET', '/projects/vault')).body).toMatchObject({
    works: 'Sign-in',
    docsUrl: 'https://docs.example/vault',
    liveUrl: null,
    notesNeedChecking: false,
  });
});

test('every team is listed, including what a team without a project is doing', async () => {
  const save = (who: Parameters<typeof call>[0]) =>
    call(who, 'PUT', `/admin/teams/${world.team2.id}`, {
      name: 'Team 2',
      currentWork: 'Supports live systems',
      leadId: world.ids.lead2,
      memberIds: [world.ids.outsider],
    });
  expect((await save('lead2')).status).toBe(403);
  expect((await save('admin')).status).toBe(204);
  const { teams } = (await call('ana', 'GET', '/projects')).body;
  expect(teams).toMatchObject([
    { name: 'Team 1', activeProject: 'CCS Vault' },
    { name: 'Team 2', activeProject: null, currentWork: 'Supports live systems' },
  ]);
});

test('admins can’t give out roles, and nobody can lock themselves out', async () => {
  // Roles are given here only while LSCS Core is off.
  const before = [...config.INTEGRATIONS];
  config.INTEGRATIONS.splice(0, Infinity, 'github');
  onTestFinished(() => {
    config.INTEGRATIONS.splice(0, Infinity, ...before);
  });
  const roles = (who: Parameters<typeof call>[0], id: string, body: object) =>
    call(who, 'PUT', `/admin/people/${id}/roles`, body);
  expect((await roles('admin', world.ids.admin, { divisionHead: true, admin: true })).status).toBe(
    403,
  );
  expect((await roles('boss', world.ids.boss, { divisionHead: false, admin: false })).status).toBe(
    409,
  );
  expect((await roles('boss', world.ids.ben, { divisionHead: false, admin: true })).status).toBe(
    204,
  );
  expect((await call('ben', 'GET', '/admin/people')).status).toBe(200);
  expect((await call('ana', 'GET', '/admin/people')).status).toBe(403);
});

test('the next officer year starts empty, and roles don’t carry over', async () => {
  const year = {
    name: '42nd LSCS',
    startsOn: '2027-10-01',
    endsOn: '2028-09-30',
    terms: [{ name: 'Term 1', startsOn: '2027-10-04', endsOn: '2027-12-18' }],
  };
  expect((await call('admin', 'POST', '/admin/officer-years', year)).status).toBe(403);
  expect(
    (
      await call('boss', 'POST', '/admin/officer-years', {
        ...year,
        terms: [{ name: 'T', startsOn: '2027-01-01', endsOn: '2027-02-01' }],
      })
    ).status,
  ).toBe(409);
  expect((await call('boss', 'POST', '/admin/officer-years', year)).status).toBe(204);
  const { setNow, at } = await import('./world.ts');
  setNow(at('10-05'));
  expect((await call('boss', 'GET', '/me')).body).toMatchObject({
    officerYear: '42nd LSCS',
    roles: { divisionHead: true },
  });
  expect((await call('admin', 'GET', '/me')).body.roles.admin).toBe(false);
  expect((await call('head', 'GET', '/me')).body.roles.head).toBe(false);
});
