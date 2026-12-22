import { afterAll, beforeEach, expect, test } from 'vitest';
import * as t from '../src/db/schema.ts';
import { openFollowUps } from '../src/features/follow-ups/service.ts';
import { findPings } from '../src/features/pings/find.ts';
import { sendPings, split } from '../src/features/pings/send.ts';
import type { Discord } from '../src/integrations/discord.ts';
import { at, close, db, deliverable, reset, type World } from './world.ts';

let world: World;
let sent: { where: string; text: string; mention?: string }[];
let broken = false;
const discord: Discord = {
  async toChannel(id, text, mention) {
    if (broken) throw new Error('Discord answered 503');
    sent.push({ where: `#${id}`, text, ...(mention && { mention }) });
  },
  async toPerson(id, text) {
    if (broken) throw new Error('Discord answered 503');
    sent.push({ where: `@${id}`, text });
  },
};
beforeEach(async () => {
  world = await reset();
  sent = [];
  broken = false;
  await db.insert(t.linkedAccounts).values([
    { personId: world.ids.ana, githubLogin: 'ana-gh', discordUserId: '1001', discordDms: true },
    { personId: world.ids.lead, githubLogin: 'lead-gh', discordUserId: '1002' },
    { personId: world.ids.head, discordUserId: '1003' },
    { personId: world.ids.boss, discordUserId: '1004', discordDms: true },
  ]);
});
afterAll(close);

const find = (now: Date) => findPings(db, world.year.id, now, 'https://dash.test');
const run = async (now: Date) => {
  await find(now);
  await sendPings(db, discord, '999', now);
};
const keys = async () =>
  (await db.query.notifications.findMany()).map((n) => n.dedupeKey.split(':')[0]).sort();

test('each problem is pinged once, however often it’s checked', async () => {
  await deliverable(world, { dueOn: '2027-01-21' });
  await run(at('01-18', '08:00'));
  await run(at('01-18', '09:00'));
  await run(at('01-19', '09:00'));
  expect(sent).toHaveLength(1);
  expect(sent[0]).toMatchObject({ where: '@1001', text: expect.stringContaining('in 3 days') });
});

test('nothing is found or sent at night, and it waits for morning', async () => {
  await deliverable(world, { dueOn: '2027-01-18' });
  await run(at('01-19', '03:00'));
  expect(sent).toHaveLength(0);
  await find(at('01-19', '20:59'));
  await sendPings(db, discord, '999', at('01-19', '21:00'));
  expect(sent).toHaveLength(0);
  await run(at('01-20', '08:00'));
  // The owner and head hear about yesterday's date, and by now the division head does too.
  expect(sent.map((s) => s.where).sort()).toEqual(['#111', '@1001', '@1004']);
});

test('late work goes to the owner and head, then the division head if nobody decides', async () => {
  const { id } = await deliverable(world, { dueOn: '2027-01-18' });
  await run(at('01-19'));
  expect(sent).toHaveLength(2);
  await run(at('01-20'));
  expect(sent.at(-1)).toMatchObject({
    where: '@1004',
    text: expect.stringContaining('Nobody has decided'),
  });

  await db.insert(t.decisions).values({
    deliverableId: id,
    kind: 'help',
    note: 'x',
    decidedById: world.ids.head,
    createdAt: at('01-19'),
  });
  await db.delete(t.notifications);
  await find(at('01-20'));
  expect(await keys()).toEqual(['late', 'late']);
});

test('pings for one person are combined, and only that person can be mentioned', async () => {
  await deliverable(world, {
    dueOn: '2027-01-18',
    title: '@everyone look',
    ownerId: world.ids.lead,
  });
  await deliverable(world, { dueOn: '2027-01-18', ownerId: world.ids.lead });
  await run(at('01-19'));
  const toLead = sent.filter((s) => s.mention === '1002');
  expect(toLead).toHaveLength(1);
  expect(toLead[0]?.text).toContain('@everyone look');
});

test('someone without Discord is covered by their head', async () => {
  await deliverable(world, { dueOn: '2027-01-21', ownerId: world.ids.ben });
  await run(at('01-18'));
  expect(sent).toMatchObject([
    { where: '#111', mention: '1003', text: expect.stringContaining('For ben Test') },
  ]);
});

