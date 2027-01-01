import type { IssueRef, NewStory } from '@lscs/shared';
import { and, asc, eq, gte, isNull } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import * as t from '../../db/schema.ts';
import { sharedSprints } from '../sprints/shared.ts';

/** User stories, however each team writes them: [STORY], [US-04], or CR-US-02. */
const STORY = /^(?:\[(?:STORY|US-?\d+)\]|CR-US-\d+\s*[—–-])\s*/i;

export const isStory = (title: string) => STORY.test(title);
export const storyTitle = (title: string) => title.replace(STORY, '').trim();

/** The same story often exists in both the API and web repos, and counts once. */
export function groupStories<T extends { title: string }>(issues: T[]) {
  const stories = new Map<string, { title: string; issues: T[] }>();
  for (const issue of issues.filter((i) => isStory(i.title))) {
    const title = storyTitle(issue.title);
    const key = title.toLowerCase();
    const found = stories.get(key);
    if (found) found.issues.push(issue);
    else stories.set(key, { title, issues: [issue] });
  }
  return [...stories.values()];
}

/** Open stories on GitHub that aren't part of any deliverable yet, by project. */
export async function newStories(
  db: Db,
  today: string,
  projectId?: string,
): Promise<Map<string, NewStory[]>> {
  const rows = await db
    .select({
      id: t.issues.id,
      number: t.issues.number,
      title: t.issues.title,
      url: t.issues.url,
      open: t.issues.open,
      assigneeLogins: t.issues.assigneeLogins,
      repo: t.repos.fullName,
      projectId: t.repos.projectId,
    })
    .from(t.issues)
    .innerJoin(t.repos, eq(t.repos.id, t.issues.repoId))
    .where(
      and(
        eq(t.issues.open, true),
        isNull(t.issues.deliverableId),
        projectId ? eq(t.repos.projectId, projectId) : undefined,
      ),
    )
    .orderBy(asc(t.repos.fullName), asc(t.issues.number));
  const shared = await sharedSprints(db, today);
  const inSprint = await db
    .select({ issueId: t.sprintIssues.issueId, endsOn: t.sprints.endsOn })
    .from(t.sprintIssues)
    .innerJoin(t.sprints, eq(t.sprints.id, t.sprintIssues.sprintId))
    .where(
      and(eq(t.sprints.shared, true), isNull(t.sprintIssues.leftAt), gte(t.sprints.endsOn, today)),
    )
    .orderBy(asc(t.sprints.endsOn));
  const endOf = new Map(inSprint.map((s) => [s.issueId, s.endsOn]));
  const accounts = await db.query.linkedAccounts.findMany();
  const personOf = new Map(accounts.map((a) => [a.githubLogin?.toLowerCase(), a.personId]));
  type Found = IssueRef & { projectId: string; assigneeLogins: string[] };
  const byProject = new Map<string, Found[]>();
  for (const { repo, number, ...issue } of rows) {
    const label = `${repo.split('/')[1]}#${number}`;
    byProject.set(issue.projectId, [
      ...(byProject.get(issue.projectId) ?? []),
      { ...issue, label },
    ]);
  }
  return new Map(
    [...byProject].map(([id, issues]) => [
      id,
      groupStories(issues).map((story) => ({
        title: story.title,
        ownerId:
          story.issues
            .flatMap((i) => i.assigneeLogins)
            .map((login) => personOf.get(login.toLowerCase()))
            .find(Boolean) ?? null,
        dueOn:
          story.issues.map((i) => endOf.get(i.id)).find(Boolean) ?? shared?.current?.endsOn ?? null,
        issues: story.issues.map(({ id, label, title, url, open }) => ({
          id,
          label,
          title,
          url,
          open,
        })),
      })),
    ]),
  );
}
