import { z } from 'zod';

// Request bodies. The API validates with these, and forms reuse them.

const text = (max: number) => z.string().trim().min(1).max(max);
const day = z.iso.date();
const id = z.uuid();
const optionalUrl = z
  .union([z.literal(''), z.url({ protocol: /^https?$/ })])
  .transform((v) => v || null);

export const PROJECT_STAGES = ['proposed', 'active', 'paused', 'live', 'stopped'] as const;
export const DECISIONS = ['help', 'cut_scope', 'move_date', 'reassign'] as const;
export const OUTCOMES = [
  'stuck',
  'busy',
  'not_interested',
  'smaller_commitment',
  'reassigned',
  'no_change',
] as const;

export const newProject = z.object({
  name: text(80),
  slug: z
    .string()
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/)
    .max(60),
  summary: z.string().trim().max(500).default(''),
});
export const projectNotes = z.object({
  summary: z.string().trim().max(500),
  works: z.string().trim().max(4000),
  missing: z.string().trim().max(4000),
  liveUrl: optionalUrl,
  docsUrl: optionalUrl,
  handoffUrl: optionalUrl,
});
/** The lead is the Project Manager. The same person can also be the Tech Lead. */
export const projectAssignment = z.object({
  teamId: id,
  leadId: id,
  techLeadId: id,
  headId: id,
});
/** Answers whether what was merged to main, up to a time, is live. */
export const releaseAnswer = z.object({
  through: z.iso.datetime(),
  live: z.boolean(),
  liveUrl: optionalUrl.default(null),
  note: z.string().trim().max(500).default(''),
});
export const launchDate = z.object({
  launchOn: day,
  reason: z.string().trim().max(500).default(''),
});
export const stageChange = z.object({ stage: z.enum(PROJECT_STAGES), reason: text(500) });

const issueIds = z.array(z.number().int().positive()).max(50);
export const newDeliverable = z.object({
  title: text(200),
  ownerId: id,
  headId: id,
  dueOn: day,
  /** GitHub issues to link, when this comes from a story there. */
  issueIds: issueIds.default([]),
});
export const newOffer = z.object({ ownerId: id, dueOn: day });
export const acceptance = z.discriminatedUnion('accept', [
  z.object({ accept: z.literal(true) }),
  z.object({ accept: z.literal(false), note: text(500) }),
]);
export const weeklyUpdate = z.object({
  progress: z.enum(['on_track', 'at_risk', 'ready']),
  note: z.string().trim().max(1000).default(''),
});
export const completion = z.discriminatedUnion('done', [
  z.object({ done: z.literal(true) }),
  z.object({ done: z.literal(false), note: text(1000) }),
]);
export const extension = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('extension'), dueOn: day, reason: text(500) }),
  // No reason on purpose. Personal and health details must never be stored.
  z.object({ kind: z.literal('emergency'), dueOn: day }),
]);
export const blocker = z.object({ reason: text(500) });
export const decision = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('help'), note: text(1000) }),
  z.object({ kind: z.literal('cut_scope'), note: text(1000) }),
  z.object({ kind: z.literal('move_date'), note: text(1000), dueOn: day }),
  z.object({ kind: z.literal('reassign'), note: text(1000), ownerId: id, dueOn: day }),
]);
export const linkedIssues = z.object({ issueIds });

export const followUpAction = z.discriminatedUnion('action', [
  z.object({ action: z.literal('complete'), outcome: z.enum(OUTCOMES), note: text(1000) }),
  z.object({ action: z.literal('skip'), note: text(1000) }),
  z.object({ action: z.literal('dismiss'), note: text(1000) }),
]);
export const followUpResponse = z.object({ response: text(1000), disputed: z.boolean() });

const range = { startsOn: day, endsOn: day };
export const examMode = z
  .object(range)
  .refine((v) => v.startsOn <= v.endsOn, 'The end date is before the start date.');
export const newOfficerYear = z.object({
  name: text(60),
  ...range,
  terms: z
    .array(z.object({ name: text(60), ...range }))
    .min(1)
    .max(4),
});
export const team = z.object({
  name: text(60),
  currentWork: z.string().trim().max(300).default(''),
  discordChannelId: z.string().regex(/^\d*$/).max(30).default(''),
  leadId: id,
  memberIds: z.array(id).max(60),
});
const githubLogin = z
  .string()
  .trim()
  .regex(/^[a-zA-Z0-9-]*$/, 'A GitHub username has only letters, numbers and dashes.')
  .max(39);
/** Added by hand while LSCS Core isn't connected. */
export const newMembers = z.object({
  head: z.boolean(),
  members: z
    .array(
      z.object({
        name: text(100),
        email: z
          .email('That isn’t an email address.')
          .trim()
          .toLowerCase()
          .refine((email) => email.endsWith('@dlsu.edu.ph'), 'Use their DLSU email.'),
        githubLogin: githubLogin.default(''),
      }),
    )
    .min(1)
    .max(100)
    .refine(
      (members) => new Set(members.map((m) => m.email)).size === members.length,
      'The same email is in the list twice.',
    ),
});
export const personAccess = z.object({ active: z.boolean() });
export const accountLinks = z.object({
  githubLogin,
  discordUserId: z.string().trim().regex(/^\d*$/).max(30),
});
export const discordDms = z.object({ enabled: z.boolean() });
export const roles = z.object({ divisionHead: z.boolean(), admin: z.boolean() });
export const coreSync = z.object({ confirmed: z.boolean() });
export const repo = z.object({ fullName: z.string().regex(/^dlsu-lscs\/[\w.-]+$/), projectId: id });
export const sprintFilter = z.object({ project: text(60).optional() });