test('follow-ups are only ever sent privately, and never described', async () => {
  await deliverable(world, { dueOn: '2027-01-15', title: 'Secret title' });
  await openFollowUps(db, world.year.id, at('01-18'));
  await run(at('01-18'));
  const about = sent.filter((s) => s.text.includes('/follow-ups'));
  expect(about).toHaveLength(1); // Ana has DMs on. The lead doesn't, so they aren't pinged in a channel.
  expect(about[0]?.where).toBe('@1001');
  await db.delete(t.notifications);
  await db.insert(t.notifications).values({
    dedupeKey: 'x',
    recipientId: world.ids.lead,
    private: true,
    teamId: world.team.id,
    text: 'private',
    createdAt: at('01-18'),
    nextAttemptAt: at('01-18'),
  });
  sent = [];
  await sendPings(db, discord, '999', at('01-18'));
  expect(sent).toHaveLength(0);
});

test('Friday’s reminder goes only to people who haven’t updated', async () => {
  const quiet = await deliverable(world, { dueOn: '2027-02-12' });
  const active = await deliverable(world, { dueOn: '2027-02-12' });
  await db.insert(t.updates).values({
    deliverableId: active.id,
    authorId: world.ids.ana,
    progress: 'on_track',
    createdAt: at('01-20'),
  });
  await find(at('01-22', '17:59'));
  expect(await keys()).toEqual([]);
  await find(at('01-22', '18:00'));
  expect((await db.query.notifications.findMany()).map((n) => n.dedupeKey)).toEqual([
    `update:${quiet.id}:2027-01-18`,
  ]);
});

test('the Saturday summary goes out once, even when all is well', async () => {
  await run(at('01-23', '08:59'));
  expect(sent).toHaveLength(0);
  await run(at('01-23', '09:00'));
  await run(at('01-23', '15:00'));
  expect(sent).toMatchObject([{ where: '#999', text: expect.stringContaining('Nothing is late') }]);
});

test('exam mode pauses everything', async () => {
  await deliverable(world, { dueOn: '2027-01-18' });
  await db
    .insert(t.examModes)
    .values({ startsOn: '2027-01-19', endsOn: '2027-01-23', createdById: world.ids.boss });
  await run(at('01-19'));
  await run(at('01-23'));
  expect(sent).toHaveLength(0);
});

test('reviews waiting over 48 hours are pinged, unless GitHub’s data is old', async () => {
  await db
    .insert(t.repos)
    .values({ id: 1, fullName: 'dlsu-lscs/vault', projectId: world.project.id });
  await db.insert(t.pullRequests).values({
    id: 20,
    repoId: 1,
    number: 8,
    title: 'Add sign-in',
    url: 'https://x.test',
    state: 'open',
    draft: false,
    bot: false,
    authorLogin: 'Ana-GH',
    reviewerLogins: ['lead-gh', 'stranger'],
    readyAt: at('01-18', '10:00'),
    updatedAt: at('01-18'),
  });
  await find(at('01-20', '10:00'));
  expect(await keys()).toEqual([]);
  await db.insert(t.syncRuns).values({
    source: 'github',
    ok: true,
    startedAt: at('01-20', '09:00'),
    finishedAt: at('01-20', '09:00'),
  });
  await find(at('01-20', '09:59'));
  expect(await keys()).toEqual([]);
  await find(at('01-20', '10:00'));
  expect(await keys()).toEqual(['review']);
});

test('if Discord is down, pings are retried and then reported', async () => {
  await deliverable(world, { dueOn: '2027-01-21' });
  broken = true;
  for (const minute of ['00', '01', '05', '10', '15', '20', '25'])
    await run(at('01-18', `09:${minute}`));
  expect(await db.query.notifications.findMany()).toMatchObject([
    { status: 'failed', attempts: 5, error: 'Discord answered 503' },
  ]);

  await db.delete(t.notifications);
  await run(at('01-18', '10:00'));
  broken = false;
  await run(at('01-18', '10:05'));
  expect(sent).toHaveLength(1);
});

test('two copies of the app don’t send the same ping twice', async () => {
  await deliverable(world, { dueOn: '2027-01-21' });
  await find(at('01-18'));
  await Promise.all([1, 2, 3].map(() => sendPings(db, discord, '999', at('01-18'))));
  expect(sent).toHaveLength(1);
});

test('long messages are split without losing text', () => {
  const text = [...Array<string>(40).fill('x'.repeat(150)), 'y'.repeat(4500)].join('\n');
  const parts = split(text);
  expect(parts.every((p) => p.length <= 1900)).toBe(true);
  expect(parts.join('').replaceAll('\n', '')).toBe(text.replaceAll('\n', ''));
});
