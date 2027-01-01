import { and, asc, desc, eq, gte, isNotNull, isNull, lt, sql } from 'drizzle-orm';
import { App, Octokit } from 'octokit';
import { z } from 'zod';
import type { Config } from '../config.ts';
import type { Database, Db } from '../db/client.ts';
import * as t from '../db/schema.ts';
import { conflict } from '../http/errors.ts';
import { BOARDS_NOT_READ, syncSharedSprints, readClosing, syncSprints } from './github-sprints.ts';
import { withTimeout, type Fetch } from './http.ts';

const user = z.object({ login: z.string(), type: z.string() });
const repository = z.object({ id: z.number(), full_name: z.string() });
const issue = z.object({
  id: z.number(),
  number: z.number(),
  title: z.string(),
  html_url: z.url(),
  state: z.enum(['open', 'closed']),
  state_reason: z.string().nullish(),
  closed_at: z.string().nullish(),
  assignees: z.array(z.object({ login: z.string() })).nullish(),
  labels: z.array(z.union([z.string(), z.object({ name: z.string().nullish() })])).nullish(),
  updated_at: z.string(),
  pull_request: z.unknown().optional(),
});
const pull = z.object({
  id: z.number(),
  number: z.number(),
  title: z.string(),
  html_url: z.url(),
  state: z.enum(['open', 'closed']),
  merged_at: z.string().nullable(),
  draft: z.boolean().optional(),
  body: z.string().nullable(),
  created_at: z.string(),
  updated_at: z.string(),
  base: z.object({ ref: z.string() }),
  user: user.nullable(),
  requested_reviewers: z.array(z.object({ login: z.string() })).nullish(),
});
const review = z.object({ submitted_at: z.string().nullish(), user: user.nullable() });
const webhook = {
  issues: z.object({ action: z.string(), issue, repository }),
  pull_request: z.object({ action: z.string(), pull_request: pull, repository }),
  pull_request_review: z.object({
    action: z.string(),
    review,
    pull_request: z.object({ id: z.number() }),
    repository,
  }),
};

/** Finds "closes #12" and similar in a pull request's description. */
export function closedIssues(body: string | null): number[] {
  const matches = (body ?? '').matchAll(
    /\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?|refs?|part of):?\s+\\?#(\d{1,9})\b/gi,
  );
  return [...new Set([...matches].map((m) => Number(m[1])))];
}

const HOUR = 3_600_000;

// Events can arrive out of order, so older ones never overwrite newer data.
async function saveIssue(db: Db, repoId: number, i: z.output<typeof issue>) {
  const values = {
    repoId,
    number: i.number,
    title: i.title,
    url: i.html_url,
    open: i.state === 'open',
    closedAt: i.closed_at ? new Date(i.closed_at) : null,
    dropped: i.state_reason === 'not_planned' || i.state_reason === 'duplicate',
    assigneeLogins: i.assignees?.map((a) => a.login) ?? [],
    labels: i.labels?.flatMap((l) => (typeof l === 'string' ? l : l.name) ?? []) ?? [],
    updatedAt: new Date(i.updated_at),
  };
  // How it was closed isn't in this data. What we know is kept only for the same closing.
  const ifSameClosing = (column: unknown) =>
    sql`case when ${t.issues.closedAt} is not distinct from excluded.closed_at then ${column} end`;
  await db
    .insert(t.issues)
    .values({ id: i.id, ...values })
    .onConflictDoUpdate({
      target: t.issues.id,
      set: {
        ...values,
        closedVia: ifSameClosing(t.issues.closedVia),
        closedByLogin: ifSameClosing(t.issues.closedByLogin),
      },
      setWhere: sql`${t.issues.updatedAt} <= excluded.updated_at`,
    });
}

