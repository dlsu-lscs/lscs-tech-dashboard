import type { FollowUp, followUpAction } from '@lscs/shared';
import { and, count, desc, eq, gte, inArray, lt, lte, ne, or, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { z } from 'zod';
import type { Database, Db, Transaction } from '../../db/client.ts';
import * as t from '../../db/schema.ts';
import { conflict, forbidden, notFound } from '../../http/errors.ts';
import { addDays, formatDate, manilaDate } from '../../time.ts';
import { findDeliverables, isPullFor, type DeliverableRow } from '../deliverables/queries.ts';
import { statusOf } from '../deliverables/status.ts';
import type { Actor } from '../people/actor.ts';
import { RULES } from '../settings.ts';

// These records are private. Everything that reads them goes through `visibleTo`.

const inManila = (column: unknown) => sql`(${column} at time zone 'Asia/Manila')::date`;

/** Opens the next step for every due date that passed in silence. Safe to run at any time. */
export async function openFollowUps(db: Database, yearId: string, now: Date): Promise<number> {
  const today = manilaDate(now);
  const late = (
    await findDeliverables(
      db,
      yearId,
      and(lt(t.deliverables.dueOn, today), ne(t.deliverables.progress, 'done')),
    )
  ).filter((row) => statusOf(row, today) === 'late');

  let opened = 0;
  for (const row of late) {
    if (row.ownerId && row.dueOn && (await wasSilent(db, row, row.ownerId, row.dueOn))) {
      if (await open(db, yearId, row, row.ownerId, row.dueOn, now)) opened += 1;
    }
  }
  return opened;
}

/** True when nothing was heard in the last days before the date, and nothing excuses that. */
async function wasSilent(db: Db, row: DeliverableRow, ownerId: string, dueOn: string) {
  const from = addDays(dueOn, -RULES.dueSoonDays);
  if (row.acceptedAt && manilaDate(row.acceptedAt) >= from) return false;

  const updates = await db
    .select({
      authorId: t.updates.authorId,
      progress: t.updates.progress,
      createdAt: t.updates.createdAt,
    })
    .from(t.updates)
    .where(and(eq(t.updates.deliverableId, row.id), lte(inManila(t.updates.createdAt), dueOn)))
    .orderBy(desc(t.updates.createdAt));
  if (updates.some((u) => u.authorId === ownerId && manilaDate(u.createdAt) >= from)) return false;
  // It was finished by then, and opened again later.
  if (updates[0]?.progress === 'ready' || updates[0]?.progress === 'done') return false;

  const [blocked] = await db
    .select({ id: t.blockers.id })
    .from(t.blockers)
    .where(
      and(
        eq(t.blockers.deliverableId, row.id),
        lte(inManila(t.blockers.openedAt), dueOn),
        sql`(${t.blockers.clearedAt} is null or ${inManila(t.blockers.clearedAt)} >= ${from})`,
      ),
    )
    .limit(1);
  if (blocked) return false;

  // Work on a pull request counts as an update. And one that waited too long for its first review
  // isn't the owner's miss.
  const pr = t.pullRequests;
  const [excused] = await db
    .select({ id: t.pullRequests.id })
    .from(t.pullRequests)
    .where(
      and(
        isPullFor(sql`${row.id}::uuid`),
        or(
          ...[pr.readyAt, pr.firstReviewAt, pr.lastReviewAt, pr.mergedAt].map(
            (at) => sql`${inManila(at)} between ${from}::date and ${dueOn}::date`,
          ),
          sql`least(coalesce(${t.pullRequests.firstReviewAt}, 'infinity'), (${dueOn}::date + 1)::timestamp at time zone 'Asia/Manila') - ${t.pullRequests.readyAt} > make_interval(hours => ${RULES.reviewHours})`,
        ),
      ),
    )
    .limit(1);
  return !excused;
}

async function open(
  db: Database,
  yearId: string,
  row: DeliverableRow,
  personId: string,
  dueOn: string,
  now: Date,
): Promise<boolean> {
  return db.transaction(async (tx) => {
    // Locks the person, so two misses found at once can't both become step 1.
    await tx
      .select({ id: t.people.id })
      .from(t.people)
      .where(eq(t.people.id, personId))
      .for('update');
    const term = await tx.query.terms.findFirst({
      where: and(lte(t.terms.startsOn, dueOn), gte(t.terms.endsOn, dueOn)),
    });
    if (!term) return false; // Nothing is counted between terms.
    const [earlier] = await tx
      .select({ n: count() })
      .from(t.followUps)
      .where(
        and(
          eq(t.followUps.personId, personId),
          eq(t.followUps.termId, term.id),
          eq(t.followUps.kind, 'missed'),
          ne(t.followUps.status, 'dismissed'),
        ),
      );
    const step = Math.min(3, (earlier?.n ?? 0) + 1);
    const divisionHeads = await tx
      .select({ id: t.roleGrants.personId })
      .from(t.roleGrants)
      .where(and(eq(t.roleGrants.officerYearId, yearId), eq(t.roleGrants.role, 'division_head')));
    const inOrder = [step === 1 ? row.leadId : null, step <= 2 ? row.headId : null]
      .concat(divisionHeads.map((d) => d.id))
      .concat(row.headId);
    const handlerId = inOrder.find((id) => id && id !== personId);
    if (!handlerId) return false;
    const created = await tx
      .insert(t.followUps)
      .values({
        deliverableId: row.id,
        dueOn,
        personId,
        termId: term.id,
        step,
        handlerId,
        openedAt: now,
      })
      .onConflictDoNothing()
      .returning({ id: t.followUps.id });
    return created.length > 0;
  });
}

/**
 * Needing emergency time again in the same term may mean someone has too much to do, so their lead
 * asks. It isn't a miss, doesn't count toward the steps, and says nothing about the emergency.
 */
export async function openWorkloadCheckIn(
  tx: Transaction,
  row: DeliverableRow,
  { personId, termId, dueOn }: { personId: string; termId: string; dueOn: string },
  now: Date,
) {
  const [used] = await tx
    .select({ n: count() })
    .from(t.dateChanges)
    .where(
      and(
        eq(t.dateChanges.personId, personId),
        eq(t.dateChanges.termId, termId),
        eq(t.dateChanges.kind, 'emergency'),
      ),
    );
  if ((used?.n ?? 0) < RULES.emergenciesBeforeCheckIn) return;
  // One conversation at a time is enough.
  const waiting = await tx.query.followUps.findFirst({
    where: and(
      eq(t.followUps.personId, personId),
      eq(t.followUps.kind, 'emergency'),
      eq(t.followUps.status, 'open'),
    ),
  });
  if (waiting) return;
  const handlerId = [row.leadId, row.headId, ...row.divisionHeads.map((d) => d.id)].find(
    (id) => id && id !== personId,
  );
  if (!handlerId) return;
  await tx
    .insert(t.followUps)
    .values({
      deliverableId: row.id,
      dueOn,
      personId,
      termId,
      kind: 'emergency',
      step: 1,
      handlerId,
      openedAt: now,
    })
    .onConflictDoNothing();
}

/** Exam mode only quiets pings. Work that's due during exams is still due. */
export async function examModeBetween(db: Db, from: string, to: string) {
  return db.query.examModes.findFirst({
    where: and(lte(t.examModes.startsOn, to), gte(t.examModes.endsOn, from)),
  });
}

const visibleTo = (actor: Actor) =>
  actor.isDivisionHead
    ? undefined
    : or(
        eq(t.followUps.personId, actor.id),
        eq(t.followUps.handlerId, actor.id),
        eq(t.deliverables.headId, actor.id),
      );

const canHandle = (actor: Actor, f: { handlerId: string; personId: string }) =>
  f.personId !== actor.id && (f.handlerId === actor.id || actor.isDivisionHead);

export async function listFollowUps(db: Db, actor: Actor): Promise<FollowUp[]> {
  const person = alias(t.people, 'person');
  const handler = alias(t.people, 'handler');
  const rows = await db
    .select({
      followUp: t.followUps,
      personName: person.fullName,
      handlerName: handler.fullName,
      title: t.deliverables.title,
      project: t.projects.name,
    })
    .from(t.followUps)
    .innerJoin(t.deliverables, eq(t.deliverables.id, t.followUps.deliverableId))
    .innerJoin(t.projects, eq(t.projects.id, t.deliverables.projectId))
    .innerJoin(person, eq(person.id, t.followUps.personId))
    .innerJoin(handler, eq(handler.id, t.followUps.handlerId))
    .where(visibleTo(actor))
    .orderBy(sql`${t.followUps.status} = 'open' desc`, desc(t.followUps.openedAt))
    .limit(200);
  return rows.map(({ followUp: f, ...r }) => ({
    id: f.id,
    kind: f.kind,
    step: f.step as FollowUp['step'],
    person: { id: f.personId, name: r.personName },
    handler: { id: f.handlerId, name: r.handlerName },
    deliverable: { id: f.deliverableId, title: r.title, project: r.project },
    dueOn: f.dueOn,
    status: f.status,
    outcome: f.outcome,
    note: f.note,
    memberResponse: f.memberResponse,
    disputed: f.disputed,
    openedAt: f.openedAt.toISOString(),
    mine: f.personId === actor.id,
    canHandle: f.status === 'open' && canHandle(actor, f),
    draft:
      f.status === 'open' && canHandle(actor, f)
        ? f.kind === 'emergency'
          ? workloadDraft(r.personName)
          : draft(f.step, r.personName, r.title, f.dueOn)
        : null,
  }));
}

/** A starting point the handler edits before sending. */
function draft(step: number, name: string, title: string, dueOn: string): string {
  const start = `Hi ${name.split(' ')[0]}, "${title}" was due ${formatDate(dueOn)} and I didn’t hear from you.`;
  if (step === 1) {
    return `${start} Are you stuck, busy, or no longer interested? Any answer is fine. I just want to know how to help.`;
  }
  if (step === 2) {
    return `${start} This is the second time this term, so I’d like to talk. What’s a smaller piece you’re sure you can finish?`;
  }
  return `${start} This is the third time this term, so I’m giving this work to someone else. Let’s set a time to talk about your role.`;
}

const workloadDraft = (name: string) =>
  `Hi ${name.split(' ')[0]}, you’ve needed extra time for an emergency more than once this term. You don’t need to tell me what happened. I only want to check that your work here still fits. Should we make it smaller, or hand something over for now?`;

async function findVisible(db: Db, actor: Actor, id: string) {
  const [found] = await db
    .select({ followUp: t.followUps })
    .from(t.followUps)
    .innerJoin(t.deliverables, eq(t.deliverables.id, t.followUps.deliverableId))
    .where(and(eq(t.followUps.id, id), visibleTo(actor)));
  // "Not found" either way, so nobody learns that a record exists.
  if (!found) throw notFound();
  return found.followUp;
}

export async function handleFollowUp(
  db: Db,
  actor: Actor,
  id: string,
  input: z.output<typeof followUpAction>,
  now: Date,
) {
  if (!canHandle(actor, await findVisible(db, actor, id))) throw forbidden();
  const status = { complete: 'done', skip: 'skipped', dismiss: 'dismissed' } as const;
  const saved = await db
    .update(t.followUps)
    .set({
      status: status[input.action],
      outcome: input.action === 'complete' ? input.outcome : null,
      note: input.note,
      handledAt: now,
    })
    .where(and(eq(t.followUps.id, id), eq(t.followUps.status, 'open')))
    .returning({ id: t.followUps.id });
  if (saved.length === 0) throw conflict('Someone has already handled this.');
}

export async function respondToFollowUp(
  db: Db,
  actor: Actor,
  id: string,
  input: { response: string; disputed: boolean },
) {
  const found = await findVisible(db, actor, id);
  if (found.personId !== actor.id) throw forbidden();
  await db
    .update(t.followUps)
    .set({ memberResponse: input.response, disputed: input.disputed })
    .where(eq(t.followUps.id, id));
}

/** Records don't outlive the officer year they belong to. */
export async function deleteOldFollowUps(db: Db, now: Date) {
  const ended = db
    .select({ id: t.terms.id })
    .from(t.terms)
    .innerJoin(t.officerYears, eq(t.officerYears.id, t.terms.officerYearId))
    .where(lt(t.officerYears.endsOn, manilaDate(now)));
  await db.delete(t.followUps).where(inArray(t.followUps.termId, ended));
}
