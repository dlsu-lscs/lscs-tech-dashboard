// Fills a local database from the GitHub snapshot. Erases what was there.
// Nothing is made up about anyone: no dates, no accepted work, and no follow-ups. GitHub has
// no due dates for these stories, so they show as "Not ready" until someone sets them.
import { readFile } from 'node:fs/promises';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import { groupStories } from '../features/projects/stories.ts';
import { connect } from './client.ts';
import { assertLocal } from './dev-session.ts';
import * as t from './schema.ts';

const snapshot = z.object({
  takenAt: z.coerce.date(),
  takenBy: z.string(),
  repos: z.array(
    z.object({
      id: z.number(),
      fullName: z.string(),
      issues: z.array(
        z.object({
          id: z.number(),
          number: z.number(),
          title: z.string(),
          url: z.url(),
          open: z.boolean(),
          closedAt: z.coerce.date().nullable(),
          dropped: z.boolean().default(false),
          updatedAt: z.coerce.date(),
          dueOn: z.string().nullable(),
          assignees: z.array(z.string()),
        }),
      ),
      pullRequests: z.array(
        z.object({
          id: z.number(),
          number: z.number(),
          title: z.string(),
          url: z.url(),
          draft: z.boolean(),
          bot: z.boolean(),
          author: z.string(),
          reviewers: z.array(z.string()),
          createdAt: z.coerce.date(),
          updatedAt: z.coerce.date(),
          firstReviewAt: z.coerce.date().nullable(),
        }),
      ),
    }),
  ),
});

/** From PROJECTS.md in lscs-docs. "Active" means it's being built and nobody has paused it. */
const PROJECTS: {
  slug: string;
  name: string;
  stage: 'active' | 'live';
  summary: string;
  liveUrl?: string;
  repos: string[];
}[] = [
  {
    slug: 'ccs-vault',
    name: 'CCS Vault',
    stage: 'active',
    summary: 'Study resources by course, for students with a DLSU account',
    repos: ['ccs-vault-api', 'ccs-vault-web'],
  },
  {
    slug: 'checkrepublic',
    name: 'CheckRepublic',
    stage: 'active',
    summary: 'Checks student organization documents before they’re submitted',
    repos: ['checkrepublic-api', 'checkrepublic-web'],
  },
  {
    slug: 'align',
    name: 'Align',
    stage: 'active',
    summary: 'Meeting availability and scheduling for student leaders',
    repos: ['lscs-align'],
  },
  {
    slug: 'mls',
    name: 'MLS',
    stage: 'active',
    summary: 'Course search and schedule planning for students',
    repos: ['lscs-mls-api', 'lscs-mls-web'],
  },
  {
    slug: 'archerbytes',
    name: 'ArcherBytes',
    stage: 'active',
    summary: 'Articles that readers can save, comment on, and react to',
    repos: ['archerbytes'],
  },
  {
    slug: 'pana',
    name: 'Pana',
    stage: 'live',
    summary: 'A directory of apps made by the DLSU community',
    liveUrl: 'https://pana.tools',
    repos: ['pana-tools-web', 'pana-tools-api'],
  },
  {
    slug: 'lscs-website',
    name: 'LSCS website',
    stage: 'live',
    summary: 'The official LSCS website',
    liveUrl: 'https://dlsu-lscs.org',
    repos: ['dlsu-lscs-website'],
  },
  {
    slug: 'lscs-core',
    name: 'LSCS Core',
    stage: 'live',
    summary: 'Member sign-in and data for other LSCS apps',
    liveUrl: 'https://core.app.dlsu-lscs.org',
    repos: ['lscs-core'],
  },
  {
    slug: 'lscs-cms',
    name: 'LSCS CMS',
    stage: 'live',
    summary: 'Content management for LSCS projects',
    liveUrl: 'https://cms.app.dlsu-lscs.org',
    repos: ['lscs-cms'],
  },
  {
    slug: 'lscs-links',
    name: 'LSCS Links',
    stage: 'live',
    summary: 'Link shortener with committee tags',
    liveUrl: 'https://links.app.dlsu-lscs.org',
    repos: ['lscs-links', 'lscs-links-web'],
  },
  {
    slug: 'scoreboard',
    name: 'Scoreboard',
    stage: 'live',
    summary: 'Tracks LSCS members’ scores',
    liveUrl: 'https://scoreboard.dlsu-lscs.org',
    repos: ['scoreboard-node-api'],
  },
  {
    slug: 'infrastructure',
    name: 'Infrastructure',
    stage: 'live',
    summary: 'Servers, CI/CD templates, monitoring, and backups',
    repos: ['lscs-infra'],
  },
];

