'use client';

import { PROJECT_STAGES, type ProjectDetail } from '@lscs/shared';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { DeliverableList } from '@/components/DeliverableList';
import { Fold, Form, LongField, SelectField, TextField } from '@/components/Form';
import { Load } from '@/components/Load';
import { GithubStale } from '@/components/Notice';
import { PageTitle, Section } from '@/components/Section';
import { request } from '@/lib/api';
import { formatInstant, formatWait } from '@/lib/format';
import { projectOptions, projectsOptions } from '@/lib/queries';
import { ProjectSprintsSection } from '@/features/sprints/ProjectSprintsSection';
import { NewDeliverable } from './NewDeliverable';

const STAGE_LABEL = {
  proposed: 'Proposed',
  active: 'Active',
  paused: 'Paused',
  live: 'Live',
  stopped: 'Stopped',
};

export function Project({ slug }: { slug: string }) {
  return (
    <Load query={useQuery(projectOptions(slug))} what="this project">
      {(p) => (
        <>
          <div className="grid gap-2">
            <PageTitle>{p.name}</PageTitle>
            {p.summary && <p className="break-words">{p.summary}</p>}
            <p className="text-sm text-muted-foreground">
              {[STAGE_LABEL[p.stage], p.team ?? 'No team', p.lead && `led by ${p.lead.name}`]
                .filter(Boolean)
                .join(' · ')}
            </p>
            <ul className="flex flex-wrap gap-x-4 gap-y-1">
              <DocLink href={p.liveUrl} missing="No live site">
                Live site
              </DocLink>
              <DocLink href={p.docsUrl} missing="No product page">
                Product page
              </DocLink>
              <DocLink href={p.handoffUrl} missing="No handoff document">
                Handoff document
              </DocLink>
            </ul>
          </div>
          <Section title="Deliverables">
            {p.deliverables.length > 0 ? (
              <DeliverableList items={p.deliverables} showProject={false} />
            ) : (
              <p className="text-muted-foreground">No deliverables yet.</p>
            )}
            {p.can.propose && <NewDeliverable projectId={p.id} />}
          </Section>
          {p.can.propose && p.stories.length > 0 && <Stories p={p} />}
          <ProjectSprintsSection slug={p.slug} />
          <Reviews p={p} />
          <Notes p={p} />
          {p.can.changeStage && <Manage p={p} />}
        </>
      )}
    </Load>
  );
}

function DocLink({
  href,
  missing,
  children,
}: {
  href: string | null;
  missing: string;
  children: ReactNode;
}) {
  return (
    <li>
      {href ? (
        <a href={href} target="_blank" rel="noreferrer" className="underline underline-offset-4">
          {children}
        </a>
      ) : (
        <span className="text-muted-foreground">{missing}</span>
      )}
    </li>
  );
}

