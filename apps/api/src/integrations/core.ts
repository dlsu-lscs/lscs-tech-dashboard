import { and, count, eq, notInArray } from 'drizzle-orm';
import { z } from 'zod';
import type { Config } from '../config.ts';
import type { Database } from '../db/client.ts';
import * as t from '../db/schema.ts';
import { currentYear } from '../features/people/actor.ts';
import { withTimeout, type Fetch } from './http.ts';

// LSCS Core is where access is decided: everyone it gives a dashboard role gets in, with
// those roles. Its answer also has every officer's positions, so only what's needed is kept.
export const coreMember = z.object({
  full_name: z.string().trim().min(1),
  email: z.string().trim().toLowerCase(),
  position_id: z.string().nullish(),
  committee_id: z.string().nullish(),
  committee_name: z.string().nullish(),
  division_name: z.string().nullish(),
  roles: z.array(z.string()).default([]),
});
const members = z.array(coreMember);
type CoreMember = z.infer<typeof coreMember>;

/** Only people Core gives a dashboard role get in. */
export const hasAccess = (m: CoreMember) => m.email.endsWith('@dlsu.edu.ph') && m.roles.length > 0;
/** The roles that give extra rights. Others, such as "member", only let someone in. */
export const grantRoles = (m: CoreMember): t.GrantRole[] =>
  t.GRANT_ROLES.filter((role) => m.roles.includes(role));

/** A sudden drop this large is more likely a mistake in Core than people leaving. */
const MAX_DROP = 0.2;

export class NeedsConfirmation extends Error {}

/** Copies who has a dashboard role in Core, and which. `confirmed` accepts a large change. */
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
  const parsed = members.safeParse(await get('/members'));
  // The parser's own message could quote member data, and this one gets logged.
  if (!parsed.success) throw new Error('LSCS Core’s answer wasn’t what we expected');
  // Officers without a dashboard role, such as those in other divisions, are left out.
  const found = parsed.data.filter(hasAccess);
  if (found.length === 0) {
    throw new Error('LSCS Core gives nobody a dashboard role, so nothing was changed');
  }
  if (!found.some((m) => m.roles.includes('division_head'))) {
    // Otherwise nobody could manage the dashboard until Core is fixed.
    throw new Error('LSCS Core gives nobody the division_head role, so nothing was changed');
  }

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
    const grants: (typeof t.roleGrants.$inferInsert)[] = [];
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
      // Core puts the President and EVPs in a committee called CORE. An EVP's division says more.
      const committeeCode = m.committee_id ?? '';
      const position = {
        positionCode: m.position_id ?? 'MEM',
        committeeCode,
        committeeName:
          (committeeCode === 'CORE' ? m.division_name : m.committee_name) ?? m.committee_name ?? '',
      };
      await tx
        .insert(t.positions)
        .values({ personId: person.id, officerYearId: year.id, ...position })
        .onConflictDoUpdate({
          target: [t.positions.personId, t.positions.officerYearId],
          set: position,
        });
      grants.push(
        ...grantRoles(m).map((role) => ({ personId: person.id, officerYearId: year.id, role })),
      );
    }
    // Core's roles replace this year's, including any given here before Core was connected.
    await tx.delete(t.roleGrants).where(eq(t.roleGrants.officerYearId, year.id));
    if (grants.length > 0) await tx.insert(t.roleGrants).values(grants);
  });
}