async function savePull(db: Db, repoId: number, p: z.output<typeof pull>, becameReadyAt?: Date) {
  const values = {
    repoId,
    number: p.number,
    title: p.title,
    url: p.html_url,
    state: p.merged_at ? ('merged' as const) : p.state,
    draft: p.draft ?? false,
    bot: p.user?.type === 'Bot',
    authorLogin: p.user?.login ?? 'ghost',
    reviewerLogins: p.requested_reviewers?.map((r) => r.login) ?? [],
    closesIssues: closedIssues(p.body),
    baseBranch: p.base.ref,
    mergedAt: p.merged_at ? new Date(p.merged_at) : null,
    updatedAt: new Date(p.updated_at),
  };
  await db
    .insert(t.pullRequests)
    .values({ id: p.id, ...values, readyAt: becameReadyAt ?? new Date(p.created_at) })
    .onConflictDoUpdate({
      target: t.pullRequests.id,
      set: { ...values, ...(becameReadyAt && { readyAt: becameReadyAt }) },
      setWhere: sql`${t.pullRequests.updatedAt} <= excluded.updated_at`,
    });
}

/** Counts reviews from someone other than the author. Bots don't count. */
async function saveReview(db: Db, pullId: number, r: z.output<typeof review>) {
  if (!r.submitted_at || !r.user || r.user.type === 'Bot') return;
  const at = sql`${new Date(r.submitted_at).toISOString()}::timestamptz`;
  await db
    .update(t.pullRequests)
    .set({
      // Both of these skip a date that's still empty.
      firstReviewAt: sql`least(${t.pullRequests.firstReviewAt}, ${at})`,
      lastReviewAt: sql`greatest(${t.pullRequests.lastReviewAt}, ${at})`,
    })
    .where(
      and(
        eq(t.pullRequests.id, pullId),
        sql`lower(${t.pullRequests.authorLogin}) <> lower(${r.user.login})`,
      ),
    );
}

export function createGithub(config: Config, fetchFn: Fetch = fetch) {
  const app = new App({
    appId: config.GITHUB_APP_ID,
    privateKey: config.GITHUB_APP_PRIVATE_KEY,
    webhooks: { secret: config.GITHUB_WEBHOOK_SECRET },
    // Covers every call the app makes, including the ones that fetch its access tokens.
    Octokit: Octokit.defaults({ request: { fetch: withTimeout(fetchFn) } }),
  });
  const forRepo = async (fullName: string) => {
    const [owner = '', repo = ''] = fullName.split('/');
    const { data } = await app.octokit.request('GET /repos/{owner}/{repo}/installation', {
      owner,
      repo,
    });
    const octokit = await app.getInstallationOctokit(data.id);
    return { octokit, at: { owner, repo } };
  };
  return {
    verify: (payload: string, signature: string) => app.webhooks.verify(payload, signature),

    async addRepo(db: Db, fullName: string, projectId: string) {
      const data = await forRepo(fullName)
        .then(
          async ({ octokit, at }) => (await octokit.request('GET /repos/{owner}/{repo}', at)).data,
        )
        .then((found) => repository.parse(found))
        .catch(async (error: unknown) => {
          // GitHub answers a wrong App ID with "not found" too, so check the app itself first.
          const appWorks =
            !hasStatus(error) ||
            (await app.octokit.request('GET /app').then(
              () => true,
              () => false,
            ));
          throw conflict(appWorks ? whyNot(error) : APP_REFUSED);
        });
      await db
        .insert(t.repos)
        .values({ id: data.id, fullName: data.full_name, projectId })
        .onConflictDoUpdate({ target: t.repos.id, set: { fullName: data.full_name, projectId } });
    },

    catchUp: (db: Database, since: Date) => catchUp(db, since, forRepo, config.GITHUB_SPRINT_BOARD),
    readClosings: (db: Database, now: Date) => readClosings(db, now, forRepo),
  };
}
export type Github = ReturnType<typeof createGithub>;

/**
 * Why a repo couldn't be connected, in words an admin can act on. GitHub's own message is never
 * passed on, and nothing secret is in these.
 */
const APP_REFUSED = 'GitHub refused the app. Check GITHUB_APP_ID and GITHUB_APP_PRIVATE_KEY.';
const hasStatus = (error: unknown) => typeof (error as { status?: unknown }).status === 'number';

