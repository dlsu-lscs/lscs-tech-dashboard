import type { Alarm, TeamCard, Teams } from '@lscs/shared';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { FiAlertCircle, FiCheckCircle, FiCircle } from 'react-icons/fi';
import { GithubStale, Notice } from '@/components/Notice';
import { LaunchText } from '@/features/projects/Delivery';
import { BoardsNotRead } from '@/features/sprints/ProjectSprintsSection';
import { formatDay, formatInstant, plural } from '@/lib/format';

/** One card for each active project: its alarms, its sprint, and what it owes. */
export function TeamCards({ shared, boardsRead, githubStale, githubSyncedAt, teams }: Teams) {
  if (teams.length === 0) return <p className="text-muted-foreground">No project is active.</p>;
  return (
    <div className="grid gap-4">
      {githubStale && <GithubStale syncedAt={githubSyncedAt} />}
      {!boardsRead && <BoardsNotRead />}
      {shared?.current ? (
        <p>
          <span className="font-medium">{shared.current.title}</span> ends{' '}
          {formatDay(shared.current.endsOn)}.
        </p>
      ) : (
        <Notice>
          {shared
            ? `No sprint is running. ${
                shared.next
                  ? `${shared.next.title} starts ${formatDay(shared.next.startsOn)}.`
                  : 'Add the next one to the shared board on GitHub.'
              }`
            : 'The shared sprint board isn’t set up yet, so nobody is warned when a team has no plan.'}
        </Notice>
      )}
      <ul className="grid gap-4 @3xl/main:grid-cols-2">
        {teams.map((card) => (
          <li key={card.project.id} className="min-w-0">
            <Team card={card} sprint={shared?.current?.title} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function Team({ card, sprint }: { card: TeamCard; sprint: string | undefined }) {
  const { project, team, lead, alarms, plan, stuck } = card;
  const problems = [
    stuck.late > 0 && `${stuck.late} late`,
    stuck.needsDecision > 0 && `${stuck.needsDecision} waiting for a decision`,
    stuck.blocked > 0 && `${stuck.blocked} blocked`,
    stuck.notReady > 0 && `${stuck.notReady} not ready`,
    stuck.ready > 0 && `${stuck.ready} to check`,
  ].filter(Boolean);
  return (
    <article className="grid h-full content-start gap-4 rounded-xl border bg-card p-4">
      <div className="min-w-0">
        <h2 className="font-semibold break-words">
          <Link href={`/projects/${project.slug}`} className="underline-offset-4 hover:underline">
            {project.name}
          </Link>
        </h2>
        <p className="text-sm break-words text-muted-foreground">
          {[team ?? 'No team', lead ? `${lead.name}, Project Manager` : 'No Project Manager'].join(
            ' · ',
          )}
        </p>
      </div>
      {alarms.length > 0 && (
        <ul className="grid gap-2">
          {alarms.map((alarm) => (
            <AlarmRow key={alarm.kind} alarm={alarm} />
          ))}
        </ul>
      )}
      <dl className="grid gap-3 text-sm">
        {plan && (
          <Fact label={`In ${sprint ?? 'this sprint'}`}>
            <Plan plan={plan} />
          </Fact>
        )}
        <Fact label="Stuck">{problems.length > 0 ? problems.join(', ') : 'Nothing'}</Fact>
        <Fact label="Last shipped">
          {card.shippedAt ? formatInstant(card.shippedAt) : 'Nothing confirmed yet'}
          {card.waitingMerges > 0 && (
            <span className="text-gold-text">
              {' '}
              · {plural(card.waitingMerges, 'merge')} to confirm
            </span>
          )}
        </Fact>
        <Fact label="Launch">
          <LaunchText isLive={card.isLive} launch={card.launch} />
        </Fact>
        {!card.hasRepos && (
          <Fact label="GitHub">
            <span className="text-gold-text">No repo is connected</span>
          </Fact>
        )}
      </dl>
    </article>
  );
}

const Fact = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="min-w-0">
    <dt className="text-muted-foreground">{label}</dt>
    <dd className="break-words">{children}</dd>
  </div>
);

function AlarmRow({ alarm }: { alarm: Alarm }) {
  const names = alarm.with.map((p) => p.name).join(' or ');
  return (
    <li className="flex gap-2 rounded-lg border border-brand/40 bg-brand/10 px-3 py-2 text-sm">
      <FiAlertCircle aria-hidden className="mt-0.5 shrink-0 text-gold-text" />
      <div className="min-w-0 break-words">
        <p className="font-medium text-gold-text">{alarm.text}</p>
        <p>
          Since {formatDay(alarm.since)}.{' '}
          {names ? `${names} acts next.` : 'Nobody is named to act on this.'}
        </p>
      </div>
    </li>
  );
}

function Plan({ plan }: { plan: NonNullable<TeamCard['plan']> }) {
  const { stories, otherIssues } = plan;
  if (stories.length === 0 && otherIssues === 0) return 'Nothing planned';
  return (
    <>
      <ul className="grid gap-1">
        {stories.map((story) => (
          <li key={story.url} className="flex gap-2">
            {story.done ? (
              <FiCheckCircle aria-hidden className="mt-0.5 shrink-0 text-muted-foreground" />
            ) : (
              <FiCircle aria-hidden className="mt-0.5 shrink-0 text-muted-foreground" />
            )}
            <span className="min-w-0 break-words">
              <a
                href={story.url}
                target="_blank"
                rel="noreferrer"
                className="underline-offset-4 hover:underline"
              >
                {story.title}
              </a>{' '}
              <span className="text-muted-foreground">({story.done ? 'closed' : 'open'})</span>
            </span>
          </li>
        ))}
      </ul>
      {otherIssues > 0 && (
        <p className="text-muted-foreground">
          {stories.length > 0 ? 'And ' : ''}
          {plural(otherIssues, stories.length > 0 ? 'other issue' : 'issue')}
          {stories.length === 0 && ', but no story'}
        </p>
      )}
    </>
  );
}
