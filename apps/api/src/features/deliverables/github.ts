import { and, eq, isNull, or, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { Database, Db, Transaction } from '../../db/client.ts';
import * as t from '../../db/schema.ts';
import { currentYear } from '../people/actor.ts';

// Brings deliverables in line with their stories on GitHub. It compares the two as they are now,
// so a missed event is made up for by the next run, and running it twice changes nothing.

export interface Story {
  open: boolean;
  /** Closed as not planned or a duplicate. */
  dropped: boolean;
  closedAt: Date | null;
  closedVia: 'person' | 'pull_request' | 'board' | null;
  closedByLogin: string | null;
}
export interface Work {
  acceptance: 'pending' | 'accepted' | 'declined';
  progress: 'on_track' | 'at_risk' | 'ready' | 'done';
  /** The last closing that was acted on. */
  githubClosedAt: Date | null;
  stories: Story[];
  /** The Project Manager's GitHub account. Empty when they own this work themselves. */
  checker: string | null;
}
export type Step = { to: 'done' | 'ready' | 'seen'; at: Date } | { to: 'reopened' };

/**
 * What to do about a deliverable's stories, if anything. Only the Project Manager closing them by
 * hand proves that someone checked the work. Any other closing means it's ready to check.
 */
export function nextStep(work: Work): Step | null {
  const stories = work.stories.filter((s) => !s.dropped);
  const closed = stories.flatMap((s) => (!s.open && s.closedAt ? [s.closedAt.getTime()] : []));
  if (stories.length === 0) return null;
  if (closed.length < stories.length) return work.githubClosedAt ? { to: 'reopened' } : null;

  const at = new Date(Math.max(...closed));
  if (work.githubClosedAt && work.githubClosedAt >= at) return null;
  if (stories.some((s) => s.closedVia === null)) return null; // We haven't asked how yet.
  if (work.progress === 'done') return { to: 'seen', at };
  const wasChecked = stories.every(
    (s) =>
      s.closedVia === 'person' &&
      work.checker !== null &&
      s.closedByLogin?.toLowerCase() === work.checker.toLowerCase(),
  );
  if (wasChecked) return { to: 'done', at };
  if (work.acceptance !== 'accepted') return null;
  return { to: work.progress === 'ready' ? 'seen' : 'ready', at };
}

const HOW = {
  person: 'The story was closed on GitHub.',
  pull_request: 'The story was closed by a merged pull request.',
  board: 'The story was closed by a GitHub project board.',
};
const isBlocked = (labels: string[]) => labels.some((l) => l.toLowerCase() === 'blocked');

/** Deliverables with their stories, and the sub-issues of those. */
async function load(db: Db, yearId: string | null, id?: string) {
  const story = alias(t.issues, 'story');
  const rows = await db
    .select({
      work: t.deliverables,
      issue: t.issues,
      repo: t.repos.fullName,
      managerId: t.projectAssignments.leadId,
      managerLogin: t.linkedAccounts.githubLogin,
    })
    .from(t.issues)
    .leftJoin(story, eq(story.id, t.issues.parentId))
    .innerJoin(
      t.deliverables,
      or(
        eq(t.deliverables.id, t.issues.deliverableId),
        and(isNull(t.issues.deliverableId), eq(t.deliverables.id, story.deliverableId)),
      ),
    )
    .innerJoin(t.repos, eq(t.repos.id, t.issues.repoId))
    .leftJoin(
      t.projectAssignments,
      and(
        eq(t.projectAssignments.projectId, t.deliverables.projectId),
        sql`${t.projectAssignments.officerYearId} = ${yearId}`,
      ),
    )
    .leftJoin(t.linkedAccounts, eq(t.linkedAccounts.personId, t.projectAssignments.leadId))
    .where(id ? eq(t.deliverables.id, id) : undefined)
    .orderBy(t.issues.repoId, t.issues.number);
  return Map.groupBy(rows, (row) => row.work.id);
}
type Rows = Awaited<ReturnType<typeof load>> extends Map<string, infer R> ? R : never;

function plan(rows: Rows) {
  const [first] = rows;
  if (!first) return null;
  const { work, managerId, managerLogin } = first;
  const stories = rows.filter((r) => r.issue.deliverableId === work.id).map((r) => r.issue);
  const step = nextStep({
    ...work,
    stories,
    checker: managerId === work.ownerId ? null : managerLogin,
  });
  const label = rows.find((r) => r.issue.open && isBlocked(r.issue.labels));
  return { work, stories, managerId, step, label };
}

/** Runs after GitHub's events are handled. Returns how many deliverables changed. */
export async function applyGithub(db: Database, now: Date): Promise<number> {
  const yearId = (await currentYear(db, now))?.id ?? null;
  const labeled = new Map(
    (
      await db.query.blockers.findMany({
        where: isNull(t.blockers.clearedAt),
        columns: { deliverableId: true, issueUrl: true },
      })
    ).map((b) => [b.deliverableId, b.issueUrl]),
  );
  let changed = 0;
  for (const [id, rows] of await load(db, yearId)) {
    const found = plan(rows);
    if (!found) continue;
    const isOpen = found.work.progress !== 'done' && found.work.acceptance === 'accepted';
    const blockedHere = labeled.get(id);
    const needsBlocker = isOpen && found.label && !labeled.has(id);
    const needsClearing = blockedHere && !found.label;
    if (!found.step && !needsBlocker && !needsClearing) continue;
    // Looked at again once it's locked, in case someone changed it in the meantime.
    await db.transaction(async (tx) => {
      await tx
        .select({ id: t.deliverables.id })
        .from(t.deliverables)
        .where(eq(t.deliverables.id, id))
        .for('update');
      const fresh = plan((await load(tx, yearId, id)).get(id) ?? []);
      if (fresh) await apply(tx, fresh, now);
    });
    changed += 1;
  }
  return changed;
}

async function apply(tx: Transaction, found: NonNullable<ReturnType<typeof plan>>, now: Date) {
  const { work, stories, managerId, step, label } = found;
  const save = (values: Partial<typeof t.deliverables.$inferInsert>) =>
    tx.update(t.deliverables).set(values).where(eq(t.deliverables.id, work.id));
  const note = (values: Omit<typeof t.updates.$inferInsert, 'deliverableId'>) =>
    tx.insert(t.updates).values({ deliverableId: work.id, ...values });
  const clear = (only?: ReturnType<typeof sql>) =>
    tx
      .update(t.blockers)
      .set({ clearedAt: now })
      .where(and(eq(t.blockers.deliverableId, work.id), isNull(t.blockers.clearedAt), only));

  let { progress } = work;
  if (step?.to === 'seen') await save({ githubClosedAt: step.at });
  if (step?.to === 'done') {
    progress = 'done';
    await save({ progress, doneAt: step.at, githubClosedAt: step.at });
    await note({
      authorId: managerId,
      progress,
      note: 'Checked, and its story was closed on GitHub.',
      createdAt: step.at,
    });
  }
  if (step?.to === 'ready') {
    progress = 'ready';
    await save({ progress, readyAt: step.at, githubClosedAt: step.at });
    const last = stories.find((s) => s.closedAt?.getTime() === step.at.getTime());
    await note({ progress, note: HOW[last?.closedVia ?? 'person'], createdAt: step.at });
  }
  if (step?.to === 'reopened') {
    if (progress === 'done' || progress === 'ready') {
      progress = 'on_track';
      await note({ progress, note: 'Its story was reopened on GitHub.', createdAt: now });
    }
    await save({ progress, readyAt: null, doneAt: null, githubClosedAt: null });
  }

  if (progress === 'done') {
    await clear();
  } else if (label && work.acceptance === 'accepted') {
    // Someone may have marked it blocked here already, and one reason is enough.
    await tx
      .insert(t.blockers)
      .values({
        deliverableId: work.id,
        reason: `${label.repo.split('/')[1]}#${label.issue.number} is marked as blocked on GitHub`,
        issueUrl: label.issue.url,
        openedAt: now,
      })
      .onConflictDoNothing();
  } else {
    await clear(sql`${t.blockers.issueUrl} is not null`);
  }
}