// Responses.

export type Stage = (typeof PROJECT_STAGES)[number];
export type Decision = (typeof DECISIONS)[number];
export type Outcome = (typeof OUTCOMES)[number];
/** `in_progress` is all that people outside a deliverable see, so nobody's late work is public. */
export type Status =
  | 'done'
  | 'not_ready'
  | 'ready'
  | 'late'
  | 'blocked'
  | 'at_risk'
  | 'due_soon'
  | 'on_track'
  | 'in_progress';

export interface PersonRef {
  id: string;
  name: string;
}
export interface DeliverableSummary {
  id: string;
  title: string;
  project: { id: string; slug: string; name: string };
  owner: PersonRef | null;
  head: PersonRef;
  acceptance: 'pending' | 'accepted' | 'declined';
  dueOn: string | null;
  originalDueOn: string | null;
  timesMoved: number;
  status: Status;
  blockedReason: string | null;
  needsDecision: boolean;
  /** Whose turn it is to decide. */
  decidesNext: PersonRef[];
}
export interface HistoryItem {
  at: string;
  by: string;
  kind: 'update' | 'date' | 'blocked' | 'unblocked' | 'decision';
  text: string;
}
export interface IssueRef {
  id: number;
  label: string;
  title: string;
  url: string;
  open: boolean;
}
export interface DeliverableDetail extends DeliverableSummary {
  declineNote: string | null;
  /** Empty when the blocker came from GitHub, where it has to be cleared. */
  openBlockerId: string | null;
  /** The issue on GitHub with the "blocked" label. */
  blockedUrl: string | null;
  extensionsLeft: number;
  issues: IssueRef[];
  /** Sub-issues of the linked stories. */
  parts: IssueRef[];
  /** Who has the story on GitHub, when that isn't the owner. Nothing changes here by itself. */
  assignedOnGithub: string[];
  history: HistoryItem[];
  can: {
    accept: boolean;
    update: boolean;
    block: boolean;
    decide: boolean;
    complete: boolean;
    offer: boolean;
    linkIssues: boolean;
  };
}
/** An open story on GitHub that nobody has added to the dashboard yet. */
export interface NewStory {
  title: string;
  issues: IssueRef[];
  /** Whoever has it on GitHub, if we know them, to suggest as its owner. */
  ownerId: string | null;
  /** The last day of the shared sprint it's in, or of the running one, to suggest as its date. */
  dueOn: string | null;
}
/** `no_end_date` can't be judged, because nothing says when its issues were due. */
export type SprintPhase = 'current' | 'no_end_date' | 'ended' | 'upcoming';
/** What became of an issue in one sprint. `moved` means it was taken out before the end. */
export type TicketState = 'open' | 'done' | 'missed' | 'moved' | 'dropped';
export interface Ticket extends IssueRef {
  state: TicketState;
  assigned: boolean;
  /** Empty when the issue was missed and the viewer isn't involved. */
  assignees: string[];
  /** Another sprint it's in now. */
  nowIn: string | null;
  finishedOn: string | null;
  /** Other sprints that ended before this was finished. */
  missedIn: string[];
}
export interface SprintView {
  id: string;
  title: string;
  source: string;
  url: string;
  startsOn: string | null;
  endsOn: string | null;
  /** The first end date, if it has changed since. */
  movedFrom: string | null;
  phase: SprintPhase;
  tickets: Ticket[];
}
export interface ProjectSprints {
  project: { id: string; slug: string; name: string; stage: Stage };
  sprints: SprintView[];
  /** Issues missed in at least one sprint that are still open. Each counts once. */
  missedOpen: number;
  /**
   * Set when an active project has nothing in the sprint every team shares. Without a shared
   * sprint, it's set when none of its own is running or coming up. Never set when project boards
   * couldn't be read.
   */
  noneRunning: {
    /** The running sprint that has nothing from this project. */
    missingFrom: string | null;
    last: { title: string; endedOn: string } | null;
  } | null;
  unplanned: { count: number; tickets: Ticket[] };
}
export interface SharedSprint {
  id: string;
  title: string;
  url: string;
  startsOn: string;
  endsOn: string;
}
export interface SharedSprints {
  current: SharedSprint | null;
  next: SharedSprint | null;
  last: SharedSprint | null;
}
export interface SprintOverview {
  /** The sprints every team shares. Empty until their board is set up. */
  shared: SharedSprints | null;
  projects: ProjectSprints[];
  /** Projects with no sprints on GitHub. */
  without: ProjectSprints['project'][];
  boardsRead: boolean;
  githubSyncedAt: string | null;
  githubStale: boolean;
}
export interface ProjectSummary {
  id: string;
  slug: string;
  name: string;
  summary: string;
  stage: Stage;
  team: string | null;
  /** The Project Manager. */
  lead: PersonRef | null;
  techLead: PersonRef | null;
  /** The VP or Deputy VP for this project. */
  head: PersonRef | null;
  liveUrl: string | null;
  next: { title: string; dueOn: string } | null;
  newStories: number;
}
export interface WaitingReview {
  id: number;
  title: string;
  url: string;
  repo: string;
  waitingHours: number;
}
export interface Shipping {
  /** When something last went live, by when it was merged. */
  lastAt: string | null;
  /** Merged to main, and nobody has said yet whether it's live. */
  waiting: {
    count: number;
    since: string;
    /** Sent back with the answer, so it never covers something they didn't see. */
    through: string;
    /** The latest few. */
    pulls: { id: number; title: string; url: string }[];
  } | null;
}
export interface Launch {
  on: string;
  firstOn: string;
  timesMoved: number;
  /** Why it was last moved. */
  reason: string;
  isLate: boolean;
}
export type AlarmKind = 'no_plan' | 'quiet' | 'nothing_delivered' | 'stuck_review';
export type AlarmLevel = 'lead' | 'head' | 'division_head';
export interface Alarm {
  kind: AlarmKind;
  text: string;
  /** The day it became a problem. */
  since: string;
  /** Whose turn it is to act. Empty when nobody is named for it. */
  level: AlarmLevel | null;
  with: PersonRef[];
}
export interface TeamCard {
  project: { id: string; slug: string; name: string };
  teamId: string | null;
  team: string | null;
  lead: PersonRef | null;
  techLead: PersonRef | null;
  head: PersonRef | null;
  /** What's in the running shared sprint. Empty when none is running. */
  plan: {
    stories: { title: string; url: string; done: boolean }[];
    otherIssues: number;
  } | null;
  shippedAt: string | null;
  /** Merged to main, and nobody has said yet whether it's live. */
  waitingMerges: number;
  isLive: boolean;
  launch: Launch | null;
  hasRepos: boolean;
  stuck: {
    notReady: number;
    late: number;
    needsDecision: number;
    blocked: number;
    ready: number;
  };
  alarms: Alarm[];
}
export interface Teams {
  shared: SharedSprints | null;
  boardsRead: boolean;
  githubSyncedAt: string | null;
  githubStale: boolean;
  teams: TeamCard[];
}
export interface ProjectDetail extends ProjectSummary {
  shipping: Shipping;
  launch: Launch | null;
  works: string;
  missing: string;
  notesUpdatedAt: string | null;
  notesNeedChecking: boolean;
  docsUrl: string | null;
  handoffUrl: string | null;
  deliverables: DeliverableSummary[];
  reviews: WaitingReview[];
  stories: NewStory[];
  githubSyncedAt: string | null;
  githubStale: boolean;
  can: { edit: boolean; propose: boolean; changeStage: boolean; setLaunch: boolean };
}
export interface TeamSummary {
  id: string;
  name: string;
  currentWork: string;
  activeProject: string | null;
  lead: PersonRef | null;
  members: PersonRef[];
  discordChannelId: string | null;
}
export interface Projects {
  activeLimit: number;
  projects: ProjectSummary[];
  teams: TeamSummary[];
}
export interface Me {
  id: string;
  name: string;
  officerYear: string;
  roles: { lead: boolean; head: boolean; divisionHead: boolean; admin: boolean };
  examMode: { startsOn: string; endsOn: string } | null;
  commitments: DeliverableSummary[];
  keptThisYear: number;
  extensionsLeft: number;
  extensionsPerTerm: number;
  /** `enabled` is false while Discord pings are turned off. */
  discord: { enabled: boolean; linked: boolean; dms: boolean };
  githubLogin: string | null;
}
export interface FollowUp {
  id: string;
  /** `emergency` is a check-in about workload. It never counts as a miss. */
  kind: 'missed' | 'emergency';
  step: 1 | 2 | 3;
  person: PersonRef;
  handler: PersonRef;
  deliverable: { id: string; title: string; project: string };
  dueOn: string;
  status: 'open' | 'done' | 'skipped' | 'dismissed';
  outcome: Outcome | null;
  note: string | null;
  memberResponse: string | null;
  disputed: boolean;
  openedAt: string;
  mine: boolean;
  canHandle: boolean;
  draft: string | null;
}
export interface Integration {
  name: 'core' | 'github' | 'discord';
  enabled: boolean;
  lastSuccessAt: string | null;
  lastError: string | null;
}
export interface AdminPerson extends PersonRef {
  position: string | null;
  committee: string | null;
  active: boolean;
  githubLogin: string | null;
  discordUserId: string | null;
  head: boolean;
  divisionHead: boolean;
  admin: boolean;
}
/** RFC 9457 */
export interface Problem {
  title: string;
  status: number;
  requestId: string;
  fields?: Record<string, string>;
}
