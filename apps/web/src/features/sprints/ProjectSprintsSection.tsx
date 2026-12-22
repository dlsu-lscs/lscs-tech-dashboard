'use client';

import { useQuery } from '@tanstack/react-query';
import { Load } from '@/components/Load';
import { Notice } from '@/components/Notice';
import { Section } from '@/components/Section';
import { sprintsOptions } from '@/lib/queries';
import { ProjectSprints } from './ProjectSprints';

export const BoardsNotRead = () => (
  <Notice>
    The dashboard can’t see GitHub project boards yet, so sprints kept there are missing.
  </Notice>
);

export function ProjectSprintsSection({ slug }: { slug: string }) {
  return (
    <Section title="Sprints">
      <Load query={useQuery(sprintsOptions(slug))} what="sprints">
        {({ projects: [found], boardsRead, githubSyncedAt }) => (
          <>
            {!boardsRead && <BoardsNotRead />}
            {found ? (
              <ProjectSprints data={found} />
            ) : (
              <p className="text-muted-foreground">
                {boardsRead && githubSyncedAt
                  ? 'This project doesn’t use sprints.'
                  : 'No sprints were found.'}
              </p>
            )}
          </>
        )}
      </Load>
    </Section>
  );
}
