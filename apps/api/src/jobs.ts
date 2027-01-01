import { lt } from 'drizzle-orm';
import type pg from 'pg';
import type { Config } from './config.ts';
import type { Database } from './db/client.ts';
import * as t from './db/schema.ts';
import { applyGithub } from './features/deliverables/github.ts';
import { deleteOldFollowUps, openFollowUps } from './features/follow-ups/service.ts';
import { currentYear } from './features/people/actor.ts';
import { findPings } from './features/pings/find.ts';
import { sendPings } from './features/pings/send.ts';
import { syncCore } from './integrations/core.ts';
import { lastSuccess, processDeliveries, type Github } from './integrations/github.ts';
import type { Discord } from './integrations/discord.ts';
import { manilaDate, manilaHour } from './time.ts';

export interface Services {
  config: Config;
  db: Database;
  pool: pg.Pool;
  github: Github;
  discord: Discord;
}

const LOCK = 41_2027;
const DAY = 86_400_000;

/** Records how a sync went, so the admin page and the "last synced" label can show it. */
export async function recordSync(
  db: Database,
  source: 'core' | 'github',
  /** Can return a note, such as what couldn't be read. */
  work: () => Promise<unknown>,
) {
  const startedAt = new Date();
  try {
    const note = await work();
    const message = typeof note === 'string' ? note : '';
    await db
      .insert(t.syncRuns)
      .values({ source, startedAt, finishedAt: new Date(), ok: true, message });
  } catch (error) {
    const message = error instanceof Error ? error.message.slice(0, 300) : 'Unknown error';
    await db
      .insert(t.syncRuns)
      .values({ source, startedAt, finishedAt: new Date(), ok: false, message });
    throw error;
  }
}

const SINCE_START = new Date('2026-09-01T00:00:00+08:00');

export async function syncGithub(db: Database, catchUp: (since: Date) => Promise<string>) {
  // Overlaps the last run by an hour, in case something changed while it was running.
  const last = await lastSuccess(db, 'github');
  const since = last ? new Date(last.startedAt.getTime() - 3_600_000) : SINCE_START;
  await recordSync(db, 'github', () => catchUp(since));
}

/** What runs every hour, apart from the GitHub check. */
export async function hourly(db: Database, config: Config, now: Date) {
  const year = await currentYear(db, now);
  if (!year) return;
  await attempt('follow-ups', () => openFollowUps(db, year.id, now));
  // Pings found while Discord is off would all be sent the day it's turned on.
  if (config.INTEGRATIONS.includes('discord')) {
    await attempt('find pings', () => findPings(db, year.id, now, config.BETTER_AUTH_URL));
  }
}

/** One failing job must not stop the others. */
async function attempt(name: string, work: () => Promise<unknown>) {
  try {
    await work();
  } catch (error) {
    console.error(
      JSON.stringify({
        level: 'error',
        job: name,
        error: error instanceof Error ? error.name : 'unknown',
      }),
    );
  }
}

/** Each job looks at the current state, so a missed run is made up for by the next one. */
export function startJobs(services: Services) {
  const { db, pool, config, discord, github } = services;
  const on = (name: Config['INTEGRATIONS'][number]) => config.INTEGRATIONS.includes(name);
  let hourDone = '';
  let dayDone = '';
  let running: Promise<void> | undefined;

  const run = async () => {
    const client = await pool.connect();
    try {
      // Only one copy of the app does this at a time.
      const { rows } = await client.query('select pg_try_advisory_lock($1) as mine', [LOCK]);
      if (!rows[0]?.mine) return;
      try {
        const now = new Date();
        const today = manilaDate(now);
        const hour = `${today}T${manilaHour(now)}`;
        if (on('github')) {
          await attempt('github events', () => processDeliveries(db, now));
          await attempt('github closings', () => github.readClosings(db, now));
          await attempt('github stories', () => applyGithub(db, now));
        }
        if (dayDone !== today && manilaHour(now) >= 4) {
          dayDone = today;
          await attempt('cleanup', async () => {
            await deleteOldFollowUps(db, now);
            await db
              .delete(t.webhookDeliveries)
              .where(lt(t.webhookDeliveries.receivedAt, new Date(now.getTime() - 30 * DAY)));
            await db
              .delete(t.syncRuns)
              .where(lt(t.syncRuns.startedAt, new Date(now.getTime() - 90 * DAY)));
          });
        }
        if (hourDone !== hour) {
          hourDone = hour;
          // Core decides who has access, so someone removed there loses it within the hour.
          if (on('core'))
            await attempt('core sync', () =>
              recordSync(db, 'core', () => syncCore(db, config, now)),
            );
          if (on('github')) {
            await attempt('github sync', () =>
              syncGithub(db, (since) => github.catchUp(db, since)),
            );
            await attempt('github stories', () => applyGithub(db, now));
          }
          await hourly(db, config, now);
        }
        if (on('discord'))
          await attempt('send pings', () =>
            sendPings(db, discord, config.DISCORD_HEADS_CHANNEL_ID, now),
          );
      } finally {
        await client.query('select pg_advisory_unlock($1)', [LOCK]);
      }
    } finally {
      client.release();
    }
  };
  const tick = () => {
    running ??= attempt('jobs', run).finally(() => {
      running = undefined;
    });
  };
  const timer = setInterval(tick, 60_000);
  tick();
  return async () => {
    clearInterval(timer);
    await running;
  };
}
