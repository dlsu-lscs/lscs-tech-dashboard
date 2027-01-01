'use client';

import type { ProjectSprints as Data, SprintOverview } from '@lscs/shared';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { Fragment } from 'react';
import { FiAlertCircle, FiCircle, FiInbox, FiUserPlus } from 'react-icons/fi';
import { Load } from '@/components/Load';
import { GithubStale, Notice } from '@/components/Notice';
import { PageTitle, Section } from '@/components/Section';
import { StatCards } from '@/components/StatCards';
import { ProjectSprints } from '@/features/sprints/ProjectSprints';
import { BoardsNotRead } from '@/features/sprints/ProjectSprintsSection';
import { formatDay } from '@/lib/format';
import { sprintsOptions } from '@/lib/queries';

const sum = (all: Data[], of: (p: Data) => number) => all.reduce((n, p) => n + of(p), 0);

export default function SprintsPage() {
  return (
    <>
      <div className="grid gap-2">
        <PageTitle>Sprints</PageTitle>
        <p className="text-muted-foreground">From GitHub. To change a sprint, change it there.</p>
      </div>
      <Load query={useQuery(sprintsOptions())} what="sprints">
        {(overview) => <Overview {...overview} />}
      </Load>
    </>
  );
}

function Overview({
  shared,
  projects,
  without,
  boardsRead,
  githubStale,
  githubSyncedAt,
}: SprintOverview) {
  const open = (p: Data) =>
    p.sprints
      .filter((s) => s.phase === 'current' || s.phase === 'no_end_date')
      .flatMap((s) => s.tickets.filter((t) => t.state === 'open'));
  // Without end dates, zero would look like good news when nobody knows.
  const canTell = projects.some((p) => p.sprints.some((s) => s.phase !== 'no_end_date'));
  const missed = sum(projects, (p) => p.missedOpen);
  const unassigned = sum(projects, (p) => open(p).filter((t) => !t.assigned).length);
  const idle = projects.filter((p) => p.noneRunning);
  const nobodyPlanned = boardsRead && shared !== null && !shared.current;
  const sprint = shared?.current?.title;
  return (
    <>
      {shared?.current && (
        <p>
          Every team is in{' '}
          <a
            href={shared.current.url}
            target="_blank"
            rel="noreferrer"
            className="font-medium underline underline-offset-4"
          >
            {shared.current.title}
          </a>
          , {formatDay(shared.current.startsOn)} to {formatDay(shared.current.endsOn)}.
        </p>
      )}
      {(!boardsRead || githubStale || nobodyPlanned || idle.length > 0) && (
        <div className="grid gap-3">
          {!boardsRead && <BoardsNotRead />}
          {githubStale && <GithubStale syncedAt={githubSyncedAt} />}
          {nobodyPlanned && (
            <Notice>
              No shared sprint is running.
              {shared.last && ` ${shared.last.title} ended ${formatDay(shared.last.endsOn)}.`}{' '}
              {shared.next
                ? `${shared.next.title} starts ${formatDay(shared.next.startsOn)}.`
                : 'Add the next one to the shared board on GitHub.'}
            </Notice>
          )}
          {idle.length > 0 && !nobodyPlanned && (
            <Notice>
              {idle.length === 1 ? '1 active project has ' : `${idle.length} active projects have `}
              {sprint ? `nothing in ${sprint}: ` : 'no sprint running: '}
              {idle.map(({ project }, i) => (
                <Fragment key={project.id}>
                  {i > 0 && ', '}
                  <Link href={`/projects/${project.slug}`} className="underline underline-offset-4">
                    {project.name}
                  </Link>
                </Fragment>
              ))}
              .
            </Notice>
          )}
        </div>
      )}
      {projects.length > 0 ? (
        <StatCards
          stats={[
            {
              label: 'Missed',
              value: canTell ? String(missed) : '?',
              hint: canTell ? 'Sprint is over, still open' : 'Sprints need end dates',
              icon: FiAlertCircle,
              highlight: missed > 0 || !canTell,
            },
            {
              label: 'Open',
              value: String(sum(projects, (p) => open(p).length)),
              hint: 'In running sprints',
              icon: FiCircle,
            },
            {
              label: 'Nobody assigned',
              value: String(unassigned),
              hint: 'In running sprints',
              icon: FiUserPlus,
              highlight: unassigned > 0,
            },
            {
              label: 'Backlog',
              value: String(sum(projects, (p) => p.unplanned.count)),
              hint: 'Open, not in any sprint',
              icon: FiInbox,
            },
          ]}
        />
      ) : (
        <p>
          No sprints yet. Add an Iteration field to a project’s GitHub board, or create a milestone
          with “Sprint” in its name and an end date.
        </p>
      )}
      {projects.map((p) => (
        <Section key={p.project.id} title={p.project.name}>
          <ProjectSprints data={p} />
        </Section>
      ))}
      {without.length > 0 && (
        <Section title="Active projects without sprints">
          <ul className="flex flex-wrap gap-x-4 gap-y-1">
            {without.map((p) => (
              <li key={p.id}>
                <Link href={`/projects/${p.slug}`} className="underline underline-offset-4">
                  {p.name}
                </Link>
              </li>
            ))}
          </ul>
        </Section>
      )}
    </>
  );
}
