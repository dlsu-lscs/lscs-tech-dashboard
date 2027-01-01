import { and, eq, inArray, isNull, lte, notInArray, sql } from 'drizzle-orm';
import type { Octokit } from 'octokit';
import { z } from 'zod';
import type { Database, Transaction } from '../db/client.ts';
import * as t from '../db/schema.ts';
import { addDays } from '../time.ts';

/** Saved with a sync that couldn't open project boards, so pages can say so. */
export const BOARDS_NOT_READ = 'Project boards couldn’t be read, so their sprints are missing.';

export const SHARED_BOARD_NOT_READ =
  'The shared sprint board couldn’t be found, or it has no Iteration field. Check GITHUB_SPRINT_BOARD, and that the GitHub App can read organization projects.';

/** Other milestones group work by feature, so only ones that call themselves a sprint count. */
export const isSprint = (title: string) => /\bsprints?\b/i.test(title);

const BOARD_FIELDS = `
  projectItems(first: 10) {
    nodes {
      project { title url }
      fieldValues(first: 30) {
        nodes {
          ... on ProjectV2ItemFieldIterationValue {
            iterationId title startDate duration
            field { ... on ProjectV2IterationField { id } }
          }
        }
      }
    }
  }`;
/** How an issue was last closed: by a person, a pull request, or a project board. */
const CLOSING = `
  timelineItems(last: 1, itemTypes: [CLOSED_EVENT]) {
    nodes { ... on ClosedEvent { actor { __typename login } closer { __typename } } }
  }`;
const query = (withBoards: boolean) => `
  query($owner: String!, $repo: String!, $after: String) {
    repository(owner: $owner, name: $repo) {
      issues(first: 50, after: $after) {
        pageInfo { hasNextPage endCursor }
        nodes {
          fullDatabaseId closedAt stateReason updatedAt
          assignees(first: 10) { nodes { login } }
          labels(first: 50) { nodes { name } }
          parent { fullDatabaseId }
          ${CLOSING}
          milestone { number title dueOn closedAt url }
          ${withBoards ? BOARD_FIELDS : ''}
        }
      }
    }
  }`;

const closing = z.object({
  closedAt: z.coerce.date().nullable(),
  timelineItems: z.object({
    nodes: z.array(
      z.object({
        actor: z.object({ __typename: z.string(), login: z.string() }).nullable(),
        closer: z.object({ __typename: z.string() }).nullable(),
      }),
    ),
  }),
});
/** A board that closes an issue when its card is moved isn't a person checking the work. */
function closedBy({ closedAt, timelineItems }: z.output<typeof closing>) {
  const event = timelineItems.nodes[0];
  if (!closedAt) return { closedVia: null, closedByLogin: null };
  const closer = event?.closer?.__typename;
  const closedVia =
    closer === 'PullRequest' || closer === 'Commit'
      ? ('pull_request' as const)
      : closer || (event?.actor && event.actor.__typename !== 'User')
        ? ('board' as const)
        : ('person' as const);
  return { closedVia, closedByLogin: event?.actor?.login ?? null };
}

const iteration = z.object({
  iterationId: z.string(),
  title: z.string(),
  startDate: z.iso.date(),
  duration: z.number().int().positive(),
  field: z.object({ id: z.string() }),
});
const issue = closing.extend({
  fullDatabaseId: z.coerce.number().int(),
  stateReason: z.string().nullable(),
  updatedAt: z.coerce.date(),
  assignees: z.object({ nodes: z.array(z.object({ login: z.string() })) }),
  labels: z.object({ nodes: z.array(z.object({ name: z.string() })) }).nullable(),
  parent: z.object({ fullDatabaseId: z.coerce.number().int() }).nullable(),
  milestone: z
    .object({
      number: z.number(),
      title: z.string(),
      dueOn: z.string().nullable(),
      closedAt: z.coerce.date().nullable(),
      url: z.url(),
    })
    .nullable(),
  projectItems: z
    .object({
      nodes: z.array(
        z.object({
          project: z.object({ title: z.string(), url: z.url() }),
          // Other kinds of fields come back empty.
          fieldValues: z.object({ nodes: z.array(z.union([iteration, z.strictObject({})])) }),
        }),
      ),
    })
    .optional(),
});
type Issue = z.output<typeof issue>;
const answer = z.object({
  repository: z.object({
    issues: z.object({
      pageInfo: z.object({ hasNextPage: z.boolean(), endCursor: z.string().nullable() }),
      nodes: z.array(issue),
    }),
  }),
});

