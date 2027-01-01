import type { DeliverableDetail, HistoryItem, IssueRef } from '@lscs/shared';
import type * as body from '@lscs/shared';
import { and, count, eq, inArray, isNull, or, sql, type SQL } from 'drizzle-orm';
import type { z } from 'zod';
import type { Database, Db, Transaction } from '../../db/client.ts';
import * as t from '../../db/schema.ts';
import { conflict, forbidden, notFound } from '../../http/errors.ts';
import { addDays, formatDate, manilaDate } from '../../time.ts';
import { currentTerm, type Actor } from '../people/actor.ts';
import { RULES } from '../settings.ts';
import { openWorkloadCheckIn } from '../follow-ups/service.ts';
import {
  canDecide,
  findDeliverables,
  isInvolved,
  manages,
  toSummary,
  type DeliverableRow,
} from './queries.ts';

type Input<K extends keyof typeof body> = (typeof body)[K] extends z.ZodType
  ? z.output<(typeof body)[K]>
  : never;

async function load(db: Db, actor: Actor, id: string): Promise<DeliverableRow> {
  const [row] = await findDeliverables(db, actor.yearId, eq(t.deliverables.id, id));
  if (!row) throw notFound();
  return row;
}

/** Locks the deliverable first, so two people acting at once can't both succeed. */
function change<T>(
  db: Database,
  actor: Actor,
  id: string,
  work: (tx: Transaction, row: DeliverableRow) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx
      .select({ id: t.deliverables.id })
      .from(t.deliverables)
      .where(eq(t.deliverables.id, id))
      .for('update');
    return work(tx, await load(tx, actor, id));
  });
}

type Change = Partial<typeof t.deliverables.$inferInsert>;
const save = (tx: Transaction, id: string, values: Change) =>
  tx.update(t.deliverables).set(values).where(eq(t.deliverables.id, id));

function requireOpen(row: DeliverableRow) {
  if (row.progress === 'done') throw conflict('This is already done.');
  if (row.acceptance !== 'accepted' || !row.dueOn || !row.ownerId) {
    throw conflict('Nobody has accepted this yet.');
  }
  return { ownerId: row.ownerId, dueOn: row.dueOn };
}

async function requireActivePerson(db: Db, id: string) {
  const person = await db.query.people.findFirst({
    where: and(eq(t.people.id, id), eq(t.people.active, true)),
  });
  if (!person) throw conflict('That person isn’t an active member.');
}

export async function requireHead(db: Db, id: string, yearId: string) {
  const [found] = await db
    .select({ id: t.people.id })
    .from(t.people)
    .innerJoin(
      t.roleGrants,
      and(
        eq(t.roleGrants.personId, t.people.id),
        eq(t.roleGrants.officerYearId, yearId),
        inArray(t.roleGrants.role, ['head', 'division_head']),
      ),
    )
    .where(and(eq(t.people.id, id), eq(t.people.active, true)))
    .limit(1);
  if (!found) throw conflict('The head has to be a head or the division head.');
}

const requireFuture = (dueOn: string, now: Date) => {
  if (dueOn < manilaDate(now)) throw conflict('The due date has already passed.');
};

export async function propose(
  db: Database,
  actor: Actor,
  projectId: string,
  input: Input<'newDeliverable'>,
  now: Date,
) {
  const project = await db.query.projects.findFirst({ where: eq(t.projects.id, projectId) });
  if (!project) throw notFound();
  if (!actor.isDivisionHead && !actor.isHead && !actor.leadsProjects.has(projectId)) {
    throw forbidden();
  }
  if (!actor.yearId) throw conflict('Set up the officer year first.');
  if (project.stage !== 'active') throw conflict('Only active projects can take new work.');
  requireFuture(input.dueOn, now);
  await requireActivePerson(db, input.ownerId);
  await requireHead(db, input.headId, actor.yearId);
  const { issueIds, ...values } = input;
  return db.transaction(async (tx) => {
    await requireFreeIssues(tx, projectId, issueIds);
    const [created] = await tx
      .insert(t.deliverables)
      .values({ ...values, projectId, createdById: actor.id })
      .returning({ id: t.deliverables.id });
    if (!created) throw new Error('The deliverable was not created');
    if (issueIds.length > 0) {
      await tx
        .update(t.issues)
        .set({ deliverableId: created.id })
        .where(inArray(t.issues.id, issueIds));
    }
    return created;
  });
}

