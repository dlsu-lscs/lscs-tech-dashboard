// Adds LSCS's projects, connects their repos, and reads everything from GitHub once.
// Run it in the API's terminal after the GitHub App is set up: node src/db/import-github.ts
// Add --stories to also turn GitHub stories into deliverables with no owner or date.
// Safe to run again. It only adds what's missing and never deletes anything.
import { parseArgs } from 'node:util';
import { loadConfig } from '../config.ts';
import { importFromGithub } from '../features/projects/import.ts';
import { RULES } from '../features/settings.ts';
import { createGithub } from '../integrations/github.ts';
import { connect } from './client.ts';

const { values } = parseArgs({ options: { stories: { type: 'boolean', default: false } } });
const config = loadConfig();
console.log(
  'Reading the full history of every connected repo from GitHub. This takes about 10 minutes.',
);
if (!config.INTEGRATIONS.includes('github')) {
  throw new Error('Turn on GitHub first: INTEGRATIONS=github, with the GitHub App settings.');
}
const { db, pool } = connect(config.DATABASE_URL);
try {
  const result = await importFromGithub(db, createGithub(config), { stories: values.stories });
  const active = await db.query.projects.findMany({ where: (p, { eq }) => eq(p.stage, 'active') });
  console.log(
    [
      `Projects added: ${result.projectsAdded.length ? result.projectsAdded.join(', ') : 'none, they were already there'}.`,
      `Repos connected: ${result.reposConnected.length}.`,
      ...result.reposSkipped.map((s) => `Skipped ${s.repo}: ${s.reason}`),
      values.stories ? `Stories added as deliverables: ${result.storiesAdded}.` : '',
      result.syncNote,
      active.length > RULES.activeProjects
        ? `${active.length} projects are active, over the limit of ${RULES.activeProjects}. Pause the extra ones in the app.`
        : '',
      'Done. Open the dashboard to see them.',
    ]
      .filter(Boolean)
      .join('\n'),
  );
} finally {
  await pool.end();
}
