import type { Alarm, TeamCard, Teams } from '@lscs/shared';
import { and, eq, ne, sql } from 'drizzle-orm';
import type { Database, Db } from '../../db/client.ts';
import * as t from '../../db/schema.ts';
import {
  addDays,
  daysBetween,
  formatDate,
  hoursBetween,
  manilaDate,
  manilaHour,
  weekday,
  weekStart,
} from '../../time.ts';
import {
  findDeliverables,
  needsDecision,
  nextToAct,
  type DeliverableRow,
} from '../deliverables/queries.ts';
import { statusOf, updatedThisWeek } from '../deliverables/status.ts';
import { examModeBetween } from '../follow-ups/service.ts';
import { lastGithubSync } from '../projects/service.ts';
import { findTeams, isStuckInReview } from '../projects/teams.ts';
import { RULES } from '../settings.ts';

interface Ping {
  key: string;
  to: string | null;
  text: string;
  teamId?: string | null;
  private?: boolean;
  /** Pinged instead when the person hasn't linked Discord. */
  fallback?: { id: string; name: string };
}

/** Records every ping that applies right now. Ones already recorded are skipped by their key. */
export async function findPings(db: Database, yearId: string, now: Date, appUrl: string) {
  const today = manilaDate(now);
  const hour = manilaHour(now);
  if (hour < RULES.pingFromHour || hour >= RULES.pingUntilHour) return;
  if (await examModeBetween(db, today, today)) return;

  const [open, divisionHeads, accounts, teams] = await Promise.all([
    findDeliverables(
      db,
      yearId,
      and(ne(t.deliverables.progress, 'done'), eq(t.projects.stage, 'active')),
    ),
    db
      .select({ id: t.roleGrants.personId })
      .from(t.roleGrants)
      .where(and(eq(t.roleGrants.officerYearId, yearId), eq(t.roleGrants.role, 'division_head'))),
    db.query.linkedAccounts.findMany(),
    findTeams(db, yearId, now),
  ]);
  const linked = new Map(accounts.map((a) => [a.personId, a]));

  const pings = [
    ...open.flatMap((d) => forDeliverable(d, today, hour, appUrl)),
    ...(await forFollowUps(db, now, divisionHeads, appUrl)),
    ...(await forReviews(db, now, accounts, yearId)),
    ...forAlarms(teams.teams, appUrl),
  ];
  if (weekday(today) === 6 && hour >= RULES.summaryHour) {
    pings.push({
      key: `summary:${weekStart(today)}`,
      to: null,
      text: summary(teams, open, today, appUrl),
    });
  }

  const rows = pings.flatMap((ping) => {
    const account = ping.to ? linked.get(ping.to) : undefined;
    // A private ping without DMs is dropped. The person still sees it in the dashboard.
    if (ping.private && !(account?.discordUserId && account.discordDms)) return [];
    const useFallback =
      ping.to &&
      !account?.discordUserId &&
      ping.fallback &&
      linked.get(ping.fallback.id)?.discordUserId;
    return [
      {
        dedupeKey: ping.key,
        recipientId: useFallback && ping.fallback ? ping.fallback.id : ping.to,
        text:
          useFallback && ping.fallback
            ? `(For ${ping.fallback.name}, who hasn’t linked Discord) ${ping.text}`
            : ping.text,
        teamId: ping.teamId ?? null,
        private: ping.private ?? false,
        createdAt: now,
        nextAttemptAt: now,
      },
    ];
  });
  if (rows.length > 0) await db.insert(t.notifications).values(rows).onConflictDoNothing();
}

