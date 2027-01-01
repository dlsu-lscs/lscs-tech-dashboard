// Fills a local database with made-up people and work. Erases what was there.
import { sql } from 'drizzle-orm';
import { addDays, manilaDate, weekStart } from '../time.ts';
import { openFollowUps } from '../features/follow-ups/service.ts';
import { connect } from './client.ts';
import { assertLocal } from './dev-session.ts';
import * as t from './schema.ts';

const url = process.env.DATABASE_URL ?? '';
assertLocal(url);
const { db, pool } = connect(url);
const now = new Date();
const today = manilaDate(now);
const day = (offset: number) => addDays(today, offset);
const ago = (days: number) => new Date(now.getTime() - days * 86_400_000);
const one = <T>(rows: T[]): T => {
  const [first] = rows;
  if (!first) throw new Error('Nothing was created.');
  return first;
};

await db.execute(
  sql`truncate officer_years, people, projects, sprints, "user", verification, webhook_deliveries, sync_runs cascade`,
);
const year = one(
  await db
    .insert(t.officerYears)
    .values({ name: '41st LSCS', startsOn: day(-90), endsOn: day(270) })
    .returning(),
);
await db
  .insert(t.terms)
  .values({ officerYearId: year.id, name: 'This term', startsOn: day(-60), endsOn: day(60) });

const PEOPLE = {
  boss: 'Billie Santos',
  head: 'Harper Reyes',
  lead: 'Lane Cruz',
  lead2: 'Logan Tan',
  lead3: 'Lee Garcia',
  tech: 'Taylor Ong',
  ana: 'Ari Mendoza',
  ben: 'Bo Lim',
  cara: 'Charlie Ramos',
  admin: 'Addison Uy',
} as const;
type Key = keyof typeof PEOPLE;
const ids = {} as Record<Key, string>;
for (const [key, fullName] of Object.entries(PEOPLE) as [Key, string][]) {
  const person = one(
    await db
      .insert(t.people)
      .values({ email: `${key}@dlsu.edu.ph`, fullName })
      .returning(),
  );
  ids[key] = person.id;
  await db.insert(t.positions).values({
    personId: person.id,
    officerYearId: year.id,
    positionCode: key === 'head' ? 'VP' : key === 'boss' ? 'EVP' : 'MEM',
    committeeCode: key === 'boss' ? 'CORE' : 'SI',
    committeeName: key === 'boss' ? 'Technology' : 'Systems and Infrastructure',
  });
}
await db.insert(t.roleGrants).values([
  { personId: ids.boss, officerYearId: year.id, role: 'division_head' },
  { personId: ids.head, officerYearId: year.id, role: 'head' },
  { personId: ids.admin, officerYearId: year.id, role: 'admin' },
]);

const team = async (name: string, leadId: string, members: string[], currentWork?: string) => {
  const row = one(
    await db.insert(t.teams).values({ officerYearId: year.id, name, currentWork }).returning(),
  );
  await db.insert(t.teamMembers).values(
    [leadId, ...members].map((personId) => ({
      teamId: row.id,
      personId,
      isLead: personId === leadId,
    })),
  );
  return row.id;
};
const teams = [
  await team('Team 1', ids.lead, [ids.tech, ids.ana, ids.ben]),
  await team('Team 2', ids.lead2, [ids.cara]),
  await team('Team 3', ids.lead3, [], 'Supports live systems'),
];
const project = async (
  slug: string,
  name: string,
  stage: 'active' | 'paused' | 'live',
  summary: string,
  assigned?: [teamId: string | undefined, leadId: string, techLeadId: string],
) => {
  const row = one(
    await db
      .insert(t.projects)
      .values({ slug, name, stage, summary, createdAt: ago(80) })
      .returning(),
  );
  if (assigned?.[0]) {
    await db.insert(t.projectAssignments).values({
      projectId: row.id,
      officerYearId: year.id,
      teamId: assigned[0],
      leadId: assigned[1],
      techLeadId: assigned[2],
      headId: ids.head,
    });
  }
  return row.id;
};
const study = await project(
  'study-hub',
  'Study Hub',
  'active',
  'Study resources by course (made-up sample)',
  [teams[0], ids.lead, ids.tech],
);
const checker = await project(
  'form-checker',
  'Form Checker',
  'active',
  'Checks documents before they’re submitted (made-up sample)',
  [teams[1], ids.lead2, ids.lead2],
);
await project('campus-map', 'Campus Map', 'paused', 'Paused until next term (made-up sample)');
await project('club-site', 'Club Site', 'live', 'A finished sample project');

