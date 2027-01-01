import type { Alarm, AlarmKind, PersonRef, TeamCard, Teams } from '@lscs/shared';
import { and, asc, desc, eq, isNotNull, isNull, lte, max, ne, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import * as t from '../../db/schema.ts';
import { BOARDS_NOT_READ } from '../../integrations/github-sprints.ts';
import { lastSuccess } from '../../integrations/github.ts';
import { addDays, daysBetween, hoursBetween, manilaDate } from '../../time.ts';
import { findDeliverables, needsDecision } from '../deliverables/queries.ts';
import { statusOf } from '../deliverables/status.ts';
import type { Actor } from '../people/actor.ts';
import { RULES } from '../settings.ts';
import { sharedSprints } from '../sprints/shared.ts';
import { whoActs } from './ladder.ts';
import { loadProjects } from './service.ts';
import { findLaunches, findShipping } from './shipping.ts';
import { groupStories, isStory } from './stories.ts';

// Alarms are worked out each time and never stored, so fixing the problem is what clears them.
// They're about teams. Nothing here counts or compares people.

const latestOf = (...dates: string[]) => dates.sort().at(-1) ?? '';
const later = (a: string, b: string) => (a > b ? a : b);

export async function divisionHeadsOf(db: Db, yearId: string | null): Promise<PersonRef[]> {
  if (!yearId) return [];
  return db
    .select({ id: t.people.id, name: t.people.fullName })
    .from(t.roleGrants)
    .innerJoin(t.people, eq(t.people.id, t.roleGrants.personId))
    .where(
      and(
        eq(t.roleGrants.officerYearId, yearId),
        eq(t.roleGrants.role, 'division_head'),
        eq(t.people.active, true),
      ),
    )
    .orderBy(asc(t.people.fullName));
}

/** One card for every active project, with what's planned, what shipped, and what's stuck. */
export async function findTeams(db: Db, yearId: string | null, now: Date): Promise<Teams> {
  const today = manilaDate(now);
  const shared = await sharedSprints(db, today);
  const last = shared?.last;
  const [projects, divisionHeads, sync, open, shipping, launches, planned, activity] =
    await Promise.all([
      loadProjects(db, yearId).then((all) => all.filter((p) => p.stage === 'active')),
      divisionHeadsOf(db, yearId),
      lastSuccess(db, 'github'),
      findDeliverables(
        db,
        yearId,
        and(ne(t.deliverables.progress, 'done'), eq(t.projects.stage, 'active')),
      ),
      findShipping(db),
      findLaunches(db, today),
      findPlanned(db, shared?.current?.id),
      findActivity(db),
    ]);
  const [startedAt, reviews, finished] = await Promise.all([
    findStarts(db),
    findStuckReviews(db, now),
    last ? findFinished(db, yearId, last.startsOn) : new Set<string>(),
  ]);
  const syncedAt = sync?.finishedAt ?? null;
  const githubStale = !syncedAt || hoursBetween(syncedAt, now) > RULES.githubStaleHours;
  const boardsRead = sync?.message !== BOARDS_NOT_READ;

  const cards = projects.map((p): TeamCard => {
    const mine = open.filter((d) => d.projectId === p.id);
    const count = (status: ReturnType<typeof statusOf>) =>
      mine.filter((d) => statusOf(d, today) === status).length;
    const tickets = planned.filter((i) => i.projectId === p.id);
    const shipped = shipping.get(p.id);
    const lastShippedOn = shipped?.lastAt ? manilaDate(new Date(shipped.lastAt)) : '';
    const startedOn = manilaDate(startedAt.get(p.id) ?? p.createdAt);
    const review = reviews.get(p.id);

    const alarm = (kind: AlarmKind, first: PersonRef | null, since: string, text: string) => {
      const ladder = { first, head: p.head, divisionHeads };
      const turn = whoActs(ladder, daysBetween(since, today));
      return { kind, text, since, level: turn?.level ?? null, with: turn?.people ?? [] };
    };
    const found: (Alarm | false | undefined)[] = [];
    // Old data would raise alarms about things the team has already done.
    if (!githubStale) {
      if (shared?.current && boardsRead && tickets.length === 0) {
        const since = addDays(later(shared.current.startsOn, startedOn), RULES.planWithinDays);
        const text = `Nothing is planned in ${shared.current.title}.`;
        found.push(today >= since && alarm('no_plan', p.lead, since, text));
      }
      const active = activity.get(p.id);
      if (active) {
        const since = addDays(latestOf(manilaDate(active), startedOn), RULES.quietDays);
        const text = `No activity on GitHub or here for ${daysBetween(since, today) + RULES.quietDays} days.`;
        found.push(today >= since && alarm('quiet', p.lead, since, text));
      }
      // A live project can only show that it shipped through its repos.
      if (last && startedOn <= last.startsOn && (!p.liveUrl || active)) {
        const isDelivered = p.liveUrl ? lastShippedOn >= last.startsOn : finished.has(p.id);
        const isMerged = p.liveUrl && shipped?.waiting;
        const text = isMerged
          ? `Something was merged to main, but nobody has confirmed that it’s live since ${last.title} started.`
          : p.liveUrl
            ? `Nothing has shipped since ${last.title} started.`
            : `No story has been finished and checked since ${last.title} started.`;
        found.push(
          !isDelivered && alarm('nothing_delivered', p.lead, addDays(last.endsOn, 1), text),
        );
      }
      if (review) {
        const since = manilaDate(new Date(review.oldest.getTime() + RULES.reviewHours * 3_600_000));
        const what =
          review.count === 1 ? '1 pull request has' : `${review.count} pull requests have`;
        const text = `${what} waited over ${RULES.reviewHours} hours for a review.`;
        found.push(alarm('stuck_review', p.techLead ?? p.lead, since, text));
      }
    }
    return {
      project: { id: p.id, slug: p.slug, name: p.name },
      teamId: p.teamId,
      team: p.teamName,
      lead: p.lead,
      techLead: p.techLead,
      head: p.head,
      plan: shared?.current
        ? {
            stories: groupStories(tickets).map(({ title, issues }) => ({
              title,
              url: issues[0]?.url ?? '',
              done: issues.every((i) => !i.open),
            })),
            otherIssues: tickets.filter((i) => !isStory(i.title)).length,
          }
        : null,
      shippedAt: shipped?.lastAt ?? null,
      waitingMerges: shipped?.waiting?.count ?? 0,
      isLive: p.liveUrl !== null,
      launch: launches.get(p.id) ?? null,
      hasRepos: activity.has(p.id),
      stuck: {
        notReady: count('not_ready'),
        late: count('late'),
        needsDecision: mine.filter((d) => needsDecision(d, today)).length,
        blocked: mine.filter((d) => d.blockedReason !== null).length,
        ready: count('ready'),
      },
      alarms: found.filter((a): a is Alarm => Boolean(a)),
    };
  });
  return {
    shared,
    boardsRead,
    githubStale,
    githubSyncedAt: syncedAt?.toISOString() ?? null,
    teams: cards,
  };
}

/** Heads see every team. A Project Manager or Tech Lead sees their own. */
export async function teamsFor(db: Db, actor: Actor, now: Date): Promise<Teams> {
  const found = await findTeams(db, actor.yearId, now);
  const seesAll = actor.isDivisionHead || actor.isHead;
  return {
    ...found,
    teams: found.teams.filter((c) => seesAll || actor.leadsProjects.has(c.project.id)),
  };
}

/** What's in the running sprint now, without what was dropped. */
async function findPlanned(db: Db, sprintId: string | undefined) {
  if (!sprintId) return [];
  return db
    .select({
      projectId: t.repos.projectId,
      title: t.issues.title,
      url: t.issues.url,
      open: t.issues.open,
    })
    .from(t.sprintIssues)
    .innerJoin(t.issues, eq(t.issues.id, t.sprintIssues.issueId))
    .innerJoin(t.repos, eq(t.repos.id, t.issues.repoId))
    .where(
      and(
        eq(t.sprintIssues.sprintId, sprintId),
        isNull(t.sprintIssues.leftAt),
        eq(t.issues.dropped, false),
      ),
    )
    .orderBy(asc(t.repos.fullName), asc(t.issues.number));
}

/** The last sign of work on each project that has a repo. Bots don't count. */
async function findActivity(db: Db): Promise<Map<string, Date>> {
  const rows = await db
    .select({
      projectId: t.repos.projectId,
      // The table is named in full, or these would match columns of the inner tables instead.
      at: sql<Date | null>`greatest(
        max((select max(i.updated_at) from ${t.issues} i where i.repo_id = repos.id)),
        max((select max(p.updated_at) from ${t.pullRequests} p where p.repo_id = repos.id and not p.bot)),
        (select max(u.created_at) from ${t.updates} u join ${t.deliverables} d on d.id = u.deliverable_id where d.project_id = repos.project_id)
      )`.mapWith(t.issues.updatedAt),
    })
    .from(t.repos)
    .groupBy(t.repos.projectId);
  return new Map(rows.map((r) => [r.projectId, r.at ?? new Date(0)]));
}

/** When each project was last made active, so a new one isn't blamed for an older sprint. */
async function findStarts(db: Db): Promise<Map<string, Date>> {
  const rows = await db
    .select({ id: t.projectStageChanges.projectId, at: max(t.projectStageChanges.createdAt) })
    .from(t.projectStageChanges)
    .where(eq(t.projectStageChanges.toStage, 'active'))
    .groupBy(t.projectStageChanges.projectId);
  return new Map(rows.flatMap((r) => (r.at ? [[r.id, r.at] as const] : [])));
}

async function findStuckReviews(db: Db, now: Date) {
  const rows = await db
    .select({ projectId: t.repos.projectId, readyAt: t.pullRequests.readyAt })
    .from(t.pullRequests)
    .innerJoin(t.repos, eq(t.repos.id, t.pullRequests.repoId))
    .where(isStuckInReview(now))
    .orderBy(asc(t.pullRequests.readyAt));
  const found = new Map<string, { count: number; oldest: Date }>();
  for (const { projectId, readyAt } of rows) {
    const before = found.get(projectId);
    found.set(projectId, { count: (before?.count ?? 0) + 1, oldest: before?.oldest ?? readyAt });
  }
  return found;
}

/** Pull requests nobody has looked at in time. */
export const isStuckInReview = (now: Date) =>
  and(
    eq(t.pullRequests.state, 'open'),
    eq(t.pullRequests.draft, false),
    eq(t.pullRequests.bot, false),
    isNull(t.pullRequests.firstReviewAt),
    lte(t.pullRequests.readyAt, new Date(now.getTime() - RULES.reviewHours * 3_600_000)),
  );

/** Projects with a story that was checked and finished since a date, here or only on GitHub. */
async function findFinished(db: Db, yearId: string | null, since: string): Promise<Set<string>> {
  const [here, onGithub] = await Promise.all([
    db
      .selectDistinct({ id: t.deliverables.projectId })
      .from(t.deliverables)
      .where(
        and(
          eq(t.deliverables.progress, 'done'),
          sql`(${t.deliverables.doneAt} at time zone 'Asia/Manila')::date >= ${since}::date`,
        ),
      ),
    db
      .select({ id: t.repos.projectId, title: t.issues.title })
      .from(t.issues)
      .innerJoin(t.repos, eq(t.repos.id, t.issues.repoId))
      .innerJoin(
        t.projectAssignments,
        and(
          eq(t.projectAssignments.projectId, t.repos.projectId),
          sql`${t.projectAssignments.officerYearId} = ${yearId}`,
        ),
      )
      .innerJoin(t.linkedAccounts, eq(t.linkedAccounts.personId, t.projectAssignments.leadId))
      .where(
        and(
          isNotNull(t.issues.closedAt),
          eq(t.issues.dropped, false),
          eq(t.issues.closedVia, 'person'),
          sql`lower(${t.issues.closedByLogin}) = lower(${t.linkedAccounts.githubLogin})`,
          sql`(${t.issues.closedAt} at time zone 'Asia/Manila')::date >= ${since}::date`,
        ),
      )
      .orderBy(desc(t.issues.closedAt)),
  ]);
  return new Set([...here, ...onGithub.filter((i) => isStory(i.title))].map((r) => r.id));
}