function forDeliverable(d: DeliverableRow, today: string, hour: number, appUrl: string): Ping[] {
  if (!d.ownerId || !d.dueOn) return [];
  const due = d.dueOn;
  const link = `${appUrl}/deliverables/${d.id}`;
  const base = { teamId: d.teamId };
  const fallback = {
    id: d.leadId && d.leadId !== d.ownerId ? d.leadId : d.headId,
    name: d.ownerName ?? '',
  };
  if (d.acceptance === 'pending') {
    const text = `You’ve been asked to take on **${d.title}**, due ${formatDate(due)}. Accept it, or say you can’t: ${link}`;
    return [{ ...base, key: `offer:${d.id}:${d.ownerId}:${due}`, to: d.ownerId, fallback, text }];
  }
  if (d.acceptance !== 'accepted') return [];

  const pings: Ping[] = [];
  const status = statusOf(d, today);
  if (status === 'ready') {
    return (nextToAct(d, 'ready', today)?.people ?? []).map(({ id }) => ({
      ...base,
      key: `ready:${d.id}:${d.readyAt?.toISOString()}:${id}`,
      to: id,
      text: `**${d.title}** is ready to check. Confirm that it works: ${link}`,
    }));
  }
  if (status === 'late') {
    const step = needsDecision(d, today) ? nextToAct(d, 'late', today) : null;
    const was = `**${d.title}** was due ${formatDate(due)}`;
    const next = step ? ` ${step.people.map((p) => p.name).join(' or ')} decides what’s next.` : '';
    pings.push({
      ...base,
      key: `late:${d.id}:${due}:${d.ownerId}`,
      to: d.ownerId,
      text: `${was}.${next} Say where it stands: ${link}`,
    });
    const nobodyYet = step?.level === 'lead' ? '' : ', and nobody has decided what to do about it';
    for (const { id } of step?.people ?? []) {
      pings.push({
        ...base,
        key: `late:${d.id}:${due}:${id}`,
        to: id,
        text: `${was}${nobodyYet}. Please decide within 24 hours: help, cut scope, move the date, or reassign it. ${link}`,
      });
    }
  } else {
    const left = daysBetween(today, due);
    if (left <= RULES.dueSoonDays) {
      const when = left === 0 ? 'today' : left === 1 ? 'tomorrow' : `in ${left} days`;
      pings.push({
        ...base,
        key: `due-soon:${d.id}:${due}`,
        to: d.ownerId,
        fallback,
        text: `**${d.title}** is due ${when}, ${formatDate(due)}. Need more time? Ask before it passes: ${link}`,
      });
    }
  }
  for (const { id } of d.blockerId ? (nextToAct(d, 'blocked', today)?.people ?? []) : []) {
    pings.push({
      ...base,
      key: `blocked:${d.blockerId}:${id}`,
      to: id,
      text: `**${d.title}** is blocked: ${d.blockedReason}. Can you clear this, or point ${d.ownerName} to someone who can? ${link}`,
    });
  }
  if (weekday(today) === 5 && hour >= RULES.updateReminderHour && !updatedThisWeek(d, today)) {
    pings.push({
      ...base,
      key: `update:${d.id}:${weekStart(today)}`,
      to: d.ownerId,
      fallback,
      text: `**${d.title}** has no update this week. Please add one tonight, or it will show as at risk: ${link}`,
    });
  }
  return pings;
}

/** Says only that something is waiting. The details stay in the dashboard. */
async function forFollowUps(db: Db, now: Date, divisionHeads: { id: string }[], appUrl: string) {
  const open = await db
    .select({
      id: t.followUps.id,
      personId: t.followUps.personId,
      handlerId: t.followUps.handlerId,
      openedAt: t.followUps.openedAt,
    })
    .from(t.followUps)
    .where(eq(t.followUps.status, 'open'));
  const text = `Something private is waiting for you in the dashboard: ${appUrl}/follow-ups`;
  return open.flatMap((f): Ping[] => [
    { key: `follow-up:${f.id}:handler`, to: f.handlerId, private: true, text },
    { key: `follow-up:${f.id}:member`, to: f.personId, private: true, text },
    ...(manilaDate(now) > addDays(manilaDate(f.openedAt), RULES.followUpDays)
      ? divisionHeads
          .filter((d) => d.id !== f.personId)
          .map((d) => ({ key: `follow-up:${f.id}:overdue:${d.id}`, to: d.id, private: true, text }))
      : []),
  ]);
}