/** Offers work that was declined, or not yet accepted, to someone else or on another date. */
export const offer = (
  db: Database,
  actor: Actor,
  id: string,
  input: Input<'newOffer'>,
  now: Date,
) =>
  change(db, actor, id, async (tx, row) => {
    if (!manages(row, actor)) throw forbidden();
    if (row.progress === 'done') throw conflict('This is already done.');
    if (row.acceptance === 'accepted') throw conflict('Someone has already accepted this.');
    requireFuture(input.dueOn, now);
    await requireActivePerson(tx, input.ownerId);
    await save(tx, id, { ...input, acceptance: 'pending', declineNote: null });
  });

export const respond = (
  db: Database,
  actor: Actor,
  id: string,
  input: Input<'acceptance'>,
  now: Date,
) =>
  change(db, actor, id, async (tx, row) => {
    if (row.ownerId !== actor.id) throw forbidden();
    if (row.acceptance === 'accepted') {
      if (input.accept) return; // Sent twice. Nothing more to do.
      throw conflict('You already accepted this. Ask for more time or mark it blocked instead.');
    }
    if (!input.accept) {
      await save(tx, id, { acceptance: 'declined', declineNote: input.note });
      return;
    }
    if (row.acceptance === 'declined')
      throw conflict('You declined this. Ask your lead to offer it again.');
    if (!row.dueOn) throw conflict('This has no due date yet.');
    requireFuture(row.dueOn, now);
    await save(tx, id, {
      acceptance: 'accepted',
      acceptedAt: now,
      originalDueOn: row.originalDueOn ?? row.dueOn,
    });
  });

export const update = (
  db: Database,
  actor: Actor,
  id: string,
  input: Input<'weeklyUpdate'>,
  now: Date,
) =>
  change(db, actor, id, async (tx, row) => {
    if (row.ownerId !== actor.id) throw forbidden();
    requireOpen(row);
    await tx
      .insert(t.updates)
      .values({ deliverableId: id, authorId: actor.id, ...input, createdAt: now });
    const readyAt = input.progress === 'ready' ? (row.readyAt ?? now) : null;
    await save(tx, id, { progress: input.progress, readyAt });
  });

/** The owner says it's ready. Someone else checks that it works. */
export const complete = (
  db: Database,
  actor: Actor,
  id: string,
  input: Input<'completion'>,
  now: Date,
) =>
  change(db, actor, id, async (tx, row) => {
    if (!manages(row, actor) || row.ownerId === actor.id) throw forbidden();
    if (row.progress === 'done') {
      if (input.done) return;
      throw conflict('This is already done.');
    }
    requireOpen(row);
    if (input.done) {
      await save(tx, id, { progress: 'done', doneAt: now });
      await tx
        .insert(t.updates)
        .values({ deliverableId: id, authorId: actor.id, progress: 'done', createdAt: now });
      await tx
        .update(t.blockers)
        .set({ clearedAt: now })
        .where(and(eq(t.blockers.deliverableId, id), isNull(t.blockers.clearedAt)));
      return;
    }
    if (row.progress !== 'ready') throw conflict('The owner hasn’t marked this as ready.');
    await save(tx, id, { progress: 'on_track', readyAt: null });
    await tx.insert(t.updates).values({
      deliverableId: id,
      authorId: actor.id,
      progress: 'on_track',
      note: `Not finished yet: ${input.note}`,
      createdAt: now,
    });
  });

export async function extensionsLeft(db: Db, personId: string, now: Date): Promise<number> {
  const term = await currentTerm(db, now);
  if (!term) return 0;
  const [used] = await db
    .select({ n: count() })
    .from(t.dateChanges)
    .where(
      and(
        eq(t.dateChanges.personId, personId),
        eq(t.dateChanges.termId, term.id),
        eq(t.dateChanges.kind, 'extension'),
      ),
    );
  return Math.max(0, RULES.extensionsPerTerm - (used?.n ?? 0));
}

