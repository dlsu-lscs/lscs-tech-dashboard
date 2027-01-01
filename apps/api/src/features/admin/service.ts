import type { AdminPerson, Integration } from '@lscs/shared';
import { and, asc, count, desc, eq, gte, inArray } from 'drizzle-orm';
import type { Config } from '../../config.ts';
import type { Database, Db } from '../../db/client.ts';
import * as t from '../../db/schema.ts';
import { AppError, conflict, forbidden, notFound } from '../../http/errors.ts';
import { lastSuccess } from '../../integrations/github.ts';
import { manilaDate } from '../../time.ts';
import type { Actor } from '../people/actor.ts';

const requireManager = (actor: Actor) => {
  if (!actor.isAdmin && !actor.isDivisionHead) throw forbidden();
};
function requireYear(actor: Actor): string {
  if (!actor.yearId) throw conflict('Set up the officer year first.');
  return actor.yearId;
}

export async function listPeople(db: Db, actor: Actor): Promise<AdminPerson[]> {
  requireManager(actor);
  const yearId = requireYear(actor);
  const [rows, grants] = await Promise.all([
    db
      .select({ person: t.people, position: t.positions, account: t.linkedAccounts })
      .from(t.people)
      .leftJoin(
        t.positions,
        and(eq(t.positions.personId, t.people.id), eq(t.positions.officerYearId, yearId)),
      )
      .leftJoin(t.linkedAccounts, eq(t.linkedAccounts.personId, t.people.id))
      .orderBy(desc(t.people.active), asc(t.people.fullName)),
    db.query.roleGrants.findMany({ where: eq(t.roleGrants.officerYearId, yearId) }),
  ]);
  return rows.map(({ person, position, account }) => ({
    id: person.id,
    name: person.fullName,
    active: person.active,
    position: position?.positionCode ?? null,
    committee: position?.committeeName ?? null,
    githubLogin: account?.githubLogin ?? null,
    discordUserId: account?.discordUserId ?? null,
    head: grants.some((g) => g.personId === person.id && g.role === 'head'),
    divisionHead: grants.some((g) => g.personId === person.id && g.role === 'division_head'),
    admin: grants.some((g) => g.personId === person.id && g.role === 'admin'),
  }));
}

/** Heads and anyone with a dashboard role. Only the division head changes their access. */
async function isProtected(db: Db, personId: string, yearId: string) {
  const grant = await db.query.roleGrants.findFirst({
    where: and(eq(t.roleGrants.personId, personId), eq(t.roleGrants.officerYearId, yearId)),
  });
  return grant !== undefined;
}
const FROM_CORE =
  'Access and roles come from LSCS Core while it’s connected, so change them there.';
const requireCoreOff = (config: Config) => {
  if (config.INTEGRATIONS.includes('core')) throw conflict(FROM_CORE);
};
const PROTECTED = 'Only the division head can change the access of a head, admin or division head.';

interface NewMember {
  name: string;
  email: string;
  githubLogin: string;
}

/**
 * Adds people, or gives people back their access, while LSCS Core isn't connected.
 * Once it is, Core's member list replaces this one.
 */
export async function addMembers(
  db: Database,
  actor: Actor,
  config: Config,
  input: { head: boolean; members: NewMember[] },
) {
  requireManager(actor);
  const yearId = requireYear(actor);
  requireCoreOff(config);
  // Otherwise an admin could make themselves, or anyone, a head.
  if (input.head && !actor.isDivisionHead) throw forbidden();
  const position = {
    positionCode: input.head ? 'VP' : 'MEM',
    committeeCode: 'TECH',
    committeeName: 'Technology Division',
  };
  let added = 0;
  await db.transaction(async (tx) => {
    for (const m of input.members) {
      const before = await tx.query.people.findFirst({ where: eq(t.people.email, m.email) });
      if (before && !actor.isDivisionHead && (await isProtected(tx, before.id, yearId))) {
        throw new AppError(403, `${m.email}: ${PROTECTED}`);
      }
      const [person] = await tx
        .insert(t.people)
        .values({ email: m.email, fullName: m.name })
        .onConflictDoUpdate({ target: t.people.email, set: { fullName: m.name, active: true } })
        .returning({ id: t.people.id });
      if (!person) continue;
      if (!before) added += 1;
      // An admin re-adding someone gives their access back without changing their position.
      if (!before || actor.isDivisionHead) {
        await tx
          .insert(t.positions)
          .values({ personId: person.id, officerYearId: yearId, ...position })
          .onConflictDoUpdate({
            target: [t.positions.personId, t.positions.officerYearId],
            set: position,
          });
        const head = { personId: person.id, officerYearId: yearId, role: 'head' as const };
        if (input.head) await tx.insert(t.roleGrants).values(head).onConflictDoNothing();
        else
          await tx
            .delete(t.roleGrants)
            .where(
              and(
                eq(t.roleGrants.personId, person.id),
                eq(t.roleGrants.officerYearId, yearId),
                eq(t.roleGrants.role, 'head'),
              ),
            );
      }
      if (m.githubLogin) {
        const githubLogin = m.githubLogin.toLowerCase();
        await tx
          .insert(t.linkedAccounts)
          .values({ personId: person.id, githubLogin })
          .onConflictDoUpdate({ target: t.linkedAccounts.personId, set: { githubLogin } })
          .catch(rethrowDuplicate(`${m.githubLogin} is already linked to someone else.`));
      }
    }
  });
  return { added, updated: input.members.length - added };
}

