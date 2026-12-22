// Copies real issues and pull requests from LSCS's public repos into one local file.
// Uses your own "gh" login, reads only, and never touches private repos.
import { execFile } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { promisify } from 'node:util';

const run = promisify(execFile);
const FILE = new URL('../apps/api/data/github-snapshot.json', import.meta.url);
const REPOS = [
  'ccs-vault-api',
  'ccs-vault-web',
  'checkrepublic-api',
  'checkrepublic-web',
  'lscs-align',
  'lscs-mls-api',
  'lscs-mls-web',
  'archerbytes',
  'pana-tools-web',
  'pana-tools-api',
  'dlsu-lscs-website',
  'lscs-core',
  'lscs-cms',
  'lscs-links',
  'lscs-links-web',
  'scoreboard-node-api',
  'lscs-infra',
];

const query = `query($name: String!, $issues: String, $pulls: String) {
  repository(owner: "dlsu-lscs", name: $name) {
    databaseId isPrivate nameWithOwner
    issues(first: 100, after: $issues) {
      pageInfo { hasNextPage endCursor }
      nodes { fullDatabaseId number title url state stateReason closedAt updatedAt milestone { dueOn } assignees(first: 10) { nodes { login } } }
    }
    pullRequests(first: 50, after: $pulls, states: OPEN) {
      pageInfo { hasNextPage endCursor }
      nodes {
        fullDatabaseId number title url isDraft createdAt updatedAt
        author { login __typename }
        reviewRequests(first: 10) { nodes { requestedReviewer { ... on User { login } } } }
        reviews(first: 50) { nodes { submittedAt author { login __typename } } }
      }
    }
  }
}`;

async function ask(name, cursors) {
  const args = ['api', 'graphql', '-f', `query=${query}`, '-f', `name=${name}`];
  for (const [key, value] of Object.entries(cursors)) if (value) args.push('-f', `${key}=${value}`);
  const { stdout } = await run('gh', args, { maxBuffer: 50_000_000, timeout: 30_000 });
  return JSON.parse(stdout).data.repository;
}

async function read(name) {
  let repo = await ask(name, {});
  if (repo.isPrivate) return null;
  const issues = [...repo.issues.nodes];
  const pulls = [...repo.pullRequests.nodes];
  while (repo.issues.pageInfo.hasNextPage || repo.pullRequests.pageInfo.hasNextPage) {
    const before = repo;
    repo = await ask(name, {
      issues: before.issues.pageInfo.endCursor,
      pulls: before.pullRequests.pageInfo.endCursor,
    });
    issues.push(...repo.issues.nodes);
    pulls.push(...repo.pullRequests.nodes);
  }
  return {
    id: repo.databaseId,
    fullName: repo.nameWithOwner,
    issues: issues.map((i) => ({
      id: Number(i.fullDatabaseId),
      number: i.number,
      title: i.title,
      url: i.url,
      open: i.state === 'OPEN',
      closedAt: i.closedAt,
      dropped: ['NOT_PLANNED', 'DUPLICATE'].includes(i.stateReason),
      updatedAt: i.updatedAt,
      dueOn: i.milestone?.dueOn?.slice(0, 10) ?? null,
      assignees: i.assignees.nodes.map((a) => a.login),
    })),
    pullRequests: pulls.map((p) => ({
      id: Number(p.fullDatabaseId),
      number: p.number,
      title: p.title,
      url: p.url,
      draft: p.isDraft,
      createdAt: p.createdAt,
      updatedAt: p.updatedAt,
      author: p.author?.login ?? 'ghost',
      bot: p.author?.__typename === 'Bot',
      reviewers: p.reviewRequests.nodes.flatMap((r) => r.requestedReviewer?.login ?? []),
      firstReviewAt:
        p.reviews.nodes
          .filter(
            (r) =>
              r.submittedAt &&
              r.author?.__typename === 'User' &&
              r.author.login !== p.author?.login,
          )
          .map((r) => r.submittedAt)
          .sort()[0] ?? null,
    })),
  };
}

const takenAt = new Date().toISOString();
const { stdout } = await run('gh', ['api', 'user', '--jq', '.login']);
const repos = (await Promise.all(REPOS.map(read))).filter((repo) => repo !== null);
await mkdir(new URL('.', FILE), { recursive: true });
await writeFile(FILE, JSON.stringify({ takenAt, takenBy: stdout.trim(), repos }, null, 2));
const total = (key) => repos.reduce((n, repo) => n + repo[key].length, 0);
console.log(
  `Saved ${total('issues')} issues and ${total('pullRequests')} open pull requests from ${repos.length} repos.`,
);
