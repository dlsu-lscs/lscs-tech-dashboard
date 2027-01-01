import type { ProjectDetail, ProjectSummary, Projects, Stage, TeamSummary } from '@lscs/shared';
import { and, asc, count, desc, eq, inArray, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { Database, Db } from '../../db/client.ts';
import * as t from '../../db/schema.ts';
import { conflict, forbidden, notFound } from '../../http/errors.ts';
import { daysBetween, hoursBetween, manilaDate } from '../../time.ts';
import { findDeliverables, toSummary } from '../deliverables/queries.ts';
import { requireHead } from '../deliverables/service.ts';
import type { Actor } from '../people/actor.ts';
import { RULES } from '../settings.ts';
import { findLaunches, findShipping } from './shipping.ts';
import { newStories } from './stories.ts';

type Person = { id: string; name: string } | null;
type ProjectRow = typeof t.projects.$inferSelect & {
  teamId: string | null;
  teamName: string | null;
  lead: Person;
  techLead: Person;
  head: Person;
};
const lead = alias(t.people, 'lead');
const techLead = alias(t.people, 'tech_lead');
const head = alias(t.people, 'head');

export async function loadProjects(
  db: Db,
  yearId: string | null,
  slug?: string,
): Promise<ProjectRow[]> {
  const rows = await db
    .select({
      project: t.projects,
      teamId: t.teams.id,
      teamName: t.teams.name,
      lead: { id: lead.id, name: lead.fullName },
      techLead: { id: techLead.id, name: techLead.fullName },
      head: { id: head.id, name: head.fullName },
    })
    .from(t.projects)
    .leftJoin(
      t.projectAssignments,
      and(
        eq(t.projectAssignments.projectId, t.projects.id),
        sql`${t.projectAssignments.officerYearId} = ${yearId}`,
      ),
    )
    .leftJoin(t.teams, eq(t.teams.id, t.projectAssignments.teamId))
    .leftJoin(lead, eq(lead.id, t.projectAssignments.leadId))
    .leftJoin(techLead, eq(techLead.id, t.projectAssignments.techLeadId))
    .leftJoin(head, eq(head.id, t.projectAssignments.headId))
    .where(slug ? eq(t.projects.slug, slug) : undefined)
    .orderBy(asc(t.projects.name));
  return rows.map(({ project, ...rest }) => ({ ...project, ...rest }));
}

const summarize = (
  p: ProjectRow,
  next: ProjectSummary['next'],
  newStories: number,
): ProjectSummary => ({
  newStories,
  id: p.id,
  slug: p.slug,
  name: p.name,
  summary: p.summary,
  stage: p.stage,
  team: p.teamName,
  lead: p.lead,
  techLead: p.techLead,
  head: p.head,
  liveUrl: p.liveUrl,
  next,
});

export async function listProjects(db: Db, actor: Actor, now: Date): Promise<Projects> {
  const [rows, stories, next, teams] = await Promise.all([
    loadProjects(db, actor.yearId),
    newStories(db, manilaDate(now)),
    db
      .selectDistinctOn([t.deliverables.projectId], {
        projectId: t.deliverables.projectId,
        title: t.deliverables.title,
        dueOn: t.deliverables.dueOn,
      })
      .from(t.deliverables)
      .where(
        and(eq(t.deliverables.acceptance, 'accepted'), sql`${t.deliverables.progress} <> 'done'`),
      )
      .orderBy(t.deliverables.projectId, asc(t.deliverables.dueOn)),
    listTeams(db, actor.yearId),
  ]);
  const nextFor = new Map(next.map((n) => [n.projectId, n]));
  return {
    activeLimit: RULES.activeProjects,
    projects: rows.map((p) => {
      const n = nextFor.get(p.id);
      return summarize(
        p,
        n?.dueOn ? { title: n.title, dueOn: n.dueOn } : null,
        stories.get(p.id)?.length ?? 0,
      );
    }),
    teams,
  };
}

export async function listTeams(db: Db, yearId: string | null): Promise<TeamSummary[]> {
  if (!yearId) return [];
  const [teams, members, active] = await Promise.all([
    db.query.teams.findMany({
      where: eq(t.teams.officerYearId, yearId),
      orderBy: asc(t.teams.name),
    }),
    db
      .select({
        teamId: t.teamMembers.teamId,
        isLead: t.teamMembers.isLead,
        id: t.people.id,
        name: t.people.fullName,
      })
      .from(t.teamMembers)
      .innerJoin(t.teams, eq(t.teams.id, t.teamMembers.teamId))
      .innerJoin(t.people, eq(t.people.id, t.teamMembers.personId))
      .where(eq(t.teams.officerYearId, yearId))
      .orderBy(asc(t.people.fullName)),
    db
      .select({ teamId: t.projectAssignments.teamId, name: t.projects.name })
      .from(t.projectAssignments)
      .innerJoin(t.projects, eq(t.projects.id, t.projectAssignments.projectId))
      .where(and(eq(t.projectAssignments.officerYearId, yearId), eq(t.projects.stage, 'active'))),
  ]);
  return teams.map((team) => {
    const inTeam = members.filter((m) => m.teamId === team.id);
    const lead = inTeam.find((m) => m.isLead);
    return {
      id: team.id,
      name: team.name,
      currentWork: team.currentWork ?? '',
      activeProject: active.find((a) => a.teamId === team.id)?.name ?? null,
      lead: lead ? { id: lead.id, name: lead.name } : null,
      members: inTeam.map(({ id, name }) => ({ id, name })),
      discordChannelId: team.discordChannelId,
    };
  });
}

export async function lastGithubSync(db: Db): Promise<Date | null> {
  const run = await db.query.syncRuns.findFirst({
    where: and(eq(t.syncRuns.source, 'github'), eq(t.syncRuns.ok, true)),
    orderBy: desc(t.syncRuns.startedAt),
  });
  return run?.finishedAt ?? null;
}

export async function projectDetail(
  db: Db,
  actor: Actor,
  slug: string,
  now: Date,
): Promise<ProjectDetail> {
  const [project] = await loadProjects(db, actor.yearId, slug);
  if (!project) throw notFound();
  const today = manilaDate(now);
  const [stories, deliverables, reviews, syncedAt, shipping, launches] = await Promise.all([
    newStories(db, today, project.id).then((found) => found.get(project.id) ?? []),
    findDeliverables(db, actor.yearId, eq(t.deliverables.projectId, project.id)),
    db
      .select({
        id: t.pullRequests.id,
        title: t.pullRequests.title,
        url: t.pullRequests.url,
        number: t.pullRequests.number,
        repo: t.repos.fullName,
        readyAt: t.pullRequests.readyAt,
      })
      .from(t.pullRequests)
      .innerJoin(t.repos, eq(t.repos.id, t.pullRequests.repoId))
      .where(
        and(
          eq(t.repos.projectId, project.id),
          eq(t.pullRequests.state, 'open'),
          eq(t.pullRequests.draft, false),
          eq(t.pullRequests.bot, false),
          sql`${t.pullRequests.firstReviewAt} is null`,
        ),
      )
      .orderBy(asc(t.pullRequests.readyAt))
      .limit(50),
    lastGithubSync(db),
    findShipping(db, project.id),
    findLaunches(db, today, project.id),
  ]);
  const next = deliverables.find((d) => d.acceptance === 'accepted' && d.progress !== 'done');
  const launch = launches.get(project.id) ?? null;
  const heads = actor.headsProjects.has(project.id);
  const runs = actor.leadsProjects.has(project.id) || heads;
  return {
    ...summarize(
      project,
      next?.dueOn ? { title: next.title, dueOn: next.dueOn } : null,
      stories.length,
    ),
    stories,
    shipping: shipping.get(project.id) ?? { lastAt: null, waiting: null },
    launch,
    works: project.works,
    missing: project.missing,
    notesUpdatedAt: project.notesUpdatedAt?.toISOString() ?? null,
    notesNeedChecking:
      !project.notesUpdatedAt ||
      daysBetween(manilaDate(project.notesUpdatedAt), today) > RULES.notesStaleDays,
    docsUrl: project.docsUrl,
    handoffUrl: project.handoffUrl,
    deliverables: deliverables.map((d) => toSummary(d, actor, today)),
    reviews: reviews.map(({ readyAt, repo, number, ...review }) => ({
      ...review,
      repo: `${repo.split('/')[1]}#${number}`,
      waitingHours: Math.floor(hoursBetween(readyAt, now)),
    })),
    githubSyncedAt: syncedAt?.toISOString() ?? null,
    githubStale: !syncedAt || hoursBetween(syncedAt, now) > RULES.githubStaleHours,
    can: {
      edit: runs || actor.isDivisionHead,
      propose: project.stage === 'active' && (runs || actor.isHead || actor.isDivisionHead),
      changeStage: actor.isDivisionHead,
      // The team sets it once. After that, moving it is their head's call.
      setLaunch:
        !project.liveUrl && (launch ? heads || actor.isDivisionHead : runs || actor.isDivisionHead),
    },
  };
}

export async function createProject(
  db: Db,
  actor: Actor,
  input: { name: string; slug: string; summary: string },
) {
  if (!actor.isDivisionHead) throw forbidden();
  const [created] = await db
    .insert(t.projects)
    .values(input)
    .onConflictDoNothing()
    .returning({ slug: t.projects.slug });
  if (!created) throw conflict('A project already uses that short name.');
  return created;
}

export async function saveNotes(
  db: Db,
  actor: Actor,
  id: string,
  input: Partial<typeof t.projects.$inferInsert>,
  now: Date,
) {
  const runs = actor.leadsProjects.has(id) || actor.headsProjects.has(id);
  if (!actor.isDivisionHead && !runs) throw forbidden();
  const saved = await db
    .update(t.projects)
    .set({ ...input, notesUpdatedAt: now })
    .where(eq(t.projects.id, id))
    .returning({ id: t.projects.id });
  if (saved.length === 0) throw notFound();
}

export async function assign(
  db: Database,
  actor: Actor,
  projectId: string,
  input: { teamId: string; leadId: string; techLeadId: string; headId: string },
) {
  if (!actor.isDivisionHead) throw forbidden();
  const yearId = actor.yearId;
  if (!yearId) throw conflict('Set up the officer year first.');
  await db.transaction(async (tx) => {
    // The same lock as changing a stage, so the one-team-one-project check holds.
    await tx
      .select({ id: t.officerYears.id })
      .from(t.officerYears)
      .where(eq(t.officerYears.id, yearId))
      .for('update');
    const project = await tx.query.projects.findFirst({ where: eq(t.projects.id, projectId) });
    if (!project) throw notFound();
    const wanted = [...new Set([input.leadId, input.techLeadId])];
    const members = await tx
      .select({ id: t.teamMembers.personId })
      .from(t.teamMembers)
      .innerJoin(t.teams, eq(t.teams.id, t.teamMembers.teamId))
      .where(
        and(
          eq(t.teamMembers.teamId, input.teamId),
          inArray(t.teamMembers.personId, wanted),
          eq(t.teams.officerYearId, yearId),
        ),
      );
    if (members.length !== wanted.length) {
      throw conflict('The Project Manager and Tech Lead have to be on that team.');
    }
    await requireHead(tx, input.headId, yearId);
    if (project.stage === 'active') await requireFreeTeam(tx, yearId, input.teamId, projectId);
    await tx
      .insert(t.projectAssignments)
      .values({ projectId, officerYearId: yearId, ...input })
      .onConflictDoUpdate({
        target: [t.projectAssignments.projectId, t.projectAssignments.officerYearId],
        set: input,
      });
  });
}

async function requireFreeTeam(db: Db, yearId: string, teamId: string, projectId: string) {
  const [busy] = await db
    .select({ name: t.projects.name })
    .from(t.projectAssignments)
    .innerJoin(t.projects, eq(t.projects.id, t.projectAssignments.projectId))
    .where(
      and(
        eq(t.projectAssignments.officerYearId, yearId),
        eq(t.projectAssignments.teamId, teamId),
        eq(t.projects.stage, 'active'),
        sql`${t.projects.id} <> ${projectId}`,
      ),
    );
  if (busy) throw conflict(`That team is already working on ${busy.name}.`);
}

export async function changeStage(
  db: Database,
  actor: Actor,
  projectId: string,
  input: { stage: Stage; reason: string },
) {
  if (!actor.isDivisionHead) throw forbidden();
  const yearId = actor.yearId;
  if (!yearId) throw conflict('Set up the officer year first.');
  await db.transaction(async (tx) => {
    // Everyone changing a stage waits here, so two people can't both take the last slot.
    await tx
      .select({ id: t.officerYears.id })
      .from(t.officerYears)
      .where(eq(t.officerYears.id, yearId))
      .for('update');
    const project = await tx.query.projects.findFirst({ where: eq(t.projects.id, projectId) });
    if (!project) throw notFound();
    if (project.stage === input.stage) return; // Sent twice.

    if (input.stage === 'active') {
      const assignment = await tx.query.projectAssignments.findFirst({
        where: and(
          eq(t.projectAssignments.projectId, projectId),
          eq(t.projectAssignments.officerYearId, yearId),
        ),
      });
      if (!assignment) throw conflict('Give this project a team and name who runs it first.');
      await requireFreeTeam(tx, yearId, assignment.teamId, projectId);
      const [active] = await tx
        .select({ n: count() })
        .from(t.projects)
        .where(eq(t.projects.stage, 'active'));
      if ((active?.n ?? 0) >= RULES.activeProjects) {
        throw conflict(
          `There are already ${RULES.activeProjects} active projects. Pause, stop or launch one first.`,
        );
      }
    }
    await tx.update(t.projects).set({ stage: input.stage }).where(eq(t.projects.id, projectId));
    await tx.insert(t.projectStageChanges).values({
      projectId,
      fromStage: project.stage,
      toStage: input.stage,
      reason: input.reason,
      changedById: actor.id,
    });
  });
}

export async function linkableIssues(db: Db, projectId: string) {
  const rows = await db
    .select({
      id: t.issues.id,
      number: t.issues.number,
      title: t.issues.title,
      url: t.issues.url,
      open: t.issues.open,
      deliverableId: t.issues.deliverableId,
      repo: t.repos.fullName,
    })
    .from(t.issues)
    .innerJoin(t.repos, eq(t.repos.id, t.issues.repoId))
    .where(and(eq(t.repos.projectId, projectId), eq(t.issues.open, true)))
    .orderBy(asc(t.repos.fullName), desc(t.issues.number))
    .limit(200);
  return rows.map(({ repo, number, ...issue }) => ({
    ...issue,
    label: `${repo.split('/')[1]}#${number}`,
  }));
}
