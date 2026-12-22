import { and, asc, eq, inArray, lte } from 'drizzle-orm';
import type { Database } from '../../db/client.ts';
import * as t from '../../db/schema.ts';
import type { Discord } from '../../integrations/discord.ts';
import { manilaDate, manilaHour } from '../../time.ts';
import { examModeBetween } from '../follow-ups/service.ts';
import { RULES } from '../settings.ts';

const MAX_ATTEMPTS = 5;
const RETRY_MS = 5 * 60_000;
/** Discord rejects messages over 2,000 characters. This leaves room for the mention. */
const MAX_LENGTH = 1900;

/** Sends what's waiting. Pings for the same person and place become one message. */
export async function sendPings(db: Database, discord: Discord, headsChannelId: string, now: Date) {
  const hour = manilaHour(now);
  const today = manilaDate(now);
  if (hour < RULES.pingFromHour || hour >= RULES.pingUntilHour) return;
  if (await examModeBetween(db, today, today)) return;

  // Claimed first and sent after the transaction, so nothing is locked while Discord answers.
  const claimed = await db.transaction(async (tx) => {
    const waiting = await tx
      .select()
      .from(t.notifications)
      .where(and(eq(t.notifications.status, 'pending'), lte(t.notifications.nextAttemptAt, now)))
      .orderBy(asc(t.notifications.createdAt))
      .limit(50)
      .for('update', { skipLocked: true });
    for (const n of waiting) {
      await tx
        .update(t.notifications)
        .set({ attempts: n.attempts + 1, nextAttemptAt: new Date(now.getTime() + RETRY_MS) })
        .where(eq(t.notifications.id, n.id));
    }
    return waiting;
  });
  if (claimed.length === 0) return;

  const [accounts, people, teams] = await Promise.all([
    db.query.linkedAccounts.findMany(),
    db.query.people.findMany(),
    db.query.teams.findMany(),
  ]);

  const groups = new Map<string, typeof claimed>();
  for (const n of claimed) {
    const key = `${n.recipientId}:${n.private}:${n.teamId}`;
    groups.set(key, [...(groups.get(key) ?? []), n]);
  }
  for (const group of groups.values()) {
    const [first] = group;
    if (!first) continue;
    const account = accounts.find((a) => a.personId === first.recipientId);
    const discordId = account?.discordUserId ?? undefined;
    const team = teams.find((x) => x.id === first.teamId);
    const deliver = async (text: string) => {
      if (!first.recipientId) return discord.toChannel(headsChannelId, text);
      if (discordId && account?.discordDms) return discord.toPerson(discordId, text);
      // Someone can turn DMs off after a private ping is recorded. It must not reach a channel.
      if (first.private) throw new Error('This person has turned off DMs');
      if (!team?.discordChannelId) throw new Error('This team has no Discord channel');
      const name = people.find((p) => p.id === first.recipientId)?.fullName ?? 'Someone';
      const mention = discordId ? `<@${discordId}>` : `**${name}**`;
      return discord.toChannel(team.discordChannelId, `${mention}\n${text}`, discordId);
    };

    for (const batch of batches(group)) {
      const ids = batch.items.map((n) => n.id);
      try {
        for (const part of batch.parts) await deliver(part);
        await db
          .update(t.notifications)
          .set({ status: 'sent', sentAt: now, error: null })
          .where(inArray(t.notifications.id, ids));
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Unknown error';
        for (const n of batch.items) {
          await db
            .update(t.notifications)
            .set({ error: message, ...(n.attempts + 1 >= MAX_ATTEMPTS && { status: 'failed' }) })
            .where(eq(t.notifications.id, n.id));
        }
      }
    }
  }
}

/** Joins short pings together, and splits one that is too long by itself. */
function batches<T extends { text: string }>(items: T[]): { items: T[]; parts: string[] }[] {
  const result: { items: T[]; parts: string[] }[] = [];
  for (const item of items) {
    const last = result.at(-1);
    const joined = last?.parts.length === 1 ? `${last.parts[0]}\n\n${item.text}` : undefined;
    if (last && joined && joined.length <= MAX_LENGTH) {
      last.items.push(item);
      last.parts = [joined];
    } else {
      result.push({ items: [item], parts: split(item.text) });
    }
  }
  return result;
}

export function split(text: string): string[] {
  const parts: string[] = [];
  let current = '';
  for (const line of text.split('\n')) {
    for (const piece of line.match(new RegExp(`.{1,${MAX_LENGTH}}`, 'gs')) ?? ['']) {
      const next = parts.length === 0 && current === '' ? piece : `${current}\n${piece}`;
      if (next.length > MAX_LENGTH) {
        parts.push(current);
        current = piece;
      } else {
        current = next;
      }
    }
  }
  return current.trim() ? [...parts, current] : parts;
}
