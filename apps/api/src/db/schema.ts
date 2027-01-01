import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

const id = () => uuid().primaryKey().defaultRandom();
const instant = () => timestamp({ withTimezone: true });
const createdAt = () => instant().notNull().defaultNow();
const day = () => date({ mode: 'string' });

export const projectStage = pgEnum('project_stage', [
  'proposed',
  'active',
  'paused',
  'live',
  'stopped',
]);
export const acceptance = pgEnum('acceptance', ['pending', 'accepted', 'declined']);
export const progress = pgEnum('progress', ['on_track', 'at_risk', 'ready', 'done']);
export const dateChangeKind = pgEnum('date_change_kind', ['extension', 'emergency', 'decision']);
export const decisionKind = pgEnum('decision_kind', ['help', 'cut_scope', 'move_date', 'reassign']);
/** Dashboard roles. While LSCS Core is connected, they come from Core. */
export const grantRole = pgEnum('grant_role', ['division_head', 'head', 'admin']);
export const GRANT_ROLES = grantRole.enumValues;
export type GrantRole = (typeof GRANT_ROLES)[number];
export const followUpStatus = pgEnum('follow_up_status', ['open', 'done', 'skipped', 'dismissed']);
export const followUpOutcome = pgEnum('follow_up_outcome', [
  'stuck',
  'busy',
  'not_interested',
  'smaller_commitment',
  'reassigned',
  'no_change',
]);
export const notificationStatus = pgEnum('notification_status', ['pending', 'sent', 'failed']);

// --- Calendar -------------------------------------------------------------

export const officerYears = pgTable(
  'officer_years',
  { id: id(), name: text().notNull().unique(), startsOn: day().notNull(), endsOn: day().notNull() },
  (t) => [check('officer_years_order', sql`${t.startsOn} < ${t.endsOn}`)],
);

export const terms = pgTable(
  'terms',
  {
    id: id(),
    officerYearId: uuid()
      .notNull()
      .references(() => officerYears.id),
    name: text().notNull(),
    startsOn: day().notNull(),
    endsOn: day().notNull(),
  },
  (t) => [check('terms_order', sql`${t.startsOn} < ${t.endsOn}`)],
);

export const examModes = pgTable(
  'exam_modes',
  {
    id: id(),
    startsOn: day().notNull(),
    endsOn: day().notNull(),
    createdById: uuid()
      .notNull()
      .references(() => people.id),
    createdAt: createdAt(),
  },
  (t) => [check('exam_modes_order', sql`${t.startsOn} <= ${t.endsOn}`)],
);

// --- People and teams -----------------------------------------------------

/** Synced from LSCS Core by email. Core's own id is a student ID, so it is never stored. */
export const people = pgTable(
  'people',
  {
    id: id(),
    email: text().notNull().unique(),
    fullName: text().notNull(),
    active: boolean().notNull().default(true),
    syncedAt: instant().notNull().defaultNow(),
  },
  (t) => [check('people_email_lower', sql`${t.email} = lower(${t.email})`)],
);

export const positions = pgTable(
  'positions',
  {
    personId: uuid()
      .notNull()
      .references(() => people.id),
    officerYearId: uuid()
      .notNull()
      .references(() => officerYears.id),
    positionCode: text().notNull(),
    committeeCode: text().notNull(),
    committeeName: text().notNull(),
  },
  (t) => [primaryKey({ columns: [t.personId, t.officerYearId] })],
);

export const linkedAccounts = pgTable('linked_accounts', {
  personId: uuid()
    .primaryKey()
    .references(() => people.id),
  githubLogin: text().unique(),
  discordUserId: text().unique(),
  /** Set only when the member opts in. */
  discordDms: boolean().notNull().default(false),
});

/** Dashboard roles last for one officer year, then end with it. */
export const roleGrants = pgTable(
  'role_grants',
  {
    personId: uuid()
      .notNull()
      .references(() => people.id),
    officerYearId: uuid()
      .notNull()
      .references(() => officerYears.id),
    role: grantRole().notNull(),
  },
  (t) => [primaryKey({ columns: [t.personId, t.officerYearId, t.role] })],
);

export const teams = pgTable(
  'teams',
  {
    id: id(),
    officerYearId: uuid()
      .notNull()
      .references(() => officerYears.id),
    name: text().notNull(),
    /** What a team without an active project is doing. */
    currentWork: text(),
    discordChannelId: text(),
  },
  (t) => [unique().on(t.officerYearId, t.name)],
);

export const teamMembers = pgTable(
  'team_members',
  {
    teamId: uuid()
      .notNull()
      .references(() => teams.id, { onDelete: 'cascade' }),
    personId: uuid()
      .notNull()
      .references(() => people.id),
    isLead: boolean().notNull().default(false),
  },
  (t) => [primaryKey({ columns: [t.teamId, t.personId] })],
);

