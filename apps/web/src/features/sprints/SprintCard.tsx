import type { SprintView, Ticket, TicketState } from '@lscs/shared';
import { cn } from 'cn';
import { FiChevronDown } from 'react-icons/fi';
import { Notice } from '@/components/Notice';
import { formatDay, plural } from '@/lib/format';
import { TicketRow } from './TicketRow';

const PHASE = {
  current: 'Current',
  no_end_date: 'No end date',
  ended: 'Ended',
  upcoming: 'Upcoming',
};
const COUNTS: { state: TicketState; label: string; bar: string }[] = [
  { state: 'done', label: 'done', bar: 'bg-primary' },
  { state: 'open', label: 'open', bar: 'bg-muted-foreground/40' },
  { state: 'missed', label: 'missed', bar: 'bg-red-500' },
  { state: 'moved', label: 'taken out', bar: 'bg-brand' },
  { state: 'dropped', label: 'dropped', bar: 'bg-muted-foreground/20' },
];

function dates({ startsOn, endsOn, phase }: SprintView) {
  if (!endsOn) return 'No end date on GitHub';
  if (startsOn) return `${formatDay(startsOn)} to ${formatDay(endsOn)}`;
  return `${phase === 'ended' ? 'Ended' : 'Ends'} ${formatDay(endsOn)}`;
}

/** What needs a look is always listed. Finished and dropped issues are folded away. */
export function SprintCard({ sprint }: { sprint: SprintView }) {
  const { tickets, phase } = sprint;
  const isSettled = (t: Ticket) => t.state === 'done' || t.state === 'dropped';
  const settled = tickets.filter(isSettled);
  const rest = tickets.filter((t) => !isSettled(t));
  const counts = COUNTS.map((c) => ({
    ...c,
    n: tickets.filter((t) => t.state === c.state).length,
  })).filter((c) => c.n > 0);
  return (
    <article className="min-w-0 overflow-hidden rounded-xl border bg-card">
      <div className="grid gap-3 p-4">
        <div className="grid gap-0.5">
          <h3 className="font-medium break-words">
            <a
              href={sprint.url}
              target="_blank"
              rel="noreferrer"
              className="underline-offset-4 hover:underline"
            >
              {sprint.title}
            </a>
          </h3>
          <p className="text-sm break-words text-muted-foreground">
            {[phase !== 'no_end_date' && PHASE[phase], dates(sprint), sprint.source]
              .filter(Boolean)
              .join(' · ')}
          </p>
          {sprint.movedFrom && (
            <p className="text-sm text-gold-text">
              The end date was moved. It was {formatDay(sprint.movedFrom)}.
            </p>
          )}
        </div>
        <div className="grid gap-1.5">
          <div aria-hidden className="flex h-2 gap-0.5 overflow-hidden rounded-full">
            {counts.map((c) => (
              <span key={c.state} className={cn('min-w-1', c.bar)} style={{ flexGrow: c.n }} />
            ))}
          </div>
          <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
            {counts.map((c) => (
              <li key={c.state} className="flex items-center gap-1.5 tabular-nums">
                <span aria-hidden className={cn('size-2 rounded-full', c.bar)} />
                {c.n} {c.label}
              </li>
            ))}
          </ul>
        </div>
        {phase === 'no_end_date' && (
          <Notice>
            Nothing here can count as missed until this sprint has an end date on GitHub.
          </Notice>
        )}
      </div>
      {rest.length > 0 && (
        <ul className="divide-y border-t">
          {rest.map((ticket) => (
            <TicketRow key={ticket.id} ticket={ticket} />
          ))}
        </ul>
      )}
      {settled.length > 0 && (
        <details className="group/fold border-t">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-sm hover:bg-accent/50 [&::-webkit-details-marker]:hidden">
            {plural(settled.length, 'finished or dropped issue')}
            <FiChevronDown
              aria-hidden
              className="shrink-0 text-muted-foreground transition-transform group-open/fold:rotate-180"
            />
          </summary>
          <ul className="divide-y border-t">
            {settled.map((ticket) => (
              <TicketRow key={ticket.id} ticket={ticket} />
            ))}
          </ul>
        </details>
      )}
    </article>
  );
}
