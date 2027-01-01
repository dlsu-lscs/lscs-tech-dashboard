import { afterAll, beforeEach, expect, test } from 'vitest';
import { LSCS_PROJECTS } from '../src/db/lscs-projects.ts';
import * as t from '../src/db/schema.ts';
import { importFromGithub } from '../src/features/projects/import.ts';
import { conflict } from '../src/http/errors.ts';
import type { Github } from '../src/integrations/github.ts';
import { at, close, db, reset, type World } from './world.ts';

let world: World;
beforeEach(async () => {
  world = await reset();
});
afterAll(close);

const now = at('01-18');
const ALL_REPOS = LSCS_PROJECTS.flatMap((p) => p.repos);

/** A made-up GitHub. Repos it "can't see" are refused, like a repo the app isn't installed on. */
function fakeGithub(hidden: string[] = []) {
  let ids = 0;
  const reads: Date[] = [];
  const github: Github = {
    verify: async () => false,
    readClosings: async () => {},
    addRepo: async (tx, fullName, projectId) => {
      if (hidden.some((name) => fullName.endsWith(`/${name}`))) {
        throw conflict('The GitHub App can’t see that repo. Ask an org owner to add it.');
      }
      ids += 1;
      await tx.insert(t.repos).values({ id: 1000 + ids, fullName, projectId });
    },
    catchUp: async (tx, since) => {
      reads.push(since);
      const align = await tx.query.repos.findFirst({
        where: (r, { eq }) => eq(r.fullName, 'dlsu-lscs/lscs-align'),
      });
      if (!align) return '';
      const issue = (id: number, title: string, over = {}) => ({
        id,
        repoId: align.id,
        number: id,
        title,
        url: `https://github.com/dlsu-lscs/lscs-align/issues/${id}`,
        open: true,
        updatedAt: now,
        ...over,
      });
      await tx
        .insert(t.issues)
        .values([
          issue(1, '[US-01] Create event details', { assigneeLogins: ['Ana-GH'] }),
          issue(2, '[US-02] Configure event schedule', {
            open: false,
            closedAt: at('01-10'),
          }),
          issue(3, '[US-03] Dropped idea', { open: false, closedAt: at('01-11'), dropped: true }),
          // The same story in another repo, finished later. As text, "Fri Jan 15" sorts first.
          issue(5, '[US-02] Configure event schedule', { open: false, closedAt: at('01-15') }),
          // Finished apart from a part that was dropped.
          issue(6, '[US-04] Invite people', { open: false, closedAt: at('01-12') }),
          issue(7, '[US-04] Invite people', { open: false, closedAt: at('01-13'), dropped: true }),
          issue(4, '[BACKEND] Not a story'),
        ])
        .onConflictDoNothing();
      return '';
    },
  };
  return { github, reads };
}

test('adds every project, connects their repos, and reads all of GitHub once', async () => {
  const { github, reads } = fakeGithub(['lscs-infra']);
  const result = await importFromGithub(db, github, { now });
  expect(result.projectsAdded).toHaveLength(LSCS_PROJECTS.length);
  expect(result.reposConnected).toHaveLength(ALL_REPOS.length - 1);
  expect(result.reposSkipped).toEqual([
    { repo: 'dlsu-lscs/lscs-infra', reason: expect.stringContaining('can’t see that repo') },
  ]);
  expect(reads).toEqual([new Date(0)]);
  expect(await db.query.syncRuns.findMany()).toMatchObject([{ source: 'github', ok: true }]);
  const align = await db.query.projects.findFirst({ where: (p, { eq }) => eq(p.slug, 'align') });
  expect(align).toMatchObject({ name: 'Align', stage: 'active' });
  // Without --stories, stories wait on the project page for a lead to add them.
  expect(await db.query.deliverables.findMany()).toHaveLength(0);
});

test('running it again adds nothing twice, and keeps what people changed', async () => {
  const { github } = fakeGithub(['lscs-infra']);
  await importFromGithub(db, github, { now, stories: true });
  await db
    .update(t.projects)
    .set({ stage: 'paused', summary: 'Changed in the app' })
    .where((await import('drizzle-orm')).eq(t.projects.slug, 'align'));
  const again = await importFromGithub(db, github, { now, stories: true });
  expect(again).toMatchObject({ projectsAdded: [], reposConnected: [], storiesAdded: 0 });
  expect(again.reposSkipped).toHaveLength(1); // still not visible, still reported
  const align = await db.query.projects.findFirst({ where: (p, { eq }) => eq(p.slug, 'align') });
  expect(align).toMatchObject({ stage: 'paused', summary: 'Changed in the app' });
  // The project that already existed in the test world is untouched.
  expect(
    await db.query.projects.findFirst({ where: (p, { eq }) => eq(p.slug, 'vault') }),
  ).toBeDefined();
  expect(await db.query.repos.findMany()).toHaveLength(ALL_REPOS.length - 1);
  expect(await db.query.deliverables.findMany()).toHaveLength(3);
});

test('with --stories, stories become deliverables without dates, owned only by known people', async () => {
  await db.insert(t.linkedAccounts).values({ personId: world.ids.ana, githubLogin: 'ana-gh' });
  const result = await importFromGithub(db, fakeGithub().github, { now, stories: true });
  expect(result.storiesAdded).toBe(3);
  const made = await db.query.deliverables.findMany({ orderBy: t.deliverables.title });
  expect(made).toMatchObject([
    {
      title: 'Configure event schedule',
      ownerId: null,
      headId: world.ids.boss,
      dueOn: null,
      acceptance: 'pending',
      progress: 'done',
      doneAt: at('01-15'),
    },
    {
      title: 'Create event details',
      ownerId: world.ids.ana,
      dueOn: null,
      acceptance: 'pending',
      progress: 'on_track',
    },
    { title: 'Invite people', progress: 'done', doneAt: at('01-12') },
  ]);
  // Linked, so they don't also show up as new stories.
  const linked = await db.query.issues.findMany({ orderBy: t.issues.id });
  expect(linked.map((i) => Boolean(i.deliverableId))).toEqual([
    true,
    true,
    false,
    false,
    true,
    true,
    true,
  ]);
});

test('it needs an officer year, and a division head for stories', async () => {
  await db.delete(t.roleGrants);
  await expect(importFromGithub(db, fakeGithub().github, { now, stories: true })).rejects.toThrow(
    'division head',
  );
  expect(await db.query.projects.findMany()).toHaveLength(1); // nothing was added
  await (
    await import('./world.ts')
  ).db.execute((await import('drizzle-orm')).sql`truncate officer_years cascade`);
  await expect(importFromGithub(db, fakeGithub().github, { now })).rejects.toThrow('setup');
});