// --- Projects and deliverables --------------------------------------------

export const projects = pgTable('projects', {
  id: id(),
  slug: text().notNull().unique(),
  name: text().notNull(),
  summary: text().notNull().default(''),
  stage: projectStage().notNull().default('proposed'),
  works: text().notNull().default(''),
  missing: text().notNull().default(''),
  notesUpdatedAt: instant(),
  liveUrl: text(),
  docsUrl: text(),
  handoffUrl: text(),
  createdAt: createdAt(),
});

export const projectAssignments = pgTable(
  'project_assignments',
  {
    projectId: uuid()
      .notNull()
      .references(() => projects.id),
    officerYearId: uuid()
      .notNull()
      .references(() => officerYears.id),
    teamId: uuid()
      .notNull()
      .references(() => teams.id),
    /** The Project Manager. */
    leadId: uuid()
      .notNull()
      .references(() => people.id),
    /** Empty only for projects assigned before these two were named. */
    techLeadId: uuid().references(() => people.id),
    /** The VP or Deputy VP who steps in when the team can't settle something. */
    headId: uuid().references(() => people.id),
  },
  (t) => [primaryKey({ columns: [t.projectId, t.officerYearId] })],
);

export const projectStageChanges = pgTable('project_stage_changes', {
  id: id(),
  projectId: uuid()
    .notNull()
    .references(() => projects.id),
  fromStage: projectStage().notNull(),
  toStage: projectStage().notNull(),
  reason: text().notNull(),
  changedById: uuid()
    .notNull()
    .references(() => people.id),
  createdAt: createdAt(),
});

/** Someone's answer about what was merged to main. Each covers everything merged up to a time. */
export const releases = pgTable(
  'releases',
  {
    id: id(),
    projectId: uuid()
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    mergedThrough: instant().notNull(),
    /** False when nothing new went live. */
    live: boolean().notNull(),
    liveUrl: text(),
    note: text().notNull().default(''),
    confirmedById: uuid()
      .notNull()
      .references(() => people.id),
    createdAt: createdAt(),
  },
  (t) => [unique().on(t.projectId, t.mergedThrough)],
);

/** Each row is a date that was set. The latest one counts, and the first one is never changed. */
export const launchDates = pgTable(
  'launch_dates',
  {
    id: id(),
    projectId: uuid()
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    launchOn: day().notNull(),
    /** Why it moved. Empty for the first one. */
    reason: text().notNull().default(''),
    setById: uuid()
      .notNull()
      .references(() => people.id),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.projectId)],
);

/** "Late", "blocked", "not ready" and "times moved" are worked out, never stored. */
export const deliverables = pgTable(
  'deliverables',
  {
    id: id(),
    projectId: uuid()
      .notNull()
      .references(() => projects.id),
    title: text().notNull(),
    ownerId: uuid().references(() => people.id),
    headId: uuid()
      .notNull()
      .references(() => people.id),
    acceptance: acceptance().notNull().default('pending'),
    acceptedAt: instant(),
    declineNote: text(),
    /** Set when first accepted. A trigger in the migrations blocks any later change. */
    originalDueOn: day(),
    dueOn: day(),
    progress: progress().notNull().default('on_track'),
    readyAt: instant(),
    doneAt: instant(),
    /** When its story was last seen closed on GitHub, so each closing is only acted on once. */
    githubClosedAt: instant(),
    createdById: uuid()
      .notNull()
      .references(() => people.id),
    createdAt: createdAt(),
  },
  (t) => [
    index().on(t.projectId),
    index().on(t.ownerId),
    check(
      'accepted_has_owner_and_dates',
      sql`${t.acceptance} <> 'accepted' or (${t.ownerId} is not null and ${t.dueOn} is not null and ${t.originalDueOn} is not null and ${t.acceptedAt} is not null)`,
    ),
    check('done_has_time', sql`(${t.progress} = 'done') = (${t.doneAt} is not null)`),
  ],
);

export const dateChanges = pgTable(
  'date_changes',
  {
    id: id(),
    deliverableId: uuid()
      .notNull()
      .references(() => deliverables.id),
    kind: dateChangeKind().notNull(),
    fromDueOn: day().notNull(),
    toDueOn: day().notNull(),
    reason: text().notNull(),
    /** Whose commitment moved, so extensions can be counted per person and term. */
    personId: uuid()
      .notNull()
      .references(() => people.id),
    termId: uuid().references(() => terms.id),
    createdById: uuid()
      .notNull()
      .references(() => people.id),
    createdAt: createdAt(),
  },
  (t) => [
    index().on(t.deliverableId),
    index().on(t.personId, t.termId),
    check('date_changes_reason', sql`length(trim(${t.reason})) > 0`),
  ],
);

