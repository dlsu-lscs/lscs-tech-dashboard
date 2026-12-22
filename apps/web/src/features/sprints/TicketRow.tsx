import type { Ticket } from '@lscs/shared';
import { cn } from 'cn';
import type { IconType } from 'react-icons';
import {
  FiAlertCircle,
  FiCheckCircle,
  FiCircle,
  FiCornerUpRight,
  FiRepeat,
  FiXCircle,
} from 'react-icons/fi';
import { formatDay } from '@/lib/format';

const red = 'border-red-500/40 text-red-text';
const gold = 'border-brand/50 text-gold-text';
const grey = 'border-border text-muted-foreground';

/** Red is only for work that's still unfinished. A miss that was finished later is grey. */
function badgeOf(ticket: Ticket): { label: string; icon: IconType; className: string } {
  switch (ticket.state) {
    case 'missed':
      return ticket.open
        ? { label: 'Missed', icon: FiAlertCircle, className: cn(red, 'bg-red-500/15') }
        : { label: 'Missed', icon: FiAlertCircle, className: grey };
    case 'moved':
      return { label: 'Taken out', icon: FiCornerUpRight, className: gold };
    case 'dropped':
      return { label: 'Dropped', icon: FiXCircle, className: grey };
    case 'done':
      return { label: 'Done', icon: FiCheckCircle, className: grey };
    case 'open':
      return ticket.missedIn.length > 0
        ? { label: 'Carried over', icon: FiRepeat, className: cn(gold, 'bg-brand/15') }
        : { label: 'Open', icon: FiCircle, className: grey };
  }
}

function whatHappened({ state, open, nowIn, finishedOn, missedIn }: Ticket): string | null {
  if (state === 'missed') {
    if (finishedOn) return `Finished ${formatDay(finishedOn)}`;
    if (!open) return 'Dropped after the sprint';
    return nowIn ? `Now in ${nowIn}` : 'Not moved to another sprint';
  }
  if (state === 'moved') return nowIn ? `Moved to ${nowIn} before the end` : 'Before the end';
  if (missedIn.length > 0) return `Missed in ${missedIn.join(', ')}`;
  return null;
}

/** Names on missed work are only sent to the people involved. */
const whoHasIt = ({ assigned, assignees }: Ticket) =>
  assignees.length > 0 ? assignees.join(', ') : assigned ? 'Assigned' : null;

export function TicketRow({ ticket, showState = true }: { ticket: Ticket; showState?: boolean }) {
  const { label, icon: Icon, className } = badgeOf(ticket);
  const who = whoHasIt(ticket);
  const story = whatHappened(ticket);
  return (
    <li className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1.5 px-4 py-3">
      <div className="min-w-0 basis-64 grow">
        <a
          href={ticket.url}
          target="_blank"
          rel="noreferrer"
          className="font-medium break-words underline-offset-4 hover:underline"
        >
          {ticket.title}
        </a>
        <p className="text-sm break-words text-muted-foreground">
          {ticket.label}
          {who && ` · ${who}`}
          {!who && !ticket.open && ' · Nobody was assigned'}
          {!who && ticket.open && <span className="text-gold-text"> · Nobody assigned</span>}
          {story && ` · ${story}`}
        </p>
      </div>
      {showState && (
        <span
          className={cn(
            'inline-flex shrink-0 items-center gap-1.5 rounded-md border px-2 py-0.5 text-sm font-medium whitespace-nowrap',
            className,
          )}
        >
          <Icon aria-hidden className="shrink-0" /> {label}
        </span>
      )}
    </li>
  );
}