export function whyNot(error: unknown): string {
  if (error instanceof z.ZodError) return 'GitHub’s answer wasn’t what the dashboard expected.';
  const status = (error as { status?: unknown }).status;
  if (typeof status !== 'number') {
    // Signing in as the app fails before anything is sent when the key can't be read.
    return 'The GitHub App’s private key can’t be used. Check GITHUB_APP_PRIVATE_KEY.';
  }
  if (status === 401) return APP_REFUSED;
  if (status === 403)
    return 'The GitHub App isn’t allowed to read that repo. Check its permissions.';
  if (status === 404) {
    return 'The GitHub App isn’t installed on that repo, or the repo doesn’t exist. Check the name, then ask an org owner to add the repo to the app.';
  }
  return `GitHub didn’t answer properly (${status}). Try again later.`;
}

/** Used while the GitHub integration is off. Nothing is read, and no event is accepted. */
export const githubOff: Github = {
  verify: async () => false,
  addRepo: async () => {
    throw conflict('GitHub isn’t connected yet. Turn on the GitHub integration first.');
  },
  catchUp: async () => {
    throw new Error('GitHub isn’t connected');
  },
  readClosings: async () => {},
};

type ForRepo = (
  fullName: string,
) => Promise<{ octokit: Octokit; at: { owner: string; repo: string } }>;

/**
 * Fetches what changed since a time, to catch anything a webhook missed, and every sprint.
 * Only ever reads. Returns a note for the sync's record if something couldn't be read.
 */
async function catchUp(
  db: Database,
  since: Date,
  forRepo: ForRepo,
  sprintBoard: number | null,
): Promise<string> {
  let readBoards = true;
  const repos = await db.query.repos.findMany({ orderBy: asc(t.repos.fullName) });
  for (const repo of repos) {
    const startedAt = new Date();
    // A repo read for the first time, such as one just connected, gets its whole history.
    // Otherwise only what changed, with an hour's overlap in case something changed mid-read.
    const from = repo.syncedAt && Math.min(since.getTime(), repo.syncedAt.getTime() - HOUR);
    // Leaving the date out is the only way to ask for everything. GitHub answers a date
    // as early as 1970 with nothing at all.
    const { octokit, at } = await forRepo(repo.fullName);
    const changed = await octokit.paginate('GET /repos/{owner}/{repo}/issues', {
      ...at,
      state: 'all',
      ...(from && from > 0 && { since: new Date(from).toISOString() }),
      per_page: 100,
    });
    for (const raw of changed) {
      const item = issue.parse(raw);
      if (!item.pull_request) {
        await saveIssue(db, repo.id, item);
        continue;
      }
      const args = { ...at, pull_number: item.number };
      const { data } = await octokit.request('GET /repos/{owner}/{repo}/pulls/{pull_number}', args);
      const found = pull.parse(data);
      await savePull(db, repo.id, found);
      const reviews = await octokit.paginate(
        'GET /repos/{owner}/{repo}/pulls/{pull_number}/reviews',
        { ...args, per_page: 100 },
      );
      for (const r of reviews) await saveReview(db, found.id, review.parse(r));
    }
    if (!(await syncSprints(db, octokit, at, repo))) readBoards = false;
    // Only after the whole repo was read, so a failed read is tried in full again next time.
    await db.update(t.repos).set({ syncedAt: startedAt }).where(eq(t.repos.id, repo.id));
  }
  const note = await readSharedSprints(db, repos[0]?.fullName, forRepo, sprintBoard);
  return readBoards ? note : BOARDS_NOT_READ;
}

/** The board belongs to the whole organization, so access through any one repo is enough. */
async function readSharedSprints(
  db: Database,
  anyRepo: string | undefined,
  forRepo: ForRepo,
  number: number | null,
) {
  if (!number) {
    await db.update(t.sprints).set({ shared: false }).where(eq(t.sprints.shared, true));
    return '';
  }
  if (!anyRepo) return '';
  const { octokit, at } = await forRepo(anyRepo);
  return syncSharedSprints(db, octokit, { org: at.owner, number });
}

/**
 * Asks GitHub how recently closed stories were closed, because its events don't say. The hourly
 * check covers any that are older.
 */
