import { and, eq, inArray, isNull } from 'drizzle-orm';
import type { Database } from '../../db/client.ts';
import { LSCS_PROJECTS } from '../../db/lscs-projects.ts';
import * as t from '../../db/schema.ts';
import type { Github } from '../../integrations/github.ts';
import { recordSync } from '../../jobs.ts';
import { currentYear } from '../people/actor.ts';
import { groupStories } from './stories.ts';

export interface ImportResult {
  projectsAdded: string[];
  reposConnected: string[];
  reposSkipped: { repo: string; reason: string }[];
  storiesAdded: number;
  syncNote: string;
}

/**
 * Adds LSCS's projects, connects their repos through the GitHub App, and reads all of GitHub once.
 * It only adds what's missing, so running it again is safe. Nothing is ever deleted.
 * With `stories`, open and finished stories become deliverables with no owner or date, so leads
 * can see them as "Not ready" and give each one an owner and a date.
 */
export async function importFromGithub(
  db: Database,
  github: Github,
  { stories = false, now = new Date() }: { stories?: boolean; now?: Date } = {},
): Promise<ImportResult> {
  const year = await currentYear(db, now);
  if (!year) throw new Error('Run the setup command first, so there is an officer year.');
  const head = await db.query.roleGrants.findFirst({
    where: and(eq(t.roleGrants.officerYearId, year.id), eq(t.roleGrants.role, 'division_head')),
  });
  if (stories && !head) throw new Error('Stories need a division head to be their head.');

  const result: ImportResult = {
    projectsAdded: [],
    reposConnected: [],
    reposSkipped: [],
    storiesAdded: 0,
    syncNote: '',
  };
  for (const { repos, ...values } of LSCS_PROJECTS) {
    const [added] = await db
      .insert(t.projects)
      .values(values)
      .onConflictDoNothing({ target: t.projects.slug })
      .returning({ id: t.projects.id });
    if (added) result.projectsAdded.push(values.name);
    const project = await db.query.projects.findFirst({ where: eq(t.projects.slug, values.slug) });
    if (!project) continue;
    for (const name of repos) {
      const fullName = `dlsu-lscs/${name}`;
      if (await db.query.repos.findFirst({ where: eq(t.repos.fullName, fullName) })) continue;
      try {
        await github.addRepo(db, fullName, project.id);
        result.reposConnected.push(fullName);
      } catch (error) {
        const reason = error instanceof Error ? error.message : 'unknown error';
        result.reposSkipped.push({ repo: fullName, reason });
      }
    }
  }

  // Everything GitHub has, not only what changed lately.
  await recordSync(db, 'github', async () => {
    result.syncNote = await github.catchUp(db, new Date(0));
    return result.syncNote;
  });

  if (stories && head) result.storiesAdded = await addStories(db, head.personId);
  return result;
}

/** One deliverable per story that isn't part of one yet, the same way across both repos. */
async function addStories(db: Database, headId: string) {
  const rows = await db
    .select({ issue: t.issues, projectId: t.repos.projectId })
    .from(t.issues)
    .innerJoin(t.repos, eq(t.repos.id, t.issues.repoId))
    .where(isNull(t.issues.deliverableId));
  const accounts = await db.query.linkedAccounts.findMany();
  const personOf = new Map(accounts.map((a) => [a.githubLogin?.toLowerCase(), a.personId]));
  let added = 0;
  for (const projectId of new Set(rows.map((r) => r.projectId))) {
    const issues = rows.filter((r) => r.projectId === projectId).map((r) => r.issue);
    for (const story of groupStories(issues)) {
      // A story nobody will do isn't added. One finished, apart from dropped parts, is done.
      if (story.issues.every((i) => i.dropped)) continue;
      const finished = story.issues.every((i) => !i.open);
      const doneAt = story.issues
        .flatMap((i) => (i.closedAt && !i.dropped ? [i.closedAt] : []))
        .sort((a, b) => a.getTime() - b.getTime())
        .at(-1);
      // Only someone already added to the dashboard can be named the owner.
      const ownerId = story.issues
        .flatMap((i) => i.assigneeLogins)
        .map((login) => personOf.get(login.toLowerCase()))
        .find(Boolean);
      await db.transaction(async (tx) => {
        const [deliverable] = await tx
          .insert(t.deliverables)
          .values({
            projectId,
            title: story.title,
            ownerId: ownerId ?? null,
            headId,
            createdById: headId,
            ...(finished && doneAt && { progress: 'done' as const, doneAt }),
          })
          .returning({ id: t.deliverables.id });
        if (!deliverable) return;
        await tx
          .update(t.issues)
          .set({ deliverableId: deliverable.id })
          .where(
            and(
              inArray(
                t.issues.id,
                story.issues.map((i) => i.id),
              ),
              isNull(t.issues.deliverableId),
            ),
          );
        added += 1;
      });
    }
  }
  return added;
}
