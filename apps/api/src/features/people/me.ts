import type { DeliverableSummary, Me } from '@lscs/shared';
import { and, count, eq, ne, or, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import * as t from '../../db/schema.ts';
import { conflict } from '../../http/errors.ts';
import { manilaDate } from '../../time.ts';
import { findDeliverables, toSummary } from '../deliverables/queries.ts';
import { extensionsLeft } from '../deliverables/service.ts';
import { examModeBetween } from '../follow-ups/service.ts';
import { RULES } from '../settings.ts';
import type { Actor } from './actor.ts';

export async function me(db: Db, actor: Actor, now: Date, discordOn: boolean): Promise<Me> {
  const today = manilaDate(now);
  const year = actor.yearId
    ? await db.query.officerYears.findFirst({ where: eq(t.officerYears.id, actor.yearId) })
    : undefined;
  const [mine, kept, left, exam, account] = await Promise.all([
    findDeliverables(
      db,
      actor.yearId,
      and(
        eq(t.deliverables.ownerId, actor.id),
        ne(t.deliverables.progress, 'done'),
        ne(t.deliverables.acceptance, 'declined'),
      ),
    ),
    db
      .select({ n: count() })
      .from(t.deliverables)
      .where(
        and(
          eq(t.deliverables.ownerId, actor.id),
          eq(t.deliverables.progress, 'done'),
          sql`(coalesce(${t.deliverables.readyAt}, ${t.deliverables.doneAt}) at time zone 'Asia/Manila')::date between ${year?.startsOn ?? today}::date and ${t.deliverables.dueOn}`,
        ),
      ),
    extensionsLeft(db, actor.id, now),
    examModeBetween(db, today, today),
    db.query.linkedAccounts.findFirst({ where: eq(t.linkedAccounts.personId, actor.id) }),
  ]);
  return {
    id: actor.id,
    name: actor.name,
    officerYear: actor.yearName,
    roles: {
      lead: actor.leadsProjects.size > 0,
      head: actor.isHead,
      divisionHead: actor.isDivisionHead,
      admin: actor.isAdmin,
    },
    examMode: exam ? { startsOn: exam.startsOn, endsOn: exam.endsOn } : null,
    commitments: mine.map((d) => toSummary(d, actor, today)),
    keptThisYear: kept[0]?.n ?? 0,
    extensionsLeft: left,
    extensionsPerTerm: RULES.extensionsPerTerm,
    discord: {
      enabled: discordOn,
      linked: Boolean(account?.discordUserId),
      dms: account?.discordDms ?? false,
    },
    githubLogin: account?.githubLogin ?? null,
  };
}

export async function setDms(db: Db, actor: Actor, enabled: boolean) {
  const saved = await db
    .update(t.linkedAccounts)
    .set({ discordDms: enabled })
    .where(
      and(
        eq(t.linkedAccounts.personId, actor.id),
        sql`${t.linkedAccounts.discordUserId} is not null`,
      ),
    )
    .returning({ id: t.linkedAccounts.personId });
  if (saved.length === 0) throw conflict('Ask an admin to link your Discord account first.');
}

const ORDER = ['not_ready', 'late', 'blocked', 'at_risk', 'ready', 'due_soon'];

/** What needs a decision, limited to what this person leads or is the head of. */
export async function attention(db: Db, actor: Actor, now: Date): Promise<DeliverableSummary[]> {
  const today = manilaDate(now);
  const projects = [...actor.leadsProjects, ...actor.headsProjects];
  const mine = actor.isDivisionHead
    ? undefined
    : or(
        eq(t.deliverables.headId, actor.id),
        ...projects.map((id) => eq(t.deliverables.projectId, id)),
      );
  const rows = await findDeliverables(
    db,
    actor.yearId,
    and(ne(t.deliverables.progress, 'done'), eq(t.projects.stage, 'active'), mine),
  );
  return rows
    .map((row) => toSummary(row, actor, today))
    .filter((d) => ORDER.includes(d.status))
    .sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status));
}