export const extend = (
  db: Database,
  actor: Actor,
  id: string,
  input: Input<'extension'>,
  now: Date,
) =>
  change(db, actor, id, async (tx, row) => {
    if (row.ownerId !== actor.id) throw forbidden();
    const { dueOn } = requireOpen(row);
    if (input.dueOn === dueOn) return; // Sent twice.
    if (manilaDate(now) > dueOn) {
      throw conflict('The due date has passed, so your Project Manager decides what happens next.');
    }
    if (input.dueOn < dueOn) throw conflict('Choose a date after the current one.');
    const days = input.kind === 'extension' ? RULES.extensionMaxDays : RULES.emergencyMaxDays;
    if (input.dueOn > addDays(dueOn, days)) {
      throw conflict(`You can add up to ${days} days. For more, ask your Project Manager.`);
    }

    // Locks this person, so two requests at once can't both use the last extension.
    await tx
      .select({ id: t.people.id })
      .from(t.people)
      .where(eq(t.people.id, actor.id))
      .for('update');
    if (input.kind === 'extension' && (await extensionsLeft(tx, actor.id, now)) === 0) {
      throw conflict(
        'You have no extensions left this term. Ask your Project Manager to move the date.',
      );
    }
    const term = await currentTerm(tx, now);
    await tx.insert(t.dateChanges).values({
      deliverableId: id,
      kind: input.kind,
      fromDueOn: dueOn,
      toDueOn: input.dueOn,
      reason: input.kind === 'extension' ? input.reason : 'Emergency',
      personId: actor.id,
      termId: term?.id ?? null,
      createdById: actor.id,
      createdAt: now,
    });
    await save(tx, id, { dueOn: input.dueOn });
    if (input.kind === 'emergency' && term) {
      await openWorkloadCheckIn(tx, row, { personId: actor.id, termId: term.id, dueOn }, now);
    }
  });

export const block = (db: Database, actor: Actor, id: string, reason: string, now: Date) =>
  change(db, actor, id, async (tx, row) => {
    if (!isInvolved(row, actor)) throw forbidden();
    requireOpen(row);
    if (row.blockedReason === reason) return; // Sent twice.
    if (row.blockerId) throw conflict('This is already marked as blocked.');
    await tx
      .insert(t.blockers)
      .values({ deliverableId: id, reason, openedById: actor.id, openedAt: now });
  });

export async function unblock(db: Database, actor: Actor, blockerId: string, now: Date) {
  const found = await db.query.blockers.findFirst({ where: eq(t.blockers.id, blockerId) });
  if (!found) throw notFound();
  if (found.issueUrl && !found.clearedAt) {
    throw conflict('This came from GitHub. Take the “blocked” label off there instead.');
  }
  await change(db, actor, found.deliverableId, async (tx, row) => {
    if (!isInvolved(row, actor)) throw forbidden();
    await tx
      .update(t.blockers)
      .set({ clearedAt: now })
      .where(and(eq(t.blockers.id, blockerId), isNull(t.blockers.clearedAt)));
  });
}

export const decide = (
  db: Database,
  actor: Actor,
  id: string,
  input: Input<'decision'>,
  now: Date,
) =>
  change(db, actor, id, async (tx, row) => {
    if (!canDecide(row, actor)) throw forbidden();
    const { dueOn, ownerId } = requireOpen(row);
    await tx.insert(t.decisions).values({
      deliverableId: id,
      kind: input.kind,
      note: input.note,
      decidedById: actor.id,
      createdAt: now,
    });
    if (input.kind !== 'move_date' && input.kind !== 'reassign') return;

    requireFuture(input.dueOn, now);
    if (input.dueOn !== dueOn) {
      const term = await currentTerm(tx, now);
      await tx.insert(t.dateChanges).values({
        deliverableId: id,
        kind: 'decision',
        fromDueOn: dueOn,
        toDueOn: input.dueOn,
        reason: input.note,
        personId: ownerId,
        termId: term?.id ?? null,
        createdById: actor.id,
        createdAt: now,
      });
    }
    if (input.kind === 'move_date') {
      await save(tx, id, { dueOn: input.dueOn });
      return;
    }
    if (input.ownerId === ownerId) throw conflict('Choose someone else to take this over.');
    await requireActivePerson(tx, input.ownerId);
    // The new owner has to accept it, like any other work.
    await save(tx, id, {
      ownerId: input.ownerId,
      dueOn: input.dueOn,
      acceptance: 'pending',
      acceptedAt: null,
      progress: 'on_track',
      readyAt: null,
    });
  });