const work = async (
  projectId: string,
  title: string,
  ownerId: string,
  due: number,
  extra: Partial<typeof t.deliverables.$inferInsert> = {},
  updatedAgo?: number,
) => {
  const row = one(
    await db
      .insert(t.deliverables)
      .values({
        projectId,
        title,
        ownerId,
        headId: ids.head,
        createdById: ids.lead,
        dueOn: day(due),
        originalDueOn: day(due),
        acceptance: 'accepted',
        acceptedAt: ago(20),
        ...extra,
      })
      .returning(),
  );
  if (updatedAgo !== undefined) {
    await db.insert(t.updates).values({
      deliverableId: row.id,
      authorId: ownerId,
      progress: 'on_track',
      note: 'Going well',
      createdAt: ago(updatedAgo),
    });
  }
  return row.id;
};
await work(study, 'Students can sign in', ids.ana, -2);
const blocked = await work(study, 'Students can browse courses', ids.ben, 9, {}, 1);
await db.insert(t.blockers).values({
  deliverableId: blocked,
  reason: 'Waiting for the official course list',
  openedById: ids.ben,
});
await work(study, 'Students can open a resource', ids.ana, 2, {}, 0);
await work(study, 'Students can search', ids.ana, 16, {
  acceptance: 'pending',
  acceptedAt: null,
  originalDueOn: null,
});
await work(checker, 'Officers can upload a form', ids.cara, 12, {}, 1);
await work(
  checker,
  'Officers see what’s missing',
  ids.cara,
  3,
  { progress: 'ready', readyAt: ago(1) },
  1,
);
await work(checker, 'Officers can sign in', ids.cara, -14, {
  progress: 'done',
  readyAt: ago(16),
  doneAt: ago(15),
});
await db.insert(t.repos).values([
  { id: 1, fullName: 'dlsu-lscs/sample-api', projectId: study },
  { id: 2, fullName: 'dlsu-lscs/sample-web', projectId: study },
  { id: 3, fullName: 'dlsu-lscs/sample-checker', projectId: checker },
]);
await db.insert(t.issues).values(
  [1, 2].map((n) => ({
    id: n,
    repoId: n,
    number: n,
    title: '[STORY] Students can report a problem',
    url: 'https://github.com/dlsu-lscs',
    open: true,
    updatedAt: now,
  })),
);
// One sprint that just ended and one that's running, with a bit of everything in them.
await db.insert(t.linkedAccounts).values([
  { personId: ids.ana, githubLogin: 'sample-ari' },
  { personId: ids.ben, githubLogin: 'sample-bo' },
]);
const issue = async (
  n: number,
  title: string,
  login: string | null,
  closedAgo?: number,
  repoId = 1,
) =>
  db.insert(t.issues).values({
    id: n,
    repoId,
    number: n,
    title,
    url: `https://github.com/dlsu-lscs/sample-api/issues/${n}`,
    open: closedAgo === undefined,
    closedAt: closedAgo === undefined ? null : ago(closedAgo),
    assigneeLogins: login ? [login] : [],
    updatedAt: now,
  });
await issue(11, 'Add the course list endpoint', 'sample-bo', 6);
await issue(12, 'Write the search endpoint', 'sample-ari', 1);
await issue(13, 'Limit uploads to 10 MB', 'sample-ari');
await issue(14, 'Handle expired sign-ins', null);
await issue(15, 'Cache the course list', 'sample-bo');
await issue(16, 'Log failed uploads', null);
await issue(17, '[STORY] Students can filter by course', 'sample-bo', 1);
await issue(21, 'Read the form’s title', null, 40, 3);
const sprint = {
  kind: 'board' as const,
  source: 'Tech sprints',
  url: 'https://github.com',
  shared: true,
};
await db.insert(t.sprints).values([
  {
    ...sprint,
    id: 'one',
    title: 'Sprint 1',
    startsOn: day(-16),
    endsOn: day(-3),
    firstEndsOn: day(-5),
  },
  {
    ...sprint,
    id: 'stopped',
    title: 'Upload sprint',
    source: 'Form Checker board',
    shared: false,
    startsOn: day(-50),
    endsOn: day(-37),
    firstEndsOn: day(-37),
  },
  {
    ...sprint,
    id: 'two',
    title: 'Sprint 2',
    startsOn: day(-2),
    endsOn: day(11),
    firstEndsOn: day(11),
  },
]);
await db.insert(t.sprintIssues).values([
  { sprintId: 'stopped', issueId: 21 },
  { sprintId: 'one', issueId: 11 },
  { sprintId: 'one', issueId: 12 },
  { sprintId: 'one', issueId: 13, leftAt: ago(1) },
  { sprintId: 'one', issueId: 14 },
  { sprintId: 'one', issueId: 15, leftAt: ago(8) },
  { sprintId: 'two', issueId: 13 },
  { sprintId: 'two', issueId: 15 },
  { sprintId: 'two', issueId: 16 },
  { sprintId: 'two', issueId: 17 },
]);
// Something merged to main that nobody has confirmed, and a launch date that moved once.
await db.insert(t.pullRequests).values({
  id: 1,
  repoId: 2,
  number: 30,
  title: 'feat: browse courses',
  url: 'https://github.com/dlsu-lscs',
  state: 'merged',
  draft: false,
  bot: false,
  authorLogin: 'sample-bo',
  baseBranch: 'main',
  readyAt: ago(5),
  firstReviewAt: ago(4),
  lastReviewAt: ago(4),
  mergedAt: ago(3),
  updatedAt: ago(3),
});
await db.insert(t.launchDates).values([
  { projectId: study, launchOn: day(14), setById: ids.lead, createdAt: ago(30) },
  {
    projectId: study,
    launchOn: day(28),
    reason: 'Search took longer than planned',
    setById: ids.head,
    createdAt: ago(6),
  },
]);
await db.insert(t.syncRuns).values({ source: 'github', startedAt: now, finishedAt: now, ok: true });
await openFollowUps(db, year.id, now);
await pool.end();
console.log(
  `Sample data is ready for the week of ${weekStart(today)}. Sign in with: npm run dev:session`,
);
console.log(`Other people: ${Object.keys(PEOPLE).join(', ')}`);
