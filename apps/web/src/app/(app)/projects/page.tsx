'use client';

import type { ProjectSummary, Stage } from '@lscs/shared';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { Load } from '@/components/Load';
import { PageTitle, Section } from '@/components/Section';
import { NewProject } from '@/features/projects/NewProject';
import { formatDay, plural } from '@/lib/format';
import { meOptions, projectsOptions } from '@/lib/queries';

const GROUPS: { stage: Stage; title: string }[] = [
  { stage: 'active', title: 'Active' },
  { stage: 'proposed', title: 'Proposed' },
  { stage: 'paused', title: 'Paused' },
  { stage: 'live', title: 'Live' },
  { stage: 'stopped', title: 'Stopped' },
];

export default function ProjectsPage() {
  const { data: me } = useQuery(meOptions);
  return (
    <>
      <PageTitle>Projects</PageTitle>
      <Load query={useQuery(projectsOptions)} what="projects">
        {({ projects, teams, activeLimit }) => (
          <>
            {projects.length === 0 && <p>No projects yet.</p>}
            {GROUPS.map(({ stage, title }) => {
              const found = projects.filter((p) => p.stage === stage);
              if (found.length === 0) return null;
              return (
                <Section
                  key={stage}
                  title={
                    stage === 'active' ? `${title} (${found.length} of ${activeLimit})` : title
                  }
                >
                  <ul className="grid gap-3 @xl/main:grid-cols-2 @5xl/main:grid-cols-3">
                    {found.map((p) => (
                      <ProjectCard key={p.id} project={p} />
                    ))}
                  </ul>
                </Section>
              );
            })}
            {me?.roles.divisionHead && <NewProject />}
            <Section title="Teams">
              {teams.length === 0 ? (
                <p className="text-muted-foreground">No teams yet.</p>
              ) : (
                <ul className="grid gap-3 @xl/main:grid-cols-2 @5xl/main:grid-cols-3">
                  {teams.map((team) => (
                    <li key={team.id} className="rounded-xl border bg-card p-4">
                      <p className="font-medium">{team.name}</p>
                      <p className="text-sm text-muted-foreground">
                        {team.activeProject
                          ? `Working on ${team.activeProject}`
                          : team.currentWork || 'Nothing assigned'}
                        {team.lead && ` · Led by ${team.lead.name}`}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </Section>
          </>
        )}
      </Load>
    </>
  );
}

function ProjectCard({ project: p }: { project: ProjectSummary }) {
  return (
    <li className="grid content-start gap-1 rounded-xl border bg-card p-4">
      <Link
        href={`/projects/${p.slug}`}
        className="w-fit font-medium underline-offset-4 hover:underline"
      >
        {p.name}
      </Link>
      {p.summary && <p className="text-sm break-words">{p.summary}</p>}
      <p className="text-sm text-muted-foreground">
        {p.team ? `${p.team}${p.lead ? `, led by ${p.lead.name}` : ''}` : 'No team'}
      </p>
      {p.stage === 'active' && (
        <p className="text-sm break-words">
          {p.next
            ? `Next: ${p.next.title}, due ${formatDay(p.next.dueOn)}`
            : 'No accepted work yet'}
        </p>
      )}
      {p.stage === 'active' && p.newStories > 0 && (
        <p className="text-sm text-gold-text">
          {plural(p.newStories, 'new story', 'new stories')} on GitHub
        </p>
      )}
    </li>
  );
}