/** Locks the issues, so two people can't add the same story at once. */
async function requireFreeIssues(tx: Transaction, projectId: string, ids: number[], mine?: string) {
  if (ids.length === 0) return;
  const free = await tx
    .select({ id: t.issues.id })
    .from(t.issues)
    .innerJoin(t.repos, eq(t.repos.id, t.issues.repoId))
    .where(
      and(
        inArray(t.issues.id, ids),
        eq(t.repos.projectId, projectId),
        mine
          ? or(isNull(t.issues.deliverableId), eq(t.issues.deliverableId, mine))
          : isNull(t.issues.deliverableId),
      ),
    )
    .for('update', { of: t.issues });
  if (free.length !== new Set(ids).size) {
    throw conflict('Some of those issues belong to another project or deliverable.');
  }
}

export const linkIssues = (db: Database, actor: Actor, id: string, issueIds: number[]) =>
  change(db, actor, id, async (tx, row) => {
    if (row.ownerId !== actor.id && !manages(row, actor)) throw forbidden();
    await requireFreeIssues(tx, row.projectId, issueIds, id);
    await tx.update(t.issues).set({ deliverableId: null }).where(eq(t.issues.deliverableId, id));
    if (issueIds.length > 0) {
      await tx.update(t.issues).set({ deliverableId: id }).where(inArray(t.issues.id, issueIds));
    }
    // Changing the links isn't the same as someone reopening the story.
    await save(tx, id, { githubClosedAt: null });
  });

export async function detail(
  db: Db,
  actor: Actor,
  id: string,
  now: Date,
): Promise<DeliverableDetail> {
  const row = await load(db, actor, id);
  const involved = isInvolved(row, actor);
  const manager = manages(row, actor);
  const isOwner = row.ownerId === actor.id;
  const isDone = row.progress === 'done';
  const open = row.acceptance === 'accepted' && !isDone;
  const findIssues = (where: SQL) =>
    db
      .select({
        id: t.issues.id,
        number: t.issues.number,
        title: t.issues.title,
        url: t.issues.url,
        open: t.issues.open,
        assigneeLogins: t.issues.assigneeLogins,
        repo: t.repos.fullName,
      })
      .from(t.issues)
      .innerJoin(t.repos, eq(t.repos.id, t.issues.repoId))
      .where(where)
      .orderBy(t.repos.fullName, t.issues.number);
  const toRef = (i: Awaited<ReturnType<typeof findIssues>>[number]): IssueRef => ({
    id: i.id,
    label: `${i.repo.split('/')[1]}#${i.number}`,
    title: i.title,
    url: i.url,
    open: i.open,
  });
  const stories = db
    .select({ id: t.issues.id })
    .from(t.issues)
    .where(eq(t.issues.deliverableId, id));
  const [issues, parts, ownerAccount, history, left] = await Promise.all([
    findIssues(eq(t.issues.deliverableId, id)),
    findIssues(
      sql`${inArray(t.issues.parentId, stories)} and ${t.issues.deliverableId} is distinct from ${id}::uuid`,
    ),
    row.ownerId
      ? db.query.linkedAccounts.findFirst({ where: eq(t.linkedAccounts.personId, row.ownerId) })
      : undefined,
    involved ? loadHistory(db, id) : [],
    isOwner ? extensionsLeft(db, actor.id, now) : 0,
  ]);
  const ownerLogin = ownerAccount?.githubLogin?.toLowerCase();
  const assigned = issues.flatMap((i) => i.assigneeLogins.map((login) => login.toLowerCase()));
  return {
    ...toSummary(row, actor, manilaDate(now)),
    declineNote: manager ? row.declineNote : null,
    openBlockerId: involved && !row.blockedUrl ? row.blockerId : null,
    blockedUrl: involved ? row.blockedUrl : null,
    extensionsLeft: left,
    issues: issues.map(toRef),
    parts: parts.map(toRef),
    assignedOnGithub:
      involved && open && ownerLogin && assigned.length > 0 && !assigned.includes(ownerLogin)
        ? [...new Set(assigned)]
        : [],
    history,
    can: {
      accept: isOwner && row.acceptance === 'pending' && row.dueOn !== null && !isDone,
      update: isOwner && open,
      block: involved && open,
      decide: open && canDecide(row, actor),
      complete: open && manager && !isOwner,
      offer: manager && row.acceptance !== 'accepted' && !isDone,
      linkIssues: isOwner || manager,
    },
  };
}

