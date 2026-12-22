import { and, count, eq, notInArray } from 'drizzle-orm';
import { z } from 'zod';
import type { Config } from '../config.ts';
import type { Database } from '../db/client.ts';
import * as t from '../db/schema.ts';
import { currentYear } from '../features/people/actor.ts';
import { withTimeout, type Fetch } from './http.ts';

// Core's member `id` is a student ID, and it also returns contact details.
// These schemas drop everything except what the dashboard is allowed to keep.
const members = z.array(
  z.object({
    full_name: z.string().trim().min(1),
    email: z.string().trim().toLowerCase(),
    position_id: z.string().nullish(),
    committee_id: z.string().nullish(),
  }),
);
const committees = z.object({
  committees: z.array(z.object({ committee_id: z.string(), committee_name: z.string() })),
});

/** A sudden drop this large is more likely a mistake in Core than people leaving. */
const MAX_DROP = 0.2;

export class NeedsConfirmation extends Error {}

/** Copies the division's members. `confirmed` is an admin accepting a large change. */
export async function syncCore(
  db: Database,
  config: Config,
  now: Date,
  { confirmed = false, fetchFn = fetch }: { confirmed?: boolean; fetchFn?: Fetch } = {},
) {
  const get = async (path: string) => {
    const response = await withTimeout(fetchFn)(new URL(path, config.CORE_API_URL), {
      headers: { authorization: `Bearer ${config.CORE_API_KEY}` },
    });
    if (!response.ok) throw new Error(`LSCS Core answered ${response.status}`);
    return response.json();
  };
  const query = new URLSearchParams({ committee: config.CORE_COMMITTEES.join(',') });
  const [memberList, committeeList] = await Promise.all([
    get(`/members?${query}`).then((body) => members.parse(body)),
    get('/committees').then((body) => committees.parse(body)),
  ]);
  const names = new Map(committeeList.committees.map((c) => [c.committee_id, c.committee_name]));
  // Core may ignore the filter, so it's applied here too.
  const found = memberList.filter(
    (m) =>
      m.email.endsWith('@dlsu.edu.ph') && config.CORE_COMMITTEES.includes(m.committee_id ?? ''),
  );
  if (found.length === 0) throw new Error('LSCS Core returned no members, so nothing was changed');

  await db.transaction(async (tx) => {
    const year = await currentYear(tx, now);
    if (!year) throw new Error('Set up the officer year first');
    const emails = found.map((m) => m.email);
    const [before] = await tx
      .select({ n: count() })
      .from(t.people)
      .where(eq(t.people.active, true));
    const [leaving] = await tx
      .select({ n: count() })
      .from(t.people)
      .where(and(eq(t.people.active, true), notInArray(t.people.email, emails)));
    const [placed] = await tx
      .select({ n: count() })
      .from(t.positions)
      .where(eq(t.positions.officerYearId, year.id));
    const total = before?.n ?? 0;
    const isNewYear = total > 0 && placed?.n === 0;
    if (!confirmed && (isNewYear || (leaving?.n ?? 0) > total * MAX_DROP)) {
      throw new NeedsConfirmation(
        isNewYear
          ? `First sync of ${year.name}. An admin has to confirm it.`
          : `${leaving?.n} of ${total} people would be removed. An admin has to confirm it.`,
      );
    }

    await tx.update(t.people).set({ active: false }).where(notInArray(t.people.email, emails));
    for (const m of found) {
      const [person] = await tx
        .insert(t.people)
        .values({ email: m.email, fullName: m.full_name, syncedAt: now })
        .onConflictDoUpdate({
          target: t.people.email,
          set: { fullName: m.full_name, active: true, syncedAt: now },
        })
        .returning({ id: t.people.id });
      if (!person) continue;
      const committeeCode = m.committee_id ?? '';
      const position = {
        positionCode: m.position_id ?? '',
        committeeCode,
        committeeName: names.get(committeeCode) ?? committeeCode,
      };
      await tx
        .insert(t.positions)
        .values({ personId: person.id, officerYearId: year.id, ...position })
        .onConflictDoUpdate({
          target: [t.positions.personId, t.positions.officerYearId],
          set: position,
        });
    }
  });
}
