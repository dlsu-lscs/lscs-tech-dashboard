import { and, eq, gte, lte, or } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import { officerYears, people, projectAssignments, roleGrants, terms } from '../../db/schema.ts';
import { manilaDate } from '../../time.ts';

/** The signed-in person and what they may do. Built from the database on every request. */
export interface Actor {
  id: string;
  name: string;
  yearId: string | null;
  yearName: string;
  isHead: boolean;
  isDivisionHead: boolean;
  isAdmin: boolean;
  /** Projects they're the Project Manager or Tech Lead of. */
  leadsProjects: Set<string>;
  /** Projects they're the VP or Deputy VP for. */
  headsProjects: Set<string>;
}

export async function currentYear(db: Db, now: Date) {
  const today = manilaDate(now);
  return db.query.officerYears.findFirst({
    where: and(lte(officerYears.startsOn, today), gte(officerYears.endsOn, today)),
    orderBy: (t, { desc }) => desc(t.startsOn),
  });
}

/** Undefined between terms. */
export async function currentTerm(db: Db, now: Date) {
  const today = manilaDate(now);
  return db.query.terms.findFirst({
    where: and(lte(terms.startsOn, today), gte(terms.endsOn, today)),
    orderBy: (t, { desc }) => desc(t.startsOn),
  });
}

/** Undefined when the email isn't an active member's. */
export async function loadActor(db: Db, email: string, now: Date): Promise<Actor | undefined> {
  const person = await db.query.people.findFirst({
    where: and(eq(people.email, email.toLowerCase()), eq(people.active, true)),
  });
  if (!person) return undefined;

  const year = await currentYear(db, now);
  const inYear = year?.id ?? '00000000-0000-0000-0000-000000000000';
  const [grants, assignments] = await Promise.all([
    db.query.roleGrants.findMany({
      where: and(eq(roleGrants.personId, person.id), eq(roleGrants.officerYearId, inYear)),
    }),
    db.query.projectAssignments.findMany({
      where: and(
        or(
          eq(projectAssignments.leadId, person.id),
          eq(projectAssignments.techLeadId, person.id),
          eq(projectAssignments.headId, person.id),
        ),
        eq(projectAssignments.officerYearId, inYear),
      ),
    }),
  ]);
  return {
    id: person.id,
    name: person.fullName,
    yearId: year?.id ?? null,
    yearName: year?.name ?? '',
    isHead: grants.some((g) => g.role === 'head'),
    isDivisionHead: grants.some((g) => g.role === 'division_head'),
    isAdmin: grants.some((g) => g.role === 'admin'),
    leadsProjects: new Set(
      assignments
        .filter((a) => a.leadId === person.id || a.techLeadId === person.id)
        .map((a) => a.projectId),
    ),
    // Being named isn't enough. Someone who stops being a head loses this too.
    headsProjects: new Set(
      grants.some((g) => g.role !== 'admin')
        ? assignments.filter((a) => a.headId === person.id).map((a) => a.projectId)
        : [],
    ),
  };
}