async function readClosings(db: Database, now: Date, forRepo: ForRepo) {
  const unknown = await db
    .select({ id: t.issues.id, number: t.issues.number, repo: t.repos.fullName })
    .from(t.issues)
    .innerJoin(t.repos, eq(t.repos.id, t.issues.repoId))
    .where(
      and(
        isNotNull(t.issues.deliverableId),
        isNull(t.issues.closedVia),
        gte(t.issues.closedAt, new Date(now.getTime() - 2 * HOUR)),
      ),
    )
    .limit(50);
  for (const { id, number, repo } of unknown) {
    const { octokit, at } = await forRepo(repo);
    await readClosing(db, octokit, { ...at, number }, id);
  }
}

/** For local use, with someone's own GitHub login instead of the LSCS app. */
export function catchUpAsUser(
  db: Database,
  since: Date,
  token: string,
  fetchFn: Fetch = fetch,
  sprintBoard: number | null = null,
) {
  const octokit = new Octokit({ auth: token, request: { fetch: withTimeout(fetchFn) } });
  const forRepo: ForRepo = async (fullName) => {
    const [owner = '', repo = ''] = fullName.split('/');
    return { octokit, at: { owner, repo } };
  };
  return catchUp(db, since, forRepo, sprintBoard);
}

/** Saves an event so GitHub gets an answer right away. It's processed afterward. */
export async function saveDelivery(db: Db, id: string, event: string, payload: unknown) {
  if (!(event in webhook)) return;
  await db.insert(t.webhookDeliveries).values({ id, event, payload }).onConflictDoNothing();
}

export async function processDeliveries(db: Database, now: Date) {
  const waiting = await db
    .select()
    .from(t.webhookDeliveries)
    .where(and(isNull(t.webhookDeliveries.processedAt), lt(t.webhookDeliveries.attempts, 5)))
    .orderBy(asc(t.webhookDeliveries.receivedAt))
    .limit(200);
  for (const delivery of waiting) {
    try {
      await db.transaction(async (tx) => {
        await processEvent(tx, delivery.event, delivery.payload, delivery.receivedAt);
        // The copy has been read, so the payload, which can hold personal data, isn't kept.
        await tx
          .update(t.webhookDeliveries)
          .set({ processedAt: now, payload: {}, error: null })
          .where(eq(t.webhookDeliveries.id, delivery.id));
      });
    } catch (error) {
      await db
        .update(t.webhookDeliveries)
        .set({
          attempts: delivery.attempts + 1,
          error: error instanceof z.ZodError ? 'Unexpected data from GitHub' : 'Could not be saved',
        })
        .where(eq(t.webhookDeliveries.id, delivery.id));
    }
  }
}

async function processEvent(db: Db, event: string, payload: unknown, receivedAt: Date) {
  const known = async (id: number) =>
    (await db.query.repos.findFirst({ where: eq(t.repos.id, id) })) !== undefined;
  if (event === 'issues') {
    const data = webhook.issues.parse(payload);
    if (!(await known(data.repository.id))) return;
    if (data.action === 'deleted' || data.action === 'transferred') {
      await db.delete(t.issues).where(eq(t.issues.id, data.issue.id));
    } else {
      await saveIssue(db, data.repository.id, data.issue);
    }
  } else if (event === 'pull_request') {
    const data = webhook.pull_request.parse(payload);
    if (!(await known(data.repository.id))) return;
    const ready = data.action === 'ready_for_review' ? receivedAt : undefined;
    await savePull(db, data.repository.id, data.pull_request, ready);
  } else if (event === 'pull_request_review') {
    const data = webhook.pull_request_review.parse(payload);
    if (data.action === 'submitted') await saveReview(db, data.pull_request.id, data.review);
  }
}

export async function lastSuccess(db: Db, source: 'core' | 'github') {
  return db.query.syncRuns.findFirst({
    where: and(eq(t.syncRuns.source, source), eq(t.syncRuns.ok, true)),
    orderBy: desc(t.syncRuns.startedAt),
  });
}
