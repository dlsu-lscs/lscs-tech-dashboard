import type { SprintOverview, SprintView, Ticket, TicketState } from '@lscs/shared';
import { asc, eq } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import * as t from '../../db/schema.ts';
import { notFound } from '../../http/errors.ts';
import { BOARDS_NOT_READ } from '../../integrations/github-sprints.ts';
import { lastSuccess } from '../../integrations/github.ts';
import { hoursBetween, manilaDate } from '../../time.ts';
import type { Actor } from '../people/actor.ts';
import { RULES } from '../settings.ts';
import { sharedSprints } from './shared.ts';
import { lastDay, phaseOf, ticketState } from './status.ts';

const PHASES = ['current', 'no_end_date', 'ended', 'upcoming'] as const;
const isActive = (v: { project: { stage: string } }) => v.project.stage === 'active';
const STATES: TicketState[] = ['missed', 'open', 'moved', 'dropped', 'done'];

/** Sprints on GitHub and what happened to each one's issues, for one project or all of them. */
export async function sprintOverview(
  db: Db,
  actor: Actor,
  now: Date,
  slug?: string,
): Promise<SprintOverview> {
  const today = manilaDate(now);
  const [projects, issues, stays, accounts, lastSync, shared] = await Promise.all([
    db.query.projects.findMany({
      where: slug ? eq(t.projects.slug, slug) : undefined,
      orderBy: asc(t.projects.name),
    }),
    db
      .select({ issue: t.issues, repo: t.repos.fullName, projectId: t.repos.projectId })
      .from(t.issues)
      .innerJoin(t.repos, eq(t.repos.id, t.issues.repoId))
      .innerJoin(t.projects, eq(t.projects.id, t.repos.projectId))
      .where(slug ? eq(t.projects.slug, slug) : undefined)
      .orderBy(asc(t.repos.fullName), asc(t.issues.number)),
    db
      .select({ stay: t.sprintIssues, sprint: t.sprints })
      .from(t.sprintIssues)
      .innerJoin(t.sprints, eq(t.sprints.id, t.sprintIssues.sprintId))
      .orderBy(asc(t.sprints.endsOn), asc(t.sprints.id)),
    db
      .select({
        login: t.linkedAccounts.githubLogin,
        personId: t.people.id,
        name: t.people.fullName,
      })
      .from(t.linkedAccounts)
      .innerJoin(t.people, eq(t.people.id, t.linkedAccounts.personId)),
    lastSuccess(db, 'github'),
    sharedSprints(db, today),
  ]);
  if (slug && projects.length === 0) throw notFound();
  const boardsRead = lastSync?.message !== BOARDS_NOT_READ;
  const personOf = new Map(accounts.map((a) => [a.login?.toLowerCase(), a]));
  const staysOf = Map.groupBy(stays, (s) => s.stay.issueId);

  const view = (project: (typeof projects)[number]) => {
    // The same people who see late deliverables see whose issue was missed.
    const manages = actor.isDivisionHead || actor.isHead || actor.leadsProjects.has(project.id);
    const found = new Map<string, SprintView>();
    const endOf = new Map<string, string>();
    /** Sprints that still have an issue in them. */
    const inUse = new Set<string>();
    const unplanned: Ticket[] = [];
    const missedOpen = new Set<number>();
    let unplannedCount = 0;

    for (const { issue, repo } of issues.filter((i) => i.projectId === project.id)) {
      const all = (staysOf.get(issue.id) ?? []).map(({ stay, sprint }) => ({
        sprint,
        isIn: !stay.leftAt,
        state: ticketState(sprint, { ...issue, leftAt: stay.leftAt }, today),
      }));
      const missedIn = all.filter((s) => s.state === 'missed');
      if (issue.open && missedIn.length > 0) missedOpen.add(issue.id);
      const people = issue.assigneeLogins.map((login) => ({
        login,
        ...personOf.get(login.toLowerCase()),
      }));
      const showNames =
        manages || missedIn.length === 0 || people.some((p) => p.personId === actor.id);
      const base = {
        id: issue.id,
        label: `${repo.split('/')[1]}#${issue.number}`,
        title: issue.title,
        url: issue.url,
        open: issue.open,
        assigned: people.length > 0,
        assignees: showNames ? people.map((p) => p.name ?? `@${p.login}`) : [],
      };
      if (issue.open && !all.some((s) => s.isIn)) {
        unplannedCount += 1;
        if (unplanned.length < RULES.unplannedShown) {
          unplanned.push({ ...base, state: 'open', nowIn: null, finishedOn: null, missedIn: [] });
        }
      }
      for (const { sprint, state, isIn } of all) {
        if (isIn) inUse.add(sprint.id);
        endOf.set(sprint.id, lastDay(sprint) ?? '');
        const sprintView = found.get(sprint.id) ?? {
          id: sprint.id,
          title: sprint.title,
          source: sprint.source,
          url: sprint.url,
          startsOn: sprint.startsOn,
          endsOn: sprint.endsOn,
          movedFrom: sprint.firstEndsOn !== sprint.endsOn ? sprint.firstEndsOn : null,
          phase: phaseOf(sprint, today),
          tickets: [],
        };
        found.set(sprint.id, sprintView);
        sprintView.tickets.push({
          ...base,
          state,
          nowIn: all.find((s) => s.isIn && s.sprint.id !== sprint.id)?.sprint.title ?? null,
          finishedOn: issue.closedAt && !issue.dropped ? manilaDate(issue.closedAt) : null,
          missedIn: missedIn.filter((s) => s.sprint.id !== sprint.id).map((s) => s.sprint.title),
        });
      }
    }
    const sprints = [...found.values()];
    for (const { tickets } of sprints) {
      tickets.sort(
        (a, b) =>
          STATES.indexOf(a.state) - STATES.indexOf(b.state) || Number(b.open) - Number(a.open),
      );
    }
    const order = (s: SprintView) => PHASES.indexOf(s.phase);
    const when = (s: SprintView) => endOf.get(s.id) ?? '';
    sprints.sort(
      (a, b) =>
        order(a) - order(b) ||
        // The latest one that ended comes first, and the nearest one coming up.
        (a.phase === 'ended' ? when(b).localeCompare(when(a)) : when(a).localeCompare(when(b))),
    );
    const last = sprints.find((s) => s.phase === 'ended');
    const current = shared?.current;
    const isPlanned = current
      ? inUse.has(current.id)
      : sprints.some((s) => s.phase !== 'ended' && inUse.has(s.id));
    const usesSprints = shared !== null || sprints.length > 0;
    const isIdle = project.stage === 'active' && usesSprints && !isPlanned && boardsRead;
    return {
      noneRunning: isIdle
        ? {
            missingFrom: current?.title ?? null,
            last: last ? { title: last.title, endedOn: when(last) } : null,
          }
        : null,
      project: { id: project.id, slug: project.slug, name: project.name, stage: project.stage },
      sprints,
      missedOpen: missedOpen.size,
      unplanned: { count: unplannedCount, tickets: unplanned },
    };
  };
  const views = projects.map(view);
  const isShown = (v: (typeof views)[number]) => v.sprints.length > 0 || v.noneRunning;
  const used = views.filter(isShown);
  return {
    shared,
    projects: used.sort((a, b) => Number(isActive(b)) - Number(isActive(a))),
    without: views.filter((v) => !isShown(v) && (slug || isActive(v))).map((v) => v.project),
    boardsRead,
    githubSyncedAt: lastSync?.finishedAt?.toISOString() ?? null,
    githubStale:
      !lastSync?.finishedAt || hoursBetween(lastSync.finishedAt, now) > RULES.githubStaleHours,
  };
}