async function forReviews(
  db: Db,
  now: Date,
  accounts: (typeof t.linkedAccounts.$inferSelect)[],
  yearId: string,
): Promise<Ping[]> {
  const syncedAt = await lastGithubSync(db);
  // Old data could ping people about reviews they've already done.
  if (!syncedAt || hoursBetween(syncedAt, now) > RULES.githubStaleHours) return [];
  const waiting = await db
    .select({
      pr: t.pullRequests,
      leadId: sql<string>`coalesce(${t.projectAssignments.techLeadId}, ${t.projectAssignments.leadId})`,
      teamId: t.projectAssignments.teamId,
    })
    .from(t.pullRequests)
    .innerJoin(t.repos, eq(t.repos.id, t.pullRequests.repoId))
    .innerJoin(t.projects, eq(t.projects.id, t.repos.projectId))
    .innerJoin(
      t.projectAssignments,
      and(
        eq(t.projectAssignments.projectId, t.projects.id),
        eq(t.projectAssignments.officerYearId, yearId),
      ),
    )
    .where(and(eq(t.projects.stage, 'active'), isStuckInReview(now)));
  const byLogin = new Map(accounts.map((a) => [a.githubLogin?.toLowerCase(), a.personId]));
  return waiting.flatMap(({ pr, leadId, teamId }) => {
    const author = byLogin.get(pr.authorLogin.toLowerCase());
    const reviewers = pr.reviewerLogins.flatMap((login) => byLogin.get(login.toLowerCase()) ?? []);
    return [...new Set([...reviewers, leadId])]
      .filter((id) => id !== author)
      .map((to) => ({
        key: `review:${pr.id}:${pr.readyAt.toISOString()}:${to}`,
        to,
        teamId,
        text: `**${pr.title}** has waited over ${RULES.reviewHours} hours for a review: ${pr.url}`,
      }));
  });
}

/** Goes to whoever's turn it is to act. The division head can see every alarm the whole time. */
function forAlarms(teams: TeamCard[], appUrl: string): Ping[] {
  return teams.flatMap(({ project, teamId, alarms }) =>
    alarms.flatMap((alarm): Ping[] => {
      // The Tech Lead already gets one ping for each pull request.
      if (alarm.kind === 'stuck_review' && alarm.level === 'lead') return [];
      return alarm.with.map(({ id }) => ({
        key: `alarm:${alarm.kind}:${project.id}:${alarm.since}:${id}`,
        to: id,
        teamId,
        text: `**${project.name}**: ${alarm.text} ${ASK[alarm.kind]} ${appUrl}/projects/${project.slug}`,
      }));
    }),
  );
}
const ASK: Record<Alarm['kind'], string> = {
  no_plan: 'Please plan at least one story with the team.',
  quiet: 'Please check in with the team, and say what’s in the way.',
  nothing_delivered: 'Please settle with the team what can be finished next.',
  stuck_review: 'Please get these reviewed.',
};

const PROBLEMS = {
  not_ready: 'Not ready',
  late: 'Late',
  blocked: 'Blocked',
  at_risk: 'At risk',
  ready: 'Ready to check',
} as const;

/** Team by team. Each deliverable appears once, under its most serious problem. */
export function summary(
  { shared, teams }: Pick<Teams, 'shared' | 'teams'>,
  open: DeliverableRow[],
  today: string,
  appUrl: string,
): string {
  const line = (label: string, d: DeliverableRow) => {
    const moves =
      d.timesMoved > 0 ? `, moved ${d.timesMoved === 1 ? 'once' : `${d.timesMoved} times`}` : '';
    return `- ${label}: ${d.title} (${d.ownerName ?? 'no owner'}, ${d.dueOn ? `due ${formatDate(d.dueOn)}` : 'no date'}${moves})`;
  };
  const blocks = teams.map((card) => {
    const mine = open
      .filter((d) => d.projectId === card.project.id)
      .map((d) => ({ d, status: statusOf(d, today) }));
    const problems = Object.entries(PROBLEMS).flatMap(([status, label]) =>
      mine.filter((m) => m.status === status).map(({ d }) => line(label, d)),
    );
    const soon = mine.filter(
      ({ d, status }) =>
        (status === 'on_track' || status === 'due_soon') &&
        d.dueOn &&
        daysBetween(today, d.dueOn) <= 7,
    );
    const { launch } = card;
    const lines = [
      ...card.alarms.map((a) => `- ⚠️ ${a.text}`),
      ...problems,
      ...soon.map(({ d }) => line('Due soon', d)),
      ...(card.waitingMerges > 0 ? ['- Merged to main, and nobody has confirmed it’s live'] : []),
      ...(card.isLive || launch ? [] : ['- No launch date yet']),
      ...(launch?.isLate ? [`- Launch is late. It was planned for ${formatDate(launch.on)}`] : []),
    ];
    return [
      `**${card.project.name}** (${card.team ?? 'no team'})`,
      ...(lines.length > 0 ? lines : ['- Nothing is stuck.']),
    ].join('\n');
  });
  const sprint = shared && (shared.current?.title ?? 'No sprint is running');
  return [
    `**Tech division summary, ${formatDate(today)}**${sprint ? ` · ${sprint}` : ''}`,
    ...(blocks.length > 0 ? blocks : ['No project is active.']),
    appUrl,
  ].join('\n\n');
}
