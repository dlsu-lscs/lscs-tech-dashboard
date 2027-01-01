// Updates a local database with what changed on GitHub since last time, using your own "gh" login.
// It only reads from GitHub, and it keeps everything entered in the dashboard.
import { execFileSync } from 'node:child_process';
import { count, eq } from 'drizzle-orm';
import { BOARDS_NOT_READ } from '../integrations/github-sprints.ts';
import { catchUpAsUser, lastSuccess } from '../integrations/github.ts';
import { syncGithub } from '../jobs.ts';
import { connect } from './client.ts';
import { assertLocal } from './dev-session.ts';
import * as t from './schema.ts';

const url = process.env.DATABASE_URL ?? '';
assertLocal(url);
const token = execFileSync('gh', ['auth', 'token'], { encoding: 'utf8' }).trim();
const { db, pool } = connect(url);
const totals = async () => {
  const [[issues], [open]] = await Promise.all([
    db.select({ n: count() }).from(t.issues),
    db.select({ n: count() }).from(t.pullRequests).where(eq(t.pullRequests.state, 'open')),
  ]);
  return { issues: issues?.n ?? 0, open: open?.n ?? 0 };
};
const before = await totals();
const board = Number(process.env.GITHUB_SPRINT_BOARD) || null;
await syncGithub(db, (since) => catchUpAsUser(db, since, token, fetch, board));
const after = await totals();
const note = (await lastSuccess(db, 'github'))?.message;
await pool.end();
console.log(
  `Up to date with GitHub. New issues: ${after.issues - before.issues}. Open pull requests: ${after.open} (was ${before.open}).`,
);
if (note === BOARDS_NOT_READ) {
  console.log(`${note} To include them, run "gh auth refresh -s read:project", then try again.`);
} else if (note) {
  console.log(note);
}