async function read(octokit: Octokit, at: { owner: string; repo: string }, withBoards: boolean) {
  const issues: Issue[] = [];
  let after: string | null = null;
  do {
    const page = answer.parse(await octokit.graphql(query(withBoards), { ...at, after }));
    issues.push(...page.repository.issues.nodes);
    const { hasNextPage, endCursor } = page.repository.issues.pageInfo;
    after = hasNextPage ? endCursor : null;
  } while (after);
  return issues;
}

/** True when every reason GitHub gave for refusing is one of these. */
const refusedFor = (error: unknown, types: string[]) => {
  const { errors } = z
    .object({ errors: z.array(z.object({ type: z.string().optional() })).min(1) })
    .catch({ errors: [{}] })
    .parse(error);
  return errors.every((e) => e.type && types.includes(e.type));
};
/** GitHub refused only because we aren't allowed to see project boards. */
const notAllowed = (error: unknown) => refusedFor(error, ['INSUFFICIENT_SCOPES', 'FORBIDDEN']);

type NewSprint = typeof t.sprints.$inferInsert;
function sprintsOf(i: Issue, repo: { id: number; fullName: string }): NewSprint[] {
  const found: NewSprint[] = [];
  if (i.milestone && isSprint(i.milestone.title)) {
    const { number, title, dueOn, closedAt, url } = i.milestone;
    found.push({
      id: `milestone:${repo.id}:${number}`,
      kind: 'milestone',
      title,
      source: repo.fullName.split('/')[1] ?? repo.fullName,
      url,
      startsOn: null,
      endsOn: dueOn?.slice(0, 10) ?? null, // GitHub keeps a date here, with a time that means nothing.
      closedAt,
    });
  }
  for (const { project, fieldValues } of i.projectItems?.nodes ?? []) {
    for (const value of fieldValues.nodes) {
      if (!('iterationId' in value)) continue;
      found.push({
        id: `board:${value.field.id}:${value.iterationId}`,
        kind: 'board',
        title: value.title,
        source: project.title,
        url: project.url,
        startsOn: value.startDate,
        endsOn: addDays(value.startDate, value.duration - 1),
        closedAt: null,
      });
    }
  }
  return found;
}

const saveSprint = (tx: Transaction, sprint: NewSprint) =>
  tx
    .insert(t.sprints)
    .values({ ...sprint, firstEndsOn: sprint.endsOn })
    .onConflictDoUpdate({
      target: t.sprints.id,
      set: {
        ...sprint,
        firstEndsOn: sql`coalesce(${t.sprints.firstEndsOn}, excluded.first_ends_on)`,
      },
    });

async function save(
  db: Database,
  repo: { id: number; fullName: string },
  issues: Issue[],
  kinds: ('board' | 'milestone')[],
  now: Date,
) {
  await db.transaction(async (tx) => {
    const known = new Set(
      (await tx.select({ id: t.issues.id }).from(t.issues).where(eq(t.issues.repoId, repo.id))).map(
        (row) => row.id,
      ),
    );
    const sprints = new Map<string, NewSprint>();
    const current = new Set<string>();
    for (const i of issues) {
      if (!known.has(i.fullDatabaseId)) continue; // Opened a moment ago. The next sync has it.
      await tx
        .update(t.issues)
        .set({
          assigneeLogins: i.assignees.nodes.map((a) => a.login),
          closedAt: i.closedAt,
          dropped: i.stateReason === 'NOT_PLANNED' || i.stateReason === 'DUPLICATE',
          labels: i.labels?.nodes.map((l) => l.name) ?? [],
          parentId: i.parent?.fullDatabaseId ?? null,
          ...closedBy(i),
        })
        .where(and(eq(t.issues.id, i.fullDatabaseId), lte(t.issues.updatedAt, i.updatedAt)));
      for (const sprint of sprintsOf(i, repo)) {
        sprints.set(sprint.id, sprint);
        current.add(`${sprint.id} ${i.fullDatabaseId}`);
      }
    }
    for (const sprint of sprints.values()) await saveSprint(tx, sprint);
    for (const key of current) {
      const [sprintId = '', issueId = ''] = key.split(' ');
      await tx
        .insert(t.sprintIssues)
        .values({ sprintId, issueId: Number(issueId), addedAt: now })
        .onConflictDoUpdate({
          target: [t.sprintIssues.sprintId, t.sprintIssues.issueId],
          set: { leftAt: null },
        });
    }
    // Only for the kinds that were read. Not seeing a board doesn't mean its issues left.
    const before = await tx
      .select({ sprintId: t.sprintIssues.sprintId, issueId: t.sprintIssues.issueId })
      .from(t.sprintIssues)
      .innerJoin(t.sprints, eq(t.sprints.id, t.sprintIssues.sprintId))
      .innerJoin(t.issues, eq(t.issues.id, t.sprintIssues.issueId))
      .where(
        and(
          eq(t.issues.repoId, repo.id),
          inArray(t.sprints.kind, kinds),
          isNull(t.sprintIssues.leftAt),
        ),
      );
    for (const { sprintId, issueId } of before) {
      if (current.has(`${sprintId} ${issueId}`)) continue;
      await tx
        .update(t.sprintIssues)
        .set({ leftAt: now })
        .where(and(eq(t.sprintIssues.sprintId, sprintId), eq(t.sprintIssues.issueId, issueId)));
    }
  });
}

