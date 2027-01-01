import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import type { Config } from '../config.ts';
import type { Database, Db } from '../db/client.ts';
import * as t from '../db/schema.ts';
import { currentYear } from '../features/people/actor.ts';
import { coreMember, grantRoles, hasAccess } from './core.ts';
import { withTimeout, type Fetch } from './http.ts';

/** How long Core's answer about one person is trusted before asking again. */
export const RECHECK_MS = 5 * 60_000;
/** After Core fails, requests stop waiting on it for this long, and use the last answer. */
export const PAUSE_MS = 60_000;
/** Someone is waiting for the page, so this is shorter than the hourly sync's. */
const TIMEOUT_MS = 2000;

const absent = z.object({ state: z.literal('absent') });

/** Brings one person's access and roles up to date with LSCS Core, if its last answer is old. */
export type CoreCheck = (email: string, now: Date) => Promise<void>;
export const noCoreCheck: CoreCheck = async () => {};

/**
 * Core is asked at sign-in and every few minutes after, as it asks of every tool, so a change
 * there shows within minutes. The hourly sync still runs, because people have to be listed
 * before they first sign in, to be given work.
 */
export function createCoreCheck(
  db: Database,
  config: Config,
  { fetchFn = fetch, onError = () => {} }: { fetchFn?: Fetch; onError?: (e: unknown) => void } = {},
): CoreCheck {
  if (!config.INTEGRATIONS.includes('core')) return noCoreCheck;
  let pausedUntil = 0;
  return async (rawEmail, now) => {
    const email = rawEmail.trim().toLowerCase();
    const person = await db.query.people.findFirst({ where: eq(t.people.email, email) });
    if (person && now.getTime() - person.syncedAt.getTime() < RECHECK_MS) return;
    if (now.getTime() < pausedUntil) return;
    try {
      const found = await askCore(config, email, fetchFn);
      await db.transaction((tx) => save(tx, email, found, now));
    } catch (error) {
      pausedUntil = now.getTime() + PAUSE_MS;
      onError(error);
    }
  };
}

interface Access {
  fullName: string;
  roles: t.GrantRole[];
}

/** Null when they aren't in LSCS, or have no dashboard role. */
async function askCore(config: Config, email: string, fetchFn: Fetch): Promise<Access | null> {
  // The email goes in the body, so it stays out of access logs.
  const response = await withTimeout(fetchFn, TIMEOUT_MS)(new URL('/member', config.CORE_API_URL), {
    method: 'POST',
    headers: {
      authorization: `Bearer ${config.CORE_API_KEY}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ email }),
  });
  const body: unknown = await response.json().catch(() => undefined);
  if (response.status === 404 && absent.safeParse(body).success) return null;
  if (!response.ok) throw new Error(`LSCS Core answered ${response.status}`);
  const parsed = coreMember.safeParse(body);
  // The parser's own message could quote member data, and this one gets logged.
  if (!parsed.success || parsed.data.email !== email) {
    throw new Error('LSCS Core’s answer wasn’t what we expected');
  }
  if (!hasAccess(parsed.data)) return null;
  return { fullName: parsed.data.full_name, roles: grantRoles(parsed.data) };
}

/**
 * Saves the person first, which locks their row, so this and the hourly sync take turns.
 * Positions are left to the sync: it takes a year without any as one nobody has confirmed yet.
 */
async function save(tx: Db, email: string, found: Access | null, now: Date) {
  const values = found
    ? { fullName: found.fullName, active: true, syncedAt: now }
    : { syncedAt: now };
  const [person] = found
    ? await tx
        .insert(t.people)
        .values({ email, fullName: found.fullName, syncedAt: now })
        .onConflictDoUpdate({ target: t.people.email, set: values })
        .returning({ id: t.people.id })
    : await tx
        .update(t.people)
        .set(values)
        .where(eq(t.people.email, email))
        .returning({ id: t.people.id });
  if (!person) return;
  const year = await currentYear(tx, now);
  if (
    year &&
    !found?.roles.includes('division_head') &&
    (await isLastDivisionHead(tx, person.id, year.id))
  ) {
    // Like the sync, never leave the dashboard with nobody to manage it. They're asked about
    // again in a few minutes, and lose the role once the new division head is here.
    return;
  }
  if (!found) await tx.update(t.people).set({ active: false }).where(eq(t.people.id, person.id));
  if (!year) return;
  await tx
    .delete(t.roleGrants)
    .where(and(eq(t.roleGrants.personId, person.id), eq(t.roleGrants.officerYearId, year.id)));
  if (found && found.roles.length > 0) {
    await tx
      .insert(t.roleGrants)
      .values(found.roles.map((role) => ({ personId: person.id, officerYearId: year.id, role })));
  }
}

async function isLastDivisionHead(tx: Db, personId: string, yearId: string) {
  const heads = await tx
    .select({ personId: t.roleGrants.personId })
    .from(t.roleGrants)
    .innerJoin(t.people, eq(t.people.id, t.roleGrants.personId))
    .where(
      and(
        eq(t.roleGrants.officerYearId, yearId),
        eq(t.roleGrants.role, 'division_head'),
        eq(t.people.active, true),
      ),
    );
  return heads.length === 1 && heads[0]?.personId === personId;
}
