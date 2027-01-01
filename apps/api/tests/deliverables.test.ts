import { eq } from 'drizzle-orm';
import { afterAll, beforeEach, expect, test } from 'vitest';
import * as t from '../src/db/schema.ts';
import { at, call, close, db, deliverable, reset, setNow, type World } from './world.ts';

let world: World;
beforeEach(async () => {
  world = await reset();
});
afterAll(close);

const get = async (id: string) => {
  const row = await db.query.deliverables.findFirst({ where: eq(t.deliverables.id, id) });
  if (!row) throw new Error('missing');
  return row;
};
const offer = (over = {}) => ({
  title: 'Students can sign in',
  ownerId: world.ids.ana,
  headId: world.ids.head,
  dueOn: '2027-01-29',
  ...over,
});
const propose = (who: Parameters<typeof call>[0], over = {}) =>
  call(who, 'POST', `/projects/${world.project.id}/deliverables`, offer(over));

test('work is offered, accepted, checked and finished', async () => {
  const created = await propose('lead');
  expect(created.status).toBe(201);
  const path = `/deliverables/${created.body.id}`;
  expect((await call('ana', 'GET', path)).body).toMatchObject({
    status: 'not_ready',
    can: { accept: true, update: false },
  });

  expect((await call('ana', 'POST', `${path}/acceptance`, { accept: true })).status).toBe(204);
  expect((await call('ana', 'POST', `${path}/acceptance`, { accept: true })).status).toBe(204); // sent twice
  expect(await get(created.body.id)).toMatchObject({
    originalDueOn: '2027-01-29',
    acceptance: 'accepted',
  });

  expect((await call('ana', 'POST', `${path}/completion`, { done: true })).status).toBe(403); // not your own work
  await call('ana', 'POST', `${path}/updates`, { progress: 'ready', note: 'It’s on staging' });
  expect((await call('lead', 'GET', path)).body.status).toBe('ready');
  expect((await call('lead', 'POST', `${path}/completion`, { done: true })).status).toBe(204);
  expect((await call('ana', 'GET', path)).body.status).toBe('done');
});

test('only the proposed owner can accept', async () => {
  const { body } = await propose('lead');
  for (const who of ['ben', 'lead', 'head', 'boss', 'outsider'] as const) {
    expect(
      (await call(who, 'POST', `/deliverables/${body.id}/acceptance`, { accept: true })).status,
    ).toBe(403);
  }
  expect((await get(body.id)).acceptance).toBe('pending');
});

test('declined work can be offered to someone else', async () => {
  const { body } = await propose('lead');
  await call('ana', 'POST', `/deliverables/${body.id}/acceptance`, {
    accept: false,
    note: 'I have two exams',
  });
  const path = `/deliverables/${body.id}/offer`;
  expect(
    (await call('outsider', 'PUT', path, { ownerId: world.ids.ben, dueOn: '2027-02-05' })).status,
  ).toBe(403);
  expect(
    (await call('lead', 'PUT', path, { ownerId: world.ids.ben, dueOn: '2027-02-05' })).status,
  ).toBe(204);
  expect(
    (await call('ben', 'POST', `/deliverables/${body.id}/acceptance`, { accept: true })).status,
  ).toBe(204);
});

test('work imported without an owner or date can be offered, but not once it’s done', async () => {
  const blank = {
    ownerId: null,
    acceptance: 'pending',
    acceptedAt: null,
    originalDueOn: null,
  } as const;
  const { id } = await deliverable(world, blank);
  await db.update(t.deliverables).set({ dueOn: null }).where(eq(t.deliverables.id, id));
  expect((await call('head', 'GET', `/deliverables/${id}`)).body).toMatchObject({
    status: 'not_ready',
    can: { offer: true },
  });
  const give = () =>
    call('head', 'PUT', `/deliverables/${id}/offer`, {
      ownerId: world.ids.ana,
      dueOn: '2027-02-05',
    });
  expect((await give()).status).toBe(204);
  expect((await call('ana', 'GET', `/deliverables/${id}`)).body.can.accept).toBe(true);

  await db
    .update(t.deliverables)
    .set({ progress: 'done', doneAt: at('01-18') })
    .where(eq(t.deliverables.id, id));
  expect((await give()).status).toBe(409);
  expect((await call('head', 'GET', `/deliverables/${id}`)).body.can.offer).toBe(false);
});