/** Added one at a time on purpose, so each gets an owner and a date. */
function Stories({ p }: { p: ProjectDetail }) {
  return (
    <Section title={`New stories on GitHub (${p.stories.length})`}>
      <p className="text-sm text-muted-foreground">
        These aren’t commitments yet. Add one when someone can take it on.
      </p>
      <ul className="grid gap-3">
        {p.stories.map((story) => (
          <li key={story.issues[0]?.id} className="grid gap-3 rounded-xl border bg-card p-4">
            <div className="min-w-0">
              <h3 className="font-medium break-words">{story.title}</h3>
              <ul className="flex flex-wrap gap-x-4 text-sm">
                {story.issues.map((issue) => (
                  <li key={issue.id}>
                    <a
                      href={issue.url}
                      target="_blank"
                      rel="noreferrer"
                      className="underline underline-offset-4"
                    >
                      {issue.label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
            <NewDeliverable projectId={p.id} story={story} />
          </li>
        ))}
      </ul>
    </Section>
  );
}

function Reviews({ p }: { p: ProjectDetail }) {
  return (
    <Section title="Waiting for review">
      {p.githubStale && <GithubStale syncedAt={p.githubSyncedAt} />}
      {p.reviews.length === 0 ? (
        <p className="text-muted-foreground">No pull requests are waiting.</p>
      ) : (
        <ul className="divide-y rounded-lg border bg-card">
          {p.reviews.map((r) => (
            <li key={r.id} className="px-4 py-3">
              <a
                href={r.url}
                target="_blank"
                rel="noreferrer"
                className="break-words underline underline-offset-4"
              >
                {r.title}
              </a>
              <p className="text-sm text-muted-foreground">
                {r.repo} · waiting {formatWait(r.waitingHours)}
              </p>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function Notes({ p }: { p: ProjectDetail }) {
  return (
    <Section title="Where it stands">
      <div className="grid gap-4 sm:grid-cols-2">
        <Note title="What works" text={p.works} />
        <Note title="What’s missing" text={p.missing} />
      </div>
      <p className="text-sm text-muted-foreground">
        {p.notesUpdatedAt ? `Updated ${formatInstant(p.notesUpdatedAt)}.` : 'Never updated.'}
        {p.notesNeedChecking && ' Needs checking.'}
      </p>
      {p.can.edit && (
        <Fold title="Edit">
          <Form
            submit="Save"
            onSubmit={(values) => request('PUT', `/projects/${p.id}/notes`, values)}
          >
            <TextField
              label="What it’s for"
              name="summary"
              defaultValue={p.summary}
              maxLength={500}
            />
            <LongField label="What works" name="works" defaultValue={p.works} maxLength={4000} />
            <LongField
              label="What’s missing"
              name="missing"
              hint="Everyone can see this. For security problems, write “needs attention” and tell the maintainers privately."
              defaultValue={p.missing}
              maxLength={4000}
            />
            <TextField label="Live site" name="liveUrl" type="url" defaultValue={p.liveUrl ?? ''} />
            <TextField
              label="Product page in lscs-docs"
              name="docsUrl"
              type="url"
              defaultValue={p.docsUrl ?? ''}
            />
            <TextField
              label="Handoff document in lscs-docs"
              name="handoffUrl"
              type="url"
              defaultValue={p.handoffUrl ?? ''}
            />
          </Form>
        </Fold>
      )}
    </Section>
  );
}

function Note({ title, text }: { title: string; text: string }) {
  return (
    <div>
      <h3 className="font-medium">{title}</h3>
      {text ? (
        <p className="break-words whitespace-pre-line">{text}</p>
      ) : (
        <p className="text-muted-foreground">Not written yet.</p>
      )}
    </div>
  );
}

function Manage({ p }: { p: ProjectDetail }) {
  return (
    <Section title="Manage">
      <Fold title="Change the stage">
        <Form
          submit="Change stage"
          onSubmit={({ stage, reason }) =>
            request('PATCH', `/projects/${p.id}/stage`, { stage, reason })
          }
        >
          <SelectField
            label="Stage"
            name="stage"
            required
            options={PROJECT_STAGES.filter((s) => s !== p.stage).map((s) => ({
              value: s,
              label: STAGE_LABEL[s],
            }))}
          />
          <TextField label="Reason" name="reason" required maxLength={500} />
        </Form>
      </Fold>
      <Fold title="Choose the team">
        <Load query={useQuery(projectsOptions)} what="teams">
          {({ teams }) => (
            <Form
              submit="Save team"
              onSubmit={({ teamId }) => {
                const lead = teams.find((team) => team.id === teamId)?.lead;
                return request('PUT', `/projects/${p.id}/assignment`, { teamId, leadId: lead?.id });
              }}
            >
              <SelectField
                label="Team"
                name="teamId"
                hint="The team’s lead will lead this project."
                required
                options={teams.map((team) => ({
                  value: team.id,
                  label: `${team.name} (${team.lead?.name ?? 'no lead'})`,
                }))}
              />
            </Form>
          )}
        </Load>
      </Fold>
    </Section>
  );
}
