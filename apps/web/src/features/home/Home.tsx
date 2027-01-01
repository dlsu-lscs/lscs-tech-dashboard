'use client';

import type { DeliverableSummary, Me } from '@lscs/shared';
import { useQuery } from '@tanstack/react-query';
import { cn } from 'cn';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  FiAlertCircle,
  FiAward,
  FiCalendar,
  FiFolder,
  FiList,
  FiSlash,
  FiUserPlus,
} from 'react-icons/fi';
import { DeliverableList } from '@/components/DeliverableList';
import { Load } from '@/components/Load';
import { PageTitle, Section } from '@/components/Section';
import { StatCards } from '@/components/StatCards';
import { statusLabel } from '@/components/StatusBadge';
import { plural } from '@/lib/format';
import { attentionOptions, meOptions, projectsOptions, teamsOptions } from '@/lib/queries';
import { TeamCards } from './TeamCards';

export function Home() {
  return (
    <Load query={useQuery(meOptions)} what="your home page">
      {(me) => {
        const { lead, head, divisionHead } = me.roles;
        return lead || head || divisionHead ? <LeaderHome me={me} /> : <MemberHome me={me} />;
      }}
    </Load>
  );
}

function MemberHome({ me }: { me: Me }) {
  return (
    <>
      <PageTitle>Your commitments</PageTitle>
      <StatCards
        stats={[
          {
            label: 'Open',
            value: String(me.commitments.length),
            hint: 'Not finished yet',
            icon: FiList,
          },
          {
            label: 'Extensions left',
            value: `${me.extensionsLeft} of ${me.extensionsPerTerm}`,
            hint: 'This term',
            icon: FiCalendar,
          },
          {
            label: 'Kept',
            value: String(me.keptThisYear),
            hint: 'Finished on time this officer year',
            icon: FiAward,
          },
        ]}
      />
      <Commitments me={me} />
    </>
  );
}

function Commitments({ me }: { me: Me }) {
  return me.commitments.length > 0 ? (
    <DeliverableList items={me.commitments} />
  ) : (
    <p className="text-muted-foreground">You have no open commitments.</p>
  );
}

function LeaderHome({ me }: { me: Me }) {
  return (
    <>
      <PageTitle>Teams</PageTitle>
      <Load query={useQuery(teamsOptions)} what="the teams">
        {(teams) => <TeamCards {...teams} />}
      </Load>
      <Section title="What needs attention">
        <Load query={useQuery(attentionOptions)} what="what needs attention">
          {(items) => <Attention items={items} />}
        </Load>
      </Section>
      <Section title="Your commitments">
        <Commitments me={me} />
      </Section>
    </>
  );
}

type Filter = 'all' | 'decide' | DeliverableSummary['status'];
const matches = (filter: Filter) => (d: DeliverableSummary) =>
  filter === 'all' || (filter === 'decide' ? d.needsDecision : d.status === filter);

function Attention({ items }: { items: DeliverableSummary[] }) {
  const params = useSearchParams();
  const { data: projects } = useQuery(projectsOptions);
  const count = (filter: Filter) => items.filter(matches(filter)).length;
  const active = projects?.projects.filter((p) => p.stage === 'active').length ?? 0;
  const over = projects ? active - projects.activeLimit : 0;

  // Only offers filters that would show something.
  const filters: { key: Filter; label: string }[] = [
    { key: 'all', label: 'All' },
    { key: 'decide', label: 'Needs a decision' },
    ...[...new Set(items.map((d) => d.status))].map((key) => ({ key, label: statusLabel(key) })),
  ];
  const asked = params.get('show');
  const current = filters.find((f) => f.key === asked)?.key ?? 'all';
  const shown = items.filter(matches(current));
  const [notReady, decide, blocked] = [count('not_ready'), count('decide'), count('blocked')];
  return (
    <>
      <StatCards
        stats={[
          {
            label: 'Not ready',
            value: String(notReady),
            hint: 'No owner, no date, or not accepted',
            icon: FiUserPlus,
            highlight: notReady > 0,
            href: '/?show=not_ready',
          },
          {
            label: 'Needs a decision',
            value: String(decide),
            hint: 'Late, and nobody has decided',
            icon: FiAlertCircle,
            highlight: decide > 0,
            href: '/?show=decide',
          },
          {
            label: 'Blocked',
            value: String(blocked),
            hint: 'Waiting on something',
            icon: FiSlash,
            highlight: blocked > 0,
            href: '/?show=blocked',
          },
          {
            label: 'Active projects',
            value: projects ? `${active} of ${projects.activeLimit}` : '–',
            hint: !projects
              ? 'Not loaded'
              : over > 0
                ? `${over} over the limit`
                : `${plural(projects.projects.length, 'project')} in total`,
            highlight: over > 0,
            icon: FiFolder,
            href: '/projects',
          },
        ]}
      />
      {items.length === 0 ? (
        <p>Nothing needs your attention right now.</p>
      ) : (
        <div className="grid gap-3">
          <nav aria-label="Filter">
            <ul className="flex flex-wrap gap-1.5">
              {filters.map(({ key, label }) => (
                <li key={key}>
                  <Link
                    href={key === 'all' ? '/' : `/?show=${key}`}
                    scroll={false}
                    aria-current={key === current ? 'true' : undefined}
                    className={cn(
                      'inline-flex h-9 items-center gap-2 rounded-md border px-3 text-sm font-medium',
                      key === current
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'hover:bg-accent',
                    )}
                  >
                    {label}
                    <span
                      className={cn('tabular-nums', key !== current && 'text-muted-foreground')}
                    >
                      {count(key)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          {shown.length > 0 ? (
            <DeliverableList items={shown} />
          ) : (
            <p className="text-muted-foreground">Nothing here right now.</p>
          )}
        </div>
      )}
    </>
  );
}