test('who can propose work, and what is refused', async () => {
  expect((await propose(null)).status).toBe(401);
  expect((await propose('gone')).status).toBe(403);
  expect((await propose('ana')).status).toBe(403);
  expect((await propose('lead2')).status).toBe(403);
  expect((await propose('head')).status).toBe(201);
  expect((await propose('lead', { dueOn: '2027-01-17' })).status).toBe(409);
  expect((await propose('lead', { headId: world.ids.ben })).status).toBe(409);
  expect((await propose('lead', { ownerId: world.ids.gone })).status).toBe(409);
  const invalid = await propose('lead', { title: ' ', dueOn: 'soon' });
  expect(invalid.status).toBe(400);
  expect(Object.keys(invalid.body.fields).sort()).toEqual(['dueOn', 'title']);
});

test('the database itself refuses to change an original date', async () => {
  const { id } = await deliverable(world);
  await expect(
    db.update(t.deliverables).set({ originalDueOn: '2027-03-01' }).where(eq(t.deliverables.id, id)),
  ).rejects.toMatchObject({ cause: { message: 'original_due_on cannot be changed' } });
});

const more = (id: string, dueOn: string, who: Parameters<typeof call>[0] = 'ana') =>
  call(who, 'POST', `/deliverables/${id}/extensions`, {
    kind: 'extension',
    dueOn,
    reason: 'Midterms',
  });

test('an extension moves the date, keeps the original, and has limits', async () => {
  const { id } = await deliverable(world);
  expect((await more(id, '2027-02-05', 'ben')).status).toBe(403);
  expect((await more(id, '2027-02-06')).status).toBe(409); // over 7 days
  expect((await more(id, '2027-01-28')).status).toBe(409); // earlier
  expect((await more(id, '2027-02-05')).status).toBe(204);
  expect((await more(id, '2027-02-05')).status).toBe(204); // sent twice, counted once
  const { body } = await call('ana', 'GET', `/deliverables/${id}`);
  expect(body).toMatchObject({
    dueOn: '2027-02-05',
    originalDueOn: '2027-01-29',
    timesMoved: 1,
    extensionsLeft: 1,
  });
});

test('extensions run out per term, and emergencies don’t use them up', async () => {
  const { id } = await deliverable(world);
  await more(id, '2027-01-30');
  await more(id, '2027-01-31');
  expect((await more(id, '2027-02-01')).status).toBe(409);
  const emergency = await call('ana', 'POST', `/deliverables/${id}/extensions`, {
    kind: 'emergency',
    dueOn: '2027-02-10',
    reason: 'private health details',
  });
  expect(emergency.status).toBe(204);
  const saved = await db.query.dateChanges.findMany();
  expect(saved.map((c) => c.reason)).toEqual(['Midterms', 'Midterms', 'Emergency']); // details never stored

  setNow(at('05-10')); // the next term
  const next = await deliverable(world, { dueOn: '2027-05-20' });
  expect((await more(next.id, '2027-05-22')).status).toBe(204);
});

test('two requests at once can’t both use the last extension', async () => {
  const [a, b, c] = [await deliverable(world), await deliverable(world), await deliverable(world)];
  await more(a.id, '2027-01-30');
  const results = await Promise.all([b, c].map((d) => more(d.id, '2027-01-30')));
  expect(results.map((r) => r.status).sort()).toEqual([204, 409]);
});

test('after the date passes, the project’s own leads decide, and never the owner', async () => {
  const { id } = await deliverable(world, { dueOn: '2027-01-15' });
  expect((await more(id, '2027-01-20')).status).toBe(409);
  const decide = (who: Parameters<typeof call>[0]) =>
    call(who, 'POST', `/deliverables/${id}/decisions`, {
      kind: 'move_date',
      note: 'Smaller scope',
      dueOn: '2027-01-25',
    });
  for (const who of ['ana', 'ben', 'lead2', 'outsider', 'admin'] as const)
    expect((await decide(who)).status).toBe(403);
  const next = async () => {
    const [first] = (await call('head', 'GET', '/attention')).body;
    return [first.needsDecision, first.decidesNext.map((p: { name: string }) => p.name)];
  };
  // The Project Manager has two days, then the head has two.
  setNow(at('01-17'));
  expect(await next()).toEqual([true, ['lead Test']]);
  setNow(at('01-18'));
  expect(await next()).toEqual([true, ['head Test']]);
  setNow(at('01-20'));
  expect(await next()).toEqual([true, ['boss Test']]);
  expect((await decide('lead')).status).toBe(204); // their turn passing doesn't lock them out
  expect((await call('ana', 'GET', `/deliverables/${id}`)).body).toMatchObject({
    dueOn: '2027-01-25',
    originalDueOn: '2027-01-15',
  });
});