const oneClosing = z.object({ repository: z.object({ issue: closing }) });

/** Saves how one issue was closed, if it's still the same closing we know about. */
export async function readClosing(
  db: Database,
  octokit: Octokit,
  at: { owner: string; repo: string; number: number },
  issueId: number,
) {
  const found = oneClosing.parse(
    await octokit.graphql(
      `query($owner: String!, $repo: String!, $number: Int!) {
        repository(owner: $owner, name: $repo) { issue(number: $number) { closedAt ${CLOSING} } }
      }`,
      at,
    ),
  ).repository.issue;
  if (!found.closedAt) return; // Opened again since. Its event is on the way.
  await db
    .update(t.issues)
    .set(closedBy(found))
    .where(and(eq(t.issues.id, issueId), eq(t.issues.closedAt, found.closedAt)));
}

/** Copies which sprints a repo's issues are in. Returns whether project boards could be read. */
export async function syncSprints(
  db: Database,
  octokit: Octokit,
  at: { owner: string; repo: string },
  repo: { id: number; fullName: string },
  now = new Date(),
): Promise<boolean> {
  try {
    await save(db, repo, await read(octokit, at, true), ['board', 'milestone'], now);
    return true;
  } catch (error) {
    if (!notAllowed(error)) throw error;
    await save(db, repo, await read(octokit, at, false), ['milestone'], now);
    return false;
  }
}

const iterations = z.array(
  z.object({
    id: z.string(),
    title: z.string(),
    startDate: z.iso.date(),
    duration: z.number().int().positive(),
  }),
);
const boardAnswer = z.object({
  organization: z.object({
    projectV2: z.object({
      title: z.string(),
      url: z.url(),
      fields: z.object({
        nodes: z.array(
          z.union([
            z.object({
              id: z.string(),
              configuration: z.object({ iterations, completedIterations: iterations }),
            }),
            z.strictObject({}), // Other kinds of fields come back empty.
          ]),
        ),
      }),
    }),
  }),
});

/**
 * Copies the sprints every team shares, including ones no issue is in yet. Returns a note if the
 * board couldn't be read, and then what we had stays.
 */
export async function syncSharedSprints(
  db: Database,
  octokit: Octokit,
  at: { org: string; number: number },
): Promise<string> {
  let board;
  try {
    const answered = await octokit.graphql(
      `query($org: String!, $number: Int!) {
        organization(login: $org) {
          projectV2(number: $number) {
            title url
            fields(first: 50) {
              nodes {
                ... on ProjectV2IterationField {
                  id
                  configuration {
                    iterations { id title startDate duration }
                    completedIterations { id title startDate duration }
                  }
                }
              }
            }
          }
        }
      }`,
      at,
    );
    board = boardAnswer.parse(answered).organization.projectV2;
  } catch (error) {
    if (notAllowed(error)) return BOARDS_NOT_READ;
    if (refusedFor(error, ['NOT_FOUND'])) return SHARED_BOARD_NOT_READ;
    throw error;
  }
  const field = board.fields.nodes.find((f) => 'id' in f);
  if (!field || !('id' in field)) return SHARED_BOARD_NOT_READ;
  const { configuration } = field;
  const found = [...configuration.completedIterations, ...configuration.iterations].map(
    (i): NewSprint & { id: string } => ({
      id: `board:${field.id}:${i.id}`,
      kind: 'board',
      title: i.title,
      source: board.title,
      url: board.url,
      startsOn: i.startDate,
      endsOn: addDays(i.startDate, i.duration - 1),
      closedAt: null,
      shared: true,
    }),
  );
  await db.transaction(async (tx) => {
    for (const sprint of found) await saveSprint(tx, sprint);
    const ids = found.map((s) => s.id);
    await tx
      .update(t.sprints)
      .set({ shared: false })
      .where(and(eq(t.sprints.shared, true), notInArray(t.sprints.id, ids)));
  });
  return '';
}