/** Takes effect on their next click, because every request checks that they're active. */
export async function setAccess(
  db: Db,
  actor: Actor,
  config: Config,
  personId: string,
  active: boolean,
) {
  requireManager(actor);
  requireCoreOff(config);
  const yearId = requireYear(actor);
  if (personId === actor.id) throw conflict('You can’t change your own access.');
  if (!(await db.query.people.findFirst({ where: eq(t.people.id, personId) }))) throw notFound();
  if (!actor.isDivisionHead && (await isProtected(db, personId, yearId))) {
    throw new AppError(403, PROTECTED);
  }
  await db.update(t.people).set({ active }).where(eq(t.people.id, personId));
}

export async function setAccounts(
  db: Database,
  actor: Actor,
  personId: string,
  input: { githubLogin: string; discordUserId: string },
) {
  requireManager(actor);
  if (!(await db.query.people.findFirst({ where: eq(t.people.id, personId) }))) throw notFound();
  const discordUserId = input.discordUserId || null;
  await db.transaction(async (tx) => {
    const before = await tx.query.linkedAccounts.findFirst({
      where: eq(t.linkedAccounts.personId, personId),
    });
    // A different account hasn't agreed to DMs.
    const discordDms = before?.discordUserId === discordUserId && (before?.discordDms ?? false);
    const values = {
      githubLogin: input.githubLogin.toLowerCase() || null,
      discordUserId,
      discordDms,
    };
    await tx
      .insert(t.linkedAccounts)
      .values({ personId, ...values })
      .onConflictDoUpdate({ target: t.linkedAccounts.personId, set: values })
      .catch(rethrowDuplicate('Someone else is already linked to that account.'));
  });
}

const rethrowDuplicate = (message: string) => (error: unknown) => {
  const code = (error as { cause?: { code?: string } }).cause?.code;
  throw code === '23505' ? conflict(message) : error;
};

/** Only the division head gives out roles, so an admin can't promote themselves. */
export async function setRoles(
  db: Database,
  actor: Actor,
  config: Config,
  personId: string,
  input: { divisionHead: boolean; admin: boolean },
) {
  if (!actor.isDivisionHead) throw forbidden();
  requireCoreOff(config);
  if (personId === actor.id && !input.divisionHead) {
    throw conflict('Someone else has to remove your division head role.');
  }
  const officerYearId = requireYear(actor);
  if (!(await db.query.people.findFirst({ where: eq(t.people.id, personId) }))) throw notFound();
  await db.transaction(async (tx) => {
    await tx
      .delete(t.roleGrants)
      .where(
        and(
          eq(t.roleGrants.personId, personId),
          eq(t.roleGrants.officerYearId, officerYearId),
          inArray(t.roleGrants.role, ['division_head', 'admin']),
        ),
      );
    const values = [
      ...(input.divisionHead ? [{ personId, officerYearId, role: 'division_head' as const }] : []),
      ...(input.admin ? [{ personId, officerYearId, role: 'admin' as const }] : []),
    ];
    if (values.length > 0) await tx.insert(t.roleGrants).values(values);
  });
}

interface TeamInput {
  name: string;
  currentWork: string;
  discordChannelId: string;
  leadId: string;
  memberIds: string[];
}