const url = process.env.DATABASE_URL ?? '';
assertLocal(url);
const file = new URL('../../data/github-snapshot.json', import.meta.url);
const text = await readFile(file, 'utf8').catch(() => {
  throw new Error('There is no snapshot yet. Run "npm run snapshot" first.');
});
const data = snapshot.parse(JSON.parse(text));
const { db, pool } = connect(url);

const logins = new Map(
  [
    data.takenBy,
    ...data.repos.flatMap((repo) => [
      ...repo.issues.flatMap((i) => i.assignees),
      ...repo.pullRequests.flatMap((p) => (p.bot ? [] : [p.author, ...p.reviewers])),
    ]),
  ].map((login) => [login.toLowerCase(), login]),
);

await db.transaction(async (tx) => {
  await tx.execute(
    sql`truncate officer_years, people, projects, sprints, "user", verification, webhook_deliveries, sync_runs cascade`,
  );
  // Placeholders: GitHub doesn't know LSCS's calendar.
  const [year] = await tx
    .insert(t.officerYears)
    .values({ name: '41st LSCS', startsOn: '2026-10-01', endsOn: '2027-09-30' })
    .returning();
  if (!year) throw new Error('Nothing was created.');
  await tx.insert(t.terms).values({
    officerYearId: year.id,
    name: 'Placeholder term',
    startsOn: '2026-10-01',
    endsOn: '2027-09-30',
  });

  // GitHub usernames only. These addresses can't receive mail or sign in with Google.
  const people = await tx
    .insert(t.people)
    .values(
      [...logins].map(([key, login]) => ({ email: `${key}@github.invalid`, fullName: login })),
    )
    .returning();
  const idOf = new Map(people.map((p) => [p.fullName.toLowerCase(), p.id]));
  await tx
    .insert(t.linkedAccounts)
    .values([...idOf].map(([githubLogin, personId]) => ({ personId, githubLogin })));
  const you = idOf.get(data.takenBy.toLowerCase());
  if (!you) throw new Error('Nothing was created.');
  await tx
    .insert(t.roleGrants)
    .values({ personId: you, officerYearId: year.id, role: 'division_head' });

  for (const { repos: names, ...values } of PROJECTS) {
    const [project] = await tx.insert(t.projects).values(values).returning();
    if (!project) continue;
    const found = data.repos.filter((r) => names.includes(r.fullName.split('/')[1] ?? ''));
    for (const repo of found) {
      await tx
        .insert(t.repos)
        .values({ id: repo.id, fullName: repo.fullName, projectId: project.id });
      if (repo.issues.length > 0) {
        await tx.insert(t.issues).values(
          repo.issues.map((i) => ({
            id: i.id,
            number: i.number,
            title: i.title,
            url: i.url,
            open: i.open,
            closedAt: i.closedAt,
            dropped: i.dropped,
            assigneeLogins: i.assignees,
            updatedAt: i.updatedAt,
            repoId: repo.id,
          })),
        );
      }
      if (repo.pullRequests.length > 0) {
        await tx.insert(t.pullRequests).values(
          repo.pullRequests.map(({ author, reviewers, createdAt, ...pr }) => ({
            ...pr,
            repoId: repo.id,
            state: 'open' as const,
            authorLogin: author,
            reviewerLogins: reviewers,
            readyAt: createdAt,
          })),
        );
      }
    }
    for (const { title, issues } of groupStories(found.flatMap((r) => r.issues))) {
      const closed = issues.every((i) => !i.open);
      const owner = issues.flatMap((i) => i.assignees)[0];
      const doneAt = issues.map((i) => i.closedAt).sort((a, b) => Number(b) - Number(a))[0] ?? null;
      const [deliverable] = await tx
        .insert(t.deliverables)
        .values({
          projectId: project.id,
          title,
          ownerId: owner ? idOf.get(owner.toLowerCase()) : null,
          headId: you,
          createdById: you,
          dueOn: issues.find((i) => i.dueOn)?.dueOn ?? null,
          ...(closed && doneAt && { progress: 'done' as const, doneAt }),
        })
        .returning({ id: t.deliverables.id });
      for (const issue of issues) {
        await tx
          .update(t.issues)
          .set({ deliverableId: deliverable?.id ?? null })
          .where(sql`${t.issues.id} = ${issue.id}`);
      }
    }
  }
  await tx.insert(t.syncRuns).values({
    source: 'github',
    startedAt: data.takenAt,
    finishedAt: data.takenAt,
    ok: true,
    message: 'One-time snapshot',
  });
});
await pool.end();
console.log(
  `Real data from ${data.takenAt.toLocaleString('en-PH', { timeZone: 'Asia/Manila' })} is ready. You're the division head, ${data.takenBy}.`,
);