export const blockers = pgTable(
  'blockers',
  {
    id: id(),
    deliverableId: uuid()
      .notNull()
      .references(() => deliverables.id),
    reason: text().notNull(),
    /** Empty when it came from GitHub's "blocked" label. */
    openedById: uuid().references(() => people.id),
    /** The issue with the label. It's cleared on GitHub, by taking the label off. */
    issueUrl: text(),
    openedAt: createdAt(),
    clearedAt: instant(),
  },
  (t) => [
    uniqueIndex('one_open_blocker')
      .on(t.deliverableId)
      .where(sql`${t.clearedAt} is null`),
  ],
);

export const updates = pgTable(
  'updates',
  {
    id: id(),
    deliverableId: uuid()
      .notNull()
      .references(() => deliverables.id),
    /** Empty when it came from GitHub and we don't know who did it. */
    authorId: uuid().references(() => people.id),
    progress: progress().notNull(),
    note: text().notNull().default(''),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.deliverableId, t.createdAt)],
);

export const decisions = pgTable(
  'decisions',
  {
    id: id(),
    deliverableId: uuid()
      .notNull()
      .references(() => deliverables.id),
    kind: decisionKind().notNull(),
    note: text().notNull(),
    decidedById: uuid()
      .notNull()
      .references(() => people.id),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.deliverableId, t.createdAt)],
);

/** Private. Never read this table from reports, analytics or AI features. */
export const followUps = pgTable(
  'follow_ups',
  {
    id: id(),
    deliverableId: uuid()
      .notNull()
      .references(() => deliverables.id),
    dueOn: day().notNull(),
    personId: uuid()
      .notNull()
      .references(() => people.id),
    termId: uuid()
      .notNull()
      .references(() => terms.id),
    /** A missed date, or needing emergency time again. Only missed dates count toward the steps. */
    kind: text({ enum: ['missed', 'emergency'] })
      .notNull()
      .default('missed'),
    step: integer().notNull(),
    handlerId: uuid()
      .notNull()
      .references(() => people.id),
    status: followUpStatus().notNull().default('open'),
    outcome: followUpOutcome(),
    note: text(),
    memberResponse: text(),
    disputed: boolean().notNull().default(false),
    openedAt: createdAt(),
    handledAt: instant(),
  },
  (t) => [
    unique('one_follow_up_per_miss').on(t.deliverableId, t.dueOn, t.kind),
    index().on(t.personId, t.termId),
    index().on(t.handlerId, t.status),
    check('follow_up_step', sql`${t.step} between 1 and 3`),
    check(
      'follow_up_closed_has_note',
      sql`${t.status} = 'open' or (${t.handledAt} is not null and length(trim(${t.note})) > 0)`,
    ),
  ],
);

// --- GitHub ---------------------------------------------------------------

export const repos = pgTable('repos', {
  /** GitHub's own id. */
  id: bigint({ mode: 'number' }).primaryKey(),
  fullName: text().notNull().unique(),
  projectId: uuid()
    .notNull()
    .references(() => projects.id),
  /** When this repo was last read in full or caught up. Empty until its first read. */
  syncedAt: instant(),
});

export const issues = pgTable(
  'issues',
  {
    id: bigint({ mode: 'number' }).primaryKey(),
    repoId: bigint({ mode: 'number' })
      .notNull()
      .references(() => repos.id, { onDelete: 'cascade' }),
    number: integer().notNull(),
    title: text().notNull(),
    url: text().notNull(),
    open: boolean().notNull(),
    deliverableId: uuid().references(() => deliverables.id),
    assigneeLogins: text()
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    closedAt: instant(),
    /** Closed as not planned or a duplicate, so it was never finished. */
    dropped: boolean().notNull().default(false),
    /** What closed it. Empty while it's open, or until GitHub has been asked. */
    closedVia: text({ enum: ['person', 'pull_request', 'board'] }),
    closedByLogin: text(),
    labels: text()
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    /** The story it's a sub-issue of. It can be in another repo, or one we don't follow. */
    parentId: bigint({ mode: 'number' }),
    updatedAt: instant().notNull(),
  },
  (t) => [unique().on(t.repoId, t.number), index().on(t.deliverableId), index().on(t.parentId)],
);

/** Read from GitHub, and never edited here. */
export const sprints = pgTable('sprints', {
  /** Built from GitHub's own ids, such as milestone:<repo>:<number>. */
  id: text().primaryKey(),
  kind: text({ enum: ['board', 'milestone'] }).notNull(),
  title: text().notNull(),
  /** The board or repo it comes from. */
  source: text().notNull(),
  url: text().notNull(),
  startsOn: day(),
  endsOn: day(),
  /** The first end date we saw, so moving the end doesn't hide what was missed. */
  firstEndsOn: day(),
  closedAt: instant(),
  /** On the board that every team plans with. */
  shared: boolean().notNull().default(false),
});