test('nobody decides about their own late work, except the division head', async () => {
  const late = async (ownerId: string) =>
    (await deliverable(world, { dueOn: '2027-01-15', ownerId })).id;
  const decide = async (who: Parameters<typeof call>[0], id: string) =>
    (await call(who, 'POST', `/deliverables/${id}/decisions`, { kind: 'help', note: 'x' })).status;
  const [managers, heads, bosses] = [
    await late(world.ids.lead),
    await late(world.ids.head),
    await late(world.ids.boss),
  ];
  expect(await decide('lead', managers)).toBe(403);
  expect((await call('lead', 'GET', `/deliverables/${managers}`)).body).toMatchObject({
    decidesNext: [{ name: 'head Test' }],
    can: { decide: false },
  });
  expect(await decide('head', heads)).toBe(403);
  expect(await decide('head', managers)).toBe(204);
  expect(await decide('lead', heads)).toBe(204);
  expect(await decide('boss', bosses)).toBe(204);
});

test('reassigned work has to be accepted again and keeps its original date', async () => {
  const { id } = await deliverable(world, { dueOn: '2027-01-15' });
  const to = (ownerId: string) =>
    call('head', 'POST', `/deliverables/${id}/decisions`, {
      kind: 'reassign',
      note: 'Ben has time',
      ownerId,
      dueOn: '2027-01-29',
    });
  expect((await to(world.ids.ana)).status).toBe(409);
  expect(await db.query.decisions.findMany()).toHaveLength(0); // nothing half-saved
  expect((await to(world.ids.ben)).status).toBe(204);
  expect(
    (await call('ben', 'POST', `/deliverables/${id}/acceptance`, { accept: true })).status,
  ).toBe(204);
  expect(await get(id)).toMatchObject({
    ownerId: world.ids.ben,
    originalDueOn: '2027-01-15',
    dueOn: '2027-01-29',
  });
});

test('blocking needs a reason, happens once, and can be cleared', async () => {
  const { id } = await deliverable(world);
  const path = `/deliverables/${id}/blockers`;
  expect((await call('ana', 'POST', path, { reason: '' })).status).toBe(400);
  expect((await call('outsider', 'POST', path, { reason: 'x' })).status).toBe(403);
  expect((await call('ana', 'POST', path, { reason: 'No course list' })).status).toBe(204);
  expect((await call('ana', 'POST', path, { reason: 'Something else' })).status).toBe(409);
  const { body } = await call('ana', 'GET', `/deliverables/${id}`);
  expect(body.status).toBe('blocked');
  expect((await call('outsider', 'DELETE', `/blockers/${body.openBlockerId}`)).status).toBe(403);
  expect((await call('ana', 'DELETE', `/blockers/${body.openBlockerId}`)).status).toBe(204);
  expect((await call('ana', 'GET', `/deliverables/${id}`)).body.status).not.toBe('blocked');
});

test('people outside the work can’t see that it’s late, why, or its history', async () => {
  const { id } = await deliverable(world, { dueOn: '2027-01-15' });
  await call('ana', 'POST', `/deliverables/${id}/blockers`, { reason: 'Private reason' });
  for (const who of ['outsider', 'ben', 'admin', 'lead2'] as const) {
    const one = (await call(who, 'GET', `/deliverables/${id}`)).body;
    expect(one).toMatchObject({
      status: 'in_progress',
      blockedReason: null,
      history: [],
      needsDecision: false,
      timesMoved: 0,
    });
    const project = (await call(who, 'GET', '/projects/vault')).body;
    expect(JSON.stringify(project)).not.toContain('Private reason');
    expect(project.deliverables[0].status).toBe('in_progress');
    expect((await call(who, 'GET', '/attention')).body).toEqual([]);
  }
  for (const who of ['ana', 'lead', 'head', 'boss'] as const) {
    expect((await call(who, 'GET', `/deliverables/${id}`)).body.status).toBe('late');
  }
});

test('changes sent from another website are refused', async () => {
  const { id } = await deliverable(world);
  const from = (origin: string) =>
    call('ana', 'POST', `/deliverables/${id}/updates`, { progress: 'on_track' }, { origin });
  expect((await from('https://evil.example')).status).toBe(403);
  expect((await from('http://localhost:3000')).status).toBe(204);
});

test('errors are safe and traceable', async () => {
  const bad = await call('ana', 'POST', '/projects/not-an-id/deliverables', '{"broken');
  expect(bad.status).toBe(400);
  expect(bad.body.requestId).toBe(bad.headers.get('x-request-id'));
  expect((await call('ana', 'GET', '/deliverables/not-an-id')).status).toBe(404);
  expect((await call('ana', 'GET', '/nothing-here')).status).toBe(404);
  expect((await call(null, 'GET', '/me')).status).toBe(401);
  expect((await call('gone', 'GET', '/me')).status).toBe(403);
});
