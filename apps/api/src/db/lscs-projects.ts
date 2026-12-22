/**
 * LSCS's projects and their repos, from PROJECTS.md in lscs-docs. Used to set up a dashboard.
 * "Active" means it's being built and nobody has paused it.
 */
export const LSCS_PROJECTS: {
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
