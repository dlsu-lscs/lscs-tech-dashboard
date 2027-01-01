import type { Launch, Shipping } from '@lscs/shared';
import { and, asc, desc, eq, sql } from 'drizzle-orm';
import type { Database, Db, Transaction } from '../../db/client.ts';
import * as t from '../../db/schema.ts';
import { AppError, conflict, forbidden, notFound } from '../../http/errors.ts';
import { manilaDate } from '../../time.ts';
import type { Actor } from '../people/actor.ts';

// A merge to main is the sign that something may have shipped. Only a person can say that it did,
// so the dashboard asks. One answer covers everything merged up to then.

/** What has shipped for each project, and what was merged to main since anyone last answered. */
export async function findShipping(db: Db, projectId?: string): Promise<Map<string, Shipping>> {
  const ofProject = projectId ? eq(t.releases.projectId, projectId) : undefined;
  const [answers, lastLive, merged] = await Promise.all([
    db
      .selectDistinctOn([t.releases.projectId], {
        projectId: t.releases.projectId,
        through: t.releases.mergedThrough,
      })
      .from(t.releases)
      .where(ofProject)
      .orderBy(t.releases.projectId, desc(t.releases.mergedThrough)),
    db
      .selectDistinctOn([t.releases.projectId], {
        projectId: t.releases.projectId,
        at: t.releases.mergedThrough,
      })
      .from(t.releases)
      .where(and(eq(t.releases.live, true), ofProject))
      .orderBy(t.releases.projectId, desc(t.releases.mergedThrough)),
    db
      .select({
        projectId: t.repos.projectId,
        id: t.pullRequests.id,
        title: t.pullRequests.title,
        url: t.pullRequests.url,
        at: t.pullRequests.mergedAt,
      })
      .from(t.pullRequests)
      .innerJoin(t.repos, eq(t.repos.id, t.pullRequests.repoId))
      .where(
        and(
          eq(t.pullRequests.baseBranch, 'main'),
          eq(t.pullRequests.bot, false),
          projectId ? eq(t.repos.projectId, projectId) : undefined,
          sql`${t.pullRequests.mergedAt} > coalesce((select max(r.merged_through) from ${t.releases} r where r.project_id = ${t.repos.projectId}), '-infinity')`,
        ),
      )
      .orderBy(desc(t.pullRequests.mergedAt), desc(t.pullRequests.id)),
  ]);
  const shippedAt = new Map(lastLive.map((r) => [r.projectId, r.at]));
  const waiting = Map.groupBy(merged, (m) => m.projectId);
  const ids = new Set([...answers.map((a) => a.projectId), ...waiting.keys()]);
  return new Map(
    [...ids].map((id) => {
      const pulls = waiting.get(id) ?? [];
      const through = pulls[0]?.at;
      const since = pulls.at(-1)?.at;
      return [
        id,
        {
          lastAt: shippedAt.get(id)?.toISOString() ?? null,
          waiting:
            through && since
              ? {
                  count: pulls.length,
                  since: since.toISOString(),
                  through: through.toISOString(),
                  pulls: pulls.slice(0, 5).map(({ id, title, url }) => ({ id, title, url })),
                }
              : null,
        },
      ];
    }),
  );
}

/** Each project's launch date, and how often it was moved. */
export async function findLaunches(
  db: Db,
  today: string,
  projectId?: string,
): Promise<Map<string, Launch>> {
  const rows = await db
    .select({ launch: t.launchDates, liveUrl: t.projects.liveUrl })
    .from(t.launchDates)
    .innerJoin(t.projects, eq(t.projects.id, t.launchDates.projectId))
    .where(projectId ? eq(t.launchDates.projectId, projectId) : undefined)
    .orderBy(asc(t.launchDates.createdAt), asc(t.launchDates.id));
  const found = new Map<string, Launch>();
  for (const { launch, liveUrl } of rows) {
    const before = found.get(launch.projectId);
    found.set(launch.projectId, {
      on: launch.launchOn,
      firstOn: before?.firstOn ?? launch.launchOn,
      timesMoved: before ? before.timesMoved + 1 : 0,
      reason: launch.reason,
      isLate: !liveUrl && launch.launchOn < today,
    });
  }
  return found;
}

/** Two people answering at once wait for each other here. */
async function lockProject(tx: Transaction, id: string) {
  const [project] = await tx.select().from(t.projects).where(eq(t.projects.id, id)).for('update');
  if (!project) throw notFound();
  return project;
}

export async function confirmRelease(
  db: Database,
  actor: Actor,
  projectId: string,
  input: { through: string; live: boolean; liveUrl: string | null; note: string },
  now: Date,
) {
  const runs = actor.leadsProjects.has(projectId) || actor.headsProjects.has(projectId);
  if (!runs && !actor.isDivisionHead) throw forbidden();
  await db.transaction(async (tx) => {
    const project = await lockProject(tx, projectId);
    // Only what they were shown. Something merged while they were answering is asked about next.
    const [covered] = await tx
      .select({
        through: sql<Date | null>`max(${t.pullRequests.mergedAt})`.mapWith(t.pullRequests.mergedAt),
      })
      .from(t.pullRequests)
      .innerJoin(t.repos, eq(t.repos.id, t.pullRequests.repoId))
      .where(
        and(
          eq(t.repos.projectId, projectId),
          eq(t.pullRequests.baseBranch, 'main'),
          eq(t.pullRequests.bot, false),
          sql`${t.pullRequests.mergedAt} <= ${input.through}::timestamptz`,
          sql`${t.pullRequests.mergedAt} > coalesce((select max(r.merged_through) from ${t.releases} r where r.project_id = ${projectId}), '-infinity')`,
        ),
      );
    if (!covered?.through) throw conflict('Someone already answered this. Refresh to see it.');
    const liveUrl = input.live ? (input.liveUrl ?? project.liveUrl) : null;
    if (input.live && !liveUrl) throw conflict('Add the link where people can open it.');
    await tx.insert(t.releases).values({
      projectId,
      mergedThrough: covered.through,
      live: input.live,
      liveUrl,
      note: input.note,
      confirmedById: actor.id,
      createdAt: now,
    });
    if (liveUrl) {
      await tx.update(t.projects).set({ liveUrl }).where(eq(t.projects.id, projectId));
    }
  });
}

/** The team sets the first date. After that only their head or the division head moves it. */
export async function setLaunch(
  db: Database,
  actor: Actor,
  projectId: string,
  input: { launchOn: string; reason: string },
  now: Date,
) {
  const canMove = actor.headsProjects.has(projectId) || actor.isDivisionHead;
  if (!canMove && !actor.leadsProjects.has(projectId)) throw forbidden();
  await db.transaction(async (tx) => {
    const today = manilaDate(now);
    const project = await lockProject(tx, projectId);
    if (project.liveUrl) throw conflict('This project is already live.');
    const before = (await findLaunches(tx, today, projectId)).get(projectId);
    if (before?.on === input.launchOn) return; // Sent twice.
    if (before && !canMove) {
      throw new AppError(
        403,
        'Ask the project’s head or the division head to move the launch date.',
      );
    }
    if (before && !input.reason) throw conflict('Say why the launch date is moving.');
    if (input.launchOn < today) throw conflict('Choose a launch date that hasn’t passed.');
    await tx
      .insert(t.launchDates)
      .values({ projectId, ...input, setById: actor.id, createdAt: now });
  });
}