export async function saveTeam(
  db: Database,
  actor: Actor,
  teamId: string | null,
  input: TeamInput,
) {
  requireManager(actor);
  const officerYearId = requireYear(actor);
  const values = {
    name: input.name,
    currentWork: input.currentWork || null,
    discordChannelId: input.discordChannelId || null,
  };
  return db.transaction(async (tx) => {
    const [saved] = teamId
      ? await tx
          .update(t.teams)
          .set(values)
          .where(and(eq(t.teams.id, teamId), eq(t.teams.officerYearId, officerYearId)))
          .returning({ id: t.teams.id })
          .catch(rethrowDuplicate('Another team has that name.'))
      : await tx
          .insert(t.teams)
          .values({ ...values, officerYearId })
          .returning({ id: t.teams.id })
          .catch(rethrowDuplicate('Another team has that name.'));
    if (!saved) throw notFound();
    await tx.delete(t.teamMembers).where(eq(t.teamMembers.teamId, saved.id));
    const members = new Set([input.leadId, ...input.memberIds]);
    await tx
      .insert(t.teamMembers)
      .values(
        [...members].map((personId) => ({
          teamId: saved.id,
          personId,
          isLead: personId === input.leadId,
        })),
      )
      .catch((error: unknown) => {
        const code = (error as { cause?: { code?: string } }).cause?.code;
        throw code === '23503' ? conflict('Someone on that list isn’t a member.') : error;
      });
    return saved;
  });
}

interface YearInput {
  name: string;
  startsOn: string;
  endsOn: string;
  terms: { name: string; startsOn: string; endsOn: string }[];
}

/** Roles end with the year, so the person setting it up keeps theirs for the new one. */
export async function createYear(db: Database, actor: Actor, input: YearInput) {
  if (!actor.isDivisionHead) throw forbidden();
  const inside = input.terms.every(
    (term) =>
      term.startsOn >= input.startsOn && term.endsOn <= input.endsOn && term.startsOn < term.endsOn,
  );
  if (input.startsOn >= input.endsOn || !inside) {
    throw conflict('Every term has to start before it ends, and fall inside the officer year.');
  }
  await db.transaction(async (tx) => {
    const { terms, ...values } = input;
    const [year] = await tx
      .insert(t.officerYears)
      .values(values)
      .onConflictDoNothing()
      .returning({ id: t.officerYears.id });
    if (!year) throw conflict('That officer year already exists.');
    await tx.insert(t.terms).values(terms.map((term) => ({ ...term, officerYearId: year.id })));
    await tx
      .insert(t.roleGrants)
      .values({ personId: actor.id, officerYearId: year.id, role: 'division_head' });
  });
}

export async function listExamModes(db: Db, now: Date) {
  return db
    .select({ id: t.examModes.id, startsOn: t.examModes.startsOn, endsOn: t.examModes.endsOn })
    .from(t.examModes)
    .where(gte(t.examModes.endsOn, manilaDate(now)))
    .orderBy(asc(t.examModes.startsOn));
}

export async function addExamMode(
  db: Db,
  actor: Actor,
  input: { startsOn: string; endsOn: string },
) {
  if (!actor.isDivisionHead) throw forbidden();
  await db.insert(t.examModes).values({ ...input, createdById: actor.id });
}

export async function removeExamMode(db: Db, actor: Actor, id: string) {
  if (!actor.isDivisionHead) throw forbidden();
  await db.delete(t.examModes).where(eq(t.examModes.id, id));
}

export async function integrations(db: Db, actor: Actor, config: Config): Promise<Integration[]> {
  requireManager(actor);
  const lastError = async (source: 'core' | 'github') => {
    const latest = await db.query.syncRuns.findFirst({
      where: eq(t.syncRuns.source, source),
      orderBy: desc(t.syncRuns.startedAt),
    });
    // One that worked can still have a note, such as what it couldn't read.
    return latest?.message || null;
  };
  const syncs = await Promise.all(
    (['core', 'github'] as const).map(async (name) => ({
      name,
      enabled: config.INTEGRATIONS.includes(name),
      lastSuccessAt: (await lastSuccess(db, name))?.finishedAt?.toISOString() ?? null,
      lastError: await lastError(name),
    })),
  );
  const [sent] = await db
    .select({ at: t.notifications.sentAt })
    .from(t.notifications)
    .where(eq(t.notifications.status, 'sent'))
    .orderBy(desc(t.notifications.sentAt))
    .limit(1);
  const [failed] = await db
    .select({ n: count() })
    .from(t.notifications)
    .where(eq(t.notifications.status, 'failed'));
  return [
    ...syncs,
    {
      name: 'discord',
      enabled: config.INTEGRATIONS.includes('discord'),
      lastSuccessAt: sent?.at?.toISOString() ?? null,
      lastError: failed?.n ? `${failed.n} pings couldn’t be sent` : null,
    },
  ];
}
export { requireManager };
