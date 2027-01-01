'use client';

import type { DeliverableDetail, HistoryItem, IssueRef } from '@lscs/shared';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { Fold } from '@/components/Form';
import { Load } from '@/components/Load';
import { Notice } from '@/components/Notice';
import { PageTitle, Section } from '@/components/Section';
import { StatusBadge } from '@/components/StatusBadge';
import { formatDay, formatInstant, plural } from '@/lib/format';
import { deliverableOptions } from '@/lib/queries';
import { Actions } from './Actions';

export function Deliverable({ id }: { id: string }) {
  return (
    <Load query={useQuery(deliverableOptions(id))} what="this deliverable">
      {(d) => (
        <>
          <div className="grid gap-2">
            <Link
              href={`/projects/${d.project.slug}`}
              className="w-fit text-sm text-muted-foreground underline underline-offset-4"
            >
              {d.project.name}
            </Link>
            <PageTitle>{d.title}</PageTitle>
            <div className="w-fit">
              <StatusBadge status={d.status} />
            </div>
          </div>
          <div className="grid items-start gap-6 @4xl/main:grid-cols-[minmax(0,1fr)_20rem]">
            <aside className="@4xl/main:order-last">
              <Facts d={d} />
            </aside>
            <div className="grid min-w-0 gap-6">
              <Actions d={d} />
              <Section title="GitHub issues">
                {d.assignedOnGithub.length > 0 && (
                  <Notice>
                    On GitHub, this is assigned to{' '}
                    {d.assignedOnGithub.map((login) => `@${login}`).join(' and ')}. {d.owner?.name}{' '}
                    still owns it here until it’s given to someone else.
                  </Notice>
                )}
                {d.issues.length === 0 ? (
                  <p className="text-muted-foreground">No linked issues.</p>
                ) : (
                  <>
                    <Issues items={d.issues} />
                    {d.status !== 'done' && (
                      <p className="text-sm text-muted-foreground">
                        This is marked as done when the Project Manager closes it on GitHub.
                      </p>
                    )}
                  </>
                )}
                {d.parts.length > 0 && (
                  <Fold
                    title={`Smaller issues (${d.parts.filter((i) => !i.open).length} of ${d.parts.length} closed)`}
                  >
                    <Issues items={d.parts} />
                  </Fold>
                )}
              </Section>
              {d.history.length > 0 && (
                <Section title="History">
                  <History items={d.history} />
                </Section>
              )}
            </div>
          </div>
        </>
      )}
    </Load>
  );
}

function Issues({ items }: { items: IssueRef[] }) {
  return (
    <ul className="grid gap-1">
      {items.map((issue) => (
        <li key={issue.id} className="break-words">
          <a
            href={issue.url}
            target="_blank"
            rel="noreferrer"
            className="underline underline-offset-4"
          >
            {issue.label} {issue.title}
          </a>{' '}
          <span className="text-sm text-muted-foreground">({issue.open ? 'open' : 'closed'})</span>
        </li>
      ))}
    </ul>
  );
}

function Facts({ d }: { d: DeliverableDetail }) {
  const facts = [
    ['Owner', d.owner?.name ?? 'Nobody yet'],
    ['Head', d.head.name],
    ['Due', d.dueOn ? formatDay(d.dueOn) : 'No date'],
    ...(d.originalDueOn && d.originalDueOn !== d.dueOn
      ? [
          [
            'Original date',
            `${formatDay(d.originalDueOn)}${d.timesMoved ? `, moved ${plural(d.timesMoved, 'time')}` : ''}`,
          ],
        ]
      : []),
    ...(d.blockedReason ? [['Blocked by', d.blockedReason]] : []),
    ...(d.declineNote ? [['Why it was declined', d.declineNote]] : []),
  ];
  return (
    <dl className="grid gap-3 rounded-xl border bg-card p-4 @lg/main:grid-cols-3 @4xl/main:grid-cols-1">
      {facts.map(([label, value]) => (
        <div key={label} className="min-w-0">
          <dt className="text-sm text-muted-foreground">{label}</dt>
          <dd className="break-words">{value}</dd>
        </div>
      ))}
      {d.blockedUrl && (
        <a
          href={d.blockedUrl}
          target="_blank"
          rel="noreferrer"
          className="w-fit underline underline-offset-4"
        >
          See why on GitHub
        </a>
      )}
    </dl>
  );
}

const KIND: Record<HistoryItem['kind'], string> = {
  update: 'Update',
  date: 'New date',
  blocked: 'Blocked',
  unblocked: 'No longer blocked',
  decision: 'Decision',
};

function History({ items }: { items: HistoryItem[] }) {
  return (
    <ol className="grid gap-3">
      {items.map((item) => (
        <li key={`${item.at}${item.kind}`} className="border-l-2 border-primary pl-3">
          <p className="break-words">
            <span className="font-medium">{KIND[item.kind]}.</span> {item.text}
          </p>
          <p className="text-sm text-muted-foreground">
            {[item.by, formatInstant(item.at)].filter(Boolean).join(' · ')}
          </p>
        </li>
      ))}
    </ol>
  );
}
