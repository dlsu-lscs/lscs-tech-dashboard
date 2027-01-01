import type { DeliverableSummary } from '@lscs/shared';
import Link from 'next/link';
import { StatusBadge } from '@/components/StatusBadge';
import { Card } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { formatDay, plural } from '@/lib/format';

/** A list on phones and a table on wider screens. Only one of them is ever shown. */
export function DeliverableList({
  items,
  showProject = true,
}: {
  items: DeliverableSummary[];
  showProject?: boolean;
}) {
  return (
    <Card className="overflow-hidden py-0 shadow-none">
      <ul className="divide-y @2xl/main:hidden">
        {items.map((d) => (
          <li key={d.id} className="grid gap-1.5 px-4 py-3">
            <Title d={d} />
            <p className="text-sm text-muted-foreground">
              {[showProject && d.project.name, d.owner?.name ?? 'No owner', due(d)]
                .filter(Boolean)
                .join(' · ')}
            </p>
            <div>
              <StatusBadge status={d.status} />
            </div>
          </li>
        ))}
      </ul>
      <div className="hidden @2xl/main:block">
        <Table>
          <TableHeader className="bg-muted">
            <TableRow>
              <TableHead className="px-4">Deliverable</TableHead>
              {showProject && <TableHead>Project</TableHead>}
              <TableHead>Owner</TableHead>
              <TableHead>Due</TableHead>
              <TableHead className="px-4">Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((d) => (
              <TableRow key={d.id}>
                <TableCell className="px-4 whitespace-normal">
                  <Title d={d} />
                </TableCell>
                {showProject && (
                  <TableCell className="text-muted-foreground">{d.project.name}</TableCell>
                )}
                <TableCell>{d.owner?.name ?? 'No owner'}</TableCell>
                <TableCell className="whitespace-normal tabular-nums">{due(d)}</TableCell>
                <TableCell className="px-4">
                  <StatusBadge status={d.status} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </Card>
  );
}

const due = (d: DeliverableSummary) =>
  [
    d.dueOn ? formatDay(d.dueOn) : 'No date',
    d.timesMoved > 0 && `moved ${plural(d.timesMoved, 'time')}`,
  ]
    .filter(Boolean)
    .join(', ');

function whyNotReady(d: DeliverableSummary) {
  if (!d.owner && !d.dueOn) return 'Needs an owner and a date';
  if (!d.owner) return 'Needs an owner';
  if (!d.dueOn) return 'Needs a date';
  return d.acceptance === 'declined'
    ? `${d.owner.name} can’t take it`
    : `Waiting for ${d.owner.name} to accept`;
}

function Title({ d }: { d: DeliverableSummary }) {
  return (
    <div className="min-w-0">
      <Link
        href={`/deliverables/${d.id}`}
        className="font-medium break-words underline-offset-4 hover:underline"
      >
        {d.title}
      </Link>
      {d.blockedReason && (
        <p className="text-sm break-words text-muted-foreground">Blocked: {d.blockedReason}</p>
      )}
      {d.status === 'not_ready' && (
        <p className="text-sm text-muted-foreground">{whyNotReady(d)}</p>
      )}
      {d.needsDecision && (
        <p className="text-sm text-gold-text">
          Waiting for {d.decidesNext.map((p) => p.name).join(' or ') || 'someone'} to decide
        </p>
      )}
    </div>
  );
}