/** Kept after an issue leaves, because GitHub forgets which sprints an issue used to be in. */
export const sprintIssues = pgTable(
  'sprint_issues',
  {
    sprintId: text()
      .notNull()
      .references(() => sprints.id, { onDelete: 'cascade' }),
    issueId: bigint({ mode: 'number' })
      .notNull()
      .references(() => issues.id, { onDelete: 'cascade' }),
    addedAt: createdAt(),
    leftAt: instant(),
  },
  (t) => [primaryKey({ columns: [t.sprintId, t.issueId] }), index().on(t.issueId)],
);

export const pullRequests = pgTable(
  'pull_requests',
  {
    id: bigint({ mode: 'number' }).primaryKey(),
    repoId: bigint({ mode: 'number' })
      .notNull()
      .references(() => repos.id, { onDelete: 'cascade' }),
    number: integer().notNull(),
    title: text().notNull(),
    url: text().notNull(),
    state: text({ enum: ['open', 'closed', 'merged'] }).notNull(),
    draft: boolean().notNull(),
    bot: boolean().notNull(),
    authorLogin: text().notNull(),
    reviewerLogins: text()
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    /** Issue numbers in the same repo that the description says it closes. */
    closesIssues: integer()
      .array()
      .notNull()
      .default(sql`'{}'::integer[]`),
    /** The branch it merges into. Empty for pull requests read before this was kept. */
    baseBranch: text(),
    readyAt: instant().notNull(),
    firstReviewAt: instant(),
    lastReviewAt: instant(),
    mergedAt: instant(),
    updatedAt: instant().notNull(),
  },
  (t) => [unique().on(t.repoId, t.number), index().on(t.state)],
);

export const webhookDeliveries = pgTable('webhook_deliveries', {
  /** GitHub's delivery id. Receiving the same one twice changes nothing. */
  id: text().primaryKey(),
  event: text().notNull(),
  payload: jsonb().notNull(),
  receivedAt: createdAt(),
  processedAt: instant(),
  attempts: integer().notNull().default(0),
  error: text(),
});

// --- System ---------------------------------------------------------------

export const syncRuns = pgTable(
  'sync_runs',
  {
    id: id(),
    source: text({ enum: ['core', 'github'] }).notNull(),
    startedAt: createdAt(),
    finishedAt: instant(),
    ok: boolean(),
    message: text().notNull().default(''),
  },
  (t) => [index().on(t.source, t.startedAt)],
);

export const notifications = pgTable(
  'notifications',
  {
    id: id(),
    /** For example late:<deliverable>:<date>. The same key is never recorded twice. */
    dedupeKey: text().notNull().unique(),
    /** Null means the heads' channel. */
    recipientId: uuid().references(() => people.id),
    /** Follow-ups go to DMs only, never to a team channel. */
    private: boolean().notNull().default(false),
    /** Team channel to use when the person hasn't turned on DMs. */
    teamId: uuid().references(() => teams.id),
    text: text().notNull(),
    status: notificationStatus().notNull().default('pending'),
    attempts: integer().notNull().default(0),
    nextAttemptAt: createdAt(),
    sentAt: instant(),
    error: text(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.status, t.nextAttemptAt)],
);

// --- Better Auth ----------------------------------------------------------
// Names and columns are the ones Better Auth expects.

export const user = pgTable('user', {
  id: text().primaryKey(),
  name: text().notNull(),
  email: text().notNull().unique(),
  emailVerified: boolean().notNull().default(false),
  image: text(),
  createdAt: createdAt(),
  updatedAt: createdAt(),
});

export const session = pgTable('session', {
  id: text().primaryKey(),
  expiresAt: instant().notNull(),
  token: text().notNull().unique(),
  createdAt: createdAt(),
  updatedAt: createdAt(),
  ipAddress: text(),
  userAgent: text(),
  userId: text()
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
});

export const account = pgTable('account', {
  id: text().primaryKey(),
  accountId: text().notNull(),
  providerId: text().notNull(),
  userId: text()
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
  accessToken: text(),
  refreshToken: text(),
  idToken: text(),
  accessTokenExpiresAt: instant(),
  refreshTokenExpiresAt: instant(),
  scope: text(),
  password: text(),
  createdAt: createdAt(),
  updatedAt: createdAt(),
});

export const verification = pgTable('verification', {
  id: text().primaryKey(),
  identifier: text().notNull(),
  value: text().notNull(),
  expiresAt: instant().notNull(),
  createdAt: createdAt(),
  updatedAt: createdAt(),
});
