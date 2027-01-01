import type { DeliverableSummary, Status } from '@lscs/shared';
import { and, asc, eq, sql, type SQL, type SQLWrapper } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { Db } from '../../db/client.ts';
import * as t from '../../db/schema.ts';
import { manilaDate } from '../../time.ts';
import type { Actor } from '../people/actor.ts';
import { statusOf } from './status.ts';

const owner = alias(t.people, 'owner');
const head = alias(t.people, 'head');
const d = t.deliverables;
const latest = (value: SQL) => sql`(${value})`.mapWith(d.createdAt);

/** Pull requests that name one of a deliverable's stories, or a sub-issue of one. Not bots'. */
export const isPullFor = (deliverableId: SQLWrapper | string) =>
  sql`not ${t.pullRequests.bot} and exists (
    select 1 from ${t.issues} i left join ${t.issues} s on s.id = i.parent_id
    where i.repo_id = ${t.pullRequests.repoId} and i.number = any(${t.pullRequests.closesIssues})
      and ${deliverableId} in (i.deliverable_id, s.deliverable_id))`;

/** Deliverables with everything needed to work out their status. */
export function findDeliverables(db: Db, yearId: string | null, where?: SQL) {
  return db
    .select({
      id: d.id,
      title: d.title,
      projectId: d.projectId,
      projectSlug: t.projects.slug,
      projectName: t.projects.name,
      projectStage: t.projects.stage,
      ownerId: d.ownerId,
      ownerName: owner.fullName,
      headId: d.headId,
      headName: head.fullName,
      leadId: t.projectAssignments.leadId,
      techLeadId: t.projectAssignments.techLeadId,
      projectHeadId: t.projectAssignments.headId,
      teamId: t.projectAssignments.teamId,
      acceptance: d.acceptance,
      acceptedAt: d.acceptedAt,
      declineNote: d.declineNote,
      originalDueOn: d.originalDueOn,
      dueOn: d.dueOn,
      progress: d.progress,
      readyAt: d.readyAt,
      doneAt: d.doneAt,
      blockerId: t.blockers.id,
      blockedReason: t.blockers.reason,
      /** Set when it came from a label on GitHub. */
      blockedUrl: t.blockers.issueUrl,
      blockedAt: t.blockers.openedAt,
      lastUpdateAt: latest(
        sql`select max(u.created_at) from ${t.updates} u where u.deliverable_id = ${d.id}`,
      ),
      /** When a pull request for it was last opened, reviewed or merged. */
      lastActivityAt: latest(
        sql`select max(greatest(${t.pullRequests.readyAt}, ${t.pullRequests.lastReviewAt}, ${t.pullRequests.mergedAt})) from ${t.pullRequests} where ${isPullFor(d.id)}`,
      ),
      decidedAt: latest(
        sql`select max(x.created_at) from ${t.decisions} x where x.deliverable_id = ${d.id}`,
      ),
      timesMoved: sql<number>`(select count(*)::int from ${t.dateChanges} c where c.deliverable_id = ${d.id} and c.from_due_on <> c.to_due_on)`,
    })
    .from(d)
    .innerJoin(t.projects, eq(t.projects.id, d.projectId))
    .innerJoin(head, eq(head.id, d.headId))
    .leftJoin(owner, eq(owner.id, d.ownerId))
    .leftJoin(
      t.projectAssignments,
      and(
        eq(t.projectAssignments.projectId, d.projectId),
        sql`${t.projectAssignments.officerYearId} = ${yearId}`,
      ),
    )
    .leftJoin(
      t.blockers,
      and(eq(t.blockers.deliverableId, d.id), sql`${t.blockers.clearedAt} is null`),
    )
    .where(where)
    .orderBy(asc(d.dueOn), asc(d.createdAt), asc(d.id));
}

export type DeliverableRow = Awaited<ReturnType<typeof findDeliverables>>[number];

/** The owner, their lead and head, and the division head see problems. Nobody else does. */
export const isInvolved = (row: DeliverableRow, actor: Actor) =>
  actor.isDivisionHead || row.ownerId === actor.id || manages(row, actor);

export const manages = (row: DeliverableRow, actor: Actor) =>
  actor.isDivisionHead ||
  row.headId === actor.id ||
  actor.leadsProjects.has(row.projectId) ||
  actor.headsProjects.has(row.projectId);

/** Late, and nobody has decided what to do since the date passed. */
export const needsDecision = (row: DeliverableRow, today: string) =>
  statusOf(row, today) === 'late' &&
  !(row.decidedAt && row.dueOn && manilaDate(row.decidedAt) > row.dueOn);

export function toSummary(row: DeliverableRow, actor: Actor, today: string): DeliverableSummary {
  const involved = isInvolved(row, actor);
  const actual = statusOf(row, today);
  const status: Status =
    involved || actual === 'done' || actual === 'not_ready' ? actual : 'in_progress';
  return {
    id: row.id,
    title: row.title,
    project: { id: row.projectId, slug: row.projectSlug, name: row.projectName },
    owner: row.ownerId ? { id: row.ownerId, name: row.ownerName ?? '' } : null,
    head: { id: row.headId, name: row.headName },
    acceptance: row.acceptance,
    dueOn: row.dueOn,
    originalDueOn: row.originalDueOn,
    timesMoved: involved ? row.timesMoved : 0,
    status,
    blockedReason: involved ? row.blockedReason : null,
    needsDecision: involved && needsDecision(row, today),
  };
}