const PROGRESS = {
  on_track: 'On track',
  at_risk: 'At risk',
  ready: 'Ready to check',
  done: 'Done',
};
const DECISION = {
  help: 'Get help',
  cut_scope: 'Cut scope',
  move_date: 'Move the date',
  reassign: 'Reassign',
};

async function loadHistory(db: Db, id: string): Promise<HistoryItem[]> {
  const by = { name: t.people.fullName };
  const [updates, dates, blockers, decisions] = await Promise.all([
    db
      .select({
        ...by,
        at: t.updates.createdAt,
        progress: t.updates.progress,
        note: t.updates.note,
      })
      .from(t.updates)
      .leftJoin(t.people, eq(t.people.id, t.updates.authorId))
      .where(eq(t.updates.deliverableId, id)),
    db
      .select({
        ...by,
        at: t.dateChanges.createdAt,
        from: t.dateChanges.fromDueOn,
        to: t.dateChanges.toDueOn,
        reason: t.dateChanges.reason,
      })
      .from(t.dateChanges)
      .innerJoin(t.people, eq(t.people.id, t.dateChanges.createdById))
      .where(eq(t.dateChanges.deliverableId, id)),
    db
      .select({
        ...by,
        at: t.blockers.openedAt,
        clearedAt: t.blockers.clearedAt,
        reason: t.blockers.reason,
      })
      .from(t.blockers)
      .leftJoin(t.people, eq(t.people.id, t.blockers.openedById))
      .where(eq(t.blockers.deliverableId, id)),
    db
      .select({ ...by, at: t.decisions.createdAt, kind: t.decisions.kind, note: t.decisions.note })
      .from(t.decisions)
      .innerJoin(t.people, eq(t.people.id, t.decisions.decidedById))
      .where(eq(t.decisions.deliverableId, id)),
  ]);
  const items: HistoryItem[] = [
    ...updates.map((u) => ({
      at: u.at.toISOString(),
      by: u.name ?? 'GitHub',
      kind: 'update' as const,
      text: [PROGRESS[u.progress], u.note].filter(Boolean).join(': '),
    })),
    ...dates.map((c) => ({
      at: c.at.toISOString(),
      by: c.name,
      kind: 'date' as const,
      text: `Moved from ${formatDate(c.from)} to ${formatDate(c.to)}: ${c.reason}`,
    })),
    ...blockers.map((b) => ({
      at: b.at.toISOString(),
      by: b.name ?? 'GitHub',
      kind: 'blocked' as const,
      text: b.reason,
    })),
    ...blockers.flatMap((b) =>
      b.clearedAt
        ? [{ at: b.clearedAt.toISOString(), by: '', kind: 'unblocked' as const, text: b.reason }]
        : [],
    ),
    ...decisions.map((x) => ({
      at: x.at.toISOString(),
      by: x.name,
      kind: 'decision' as const,
      text: `${DECISION[x.kind]}: ${x.note}`,
    })),
  ];
  return items.sort((a, b) => b.at.localeCompare(a.at));
}
