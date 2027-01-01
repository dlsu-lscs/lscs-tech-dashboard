import type { ProjectSprints as Data } from '@lscs/shared';
import { Fold } from '@/components/Form';
import { Notice } from '@/components/Notice';
import { formatDay, plural } from '@/lib/format';
import { SprintCard } from './SprintCard';
import { TicketRow } from './TicketRow';

/** Current sprints and the last one that ended are open. Older and later ones are folded away. */
export function ProjectSprints({ data: { sprints, unplanned, noneRunning } }: { data: Data }) {
  const running = sprints.filter((s) => s.phase === 'current' || s.phase === 'no_end_date');
  const ended = sprints.filter((s) => s.phase === 'ended');
  const [last, ...older] = ended;
  const upcoming = sprints.filter((s) => s.phase === 'upcoming');
  return (
    <div className="grid gap-3">
      {noneRunning && (
        <Notice>
          {noneRunning.missingFrom
            ? `Nothing from this project is in ${noneRunning.missingFrom}, the sprint every team shares.`
            : 'No sprint is running with issues in it.'}
          {noneRunning.last &&
            ` The last one, ${noneRunning.last.title}, ended ${formatDay(noneRunning.last.endedOn)}.`}{' '}
          Plan it on GitHub.
        </Notice>
      )}
      {[...running, ...(last ? [last] : [])].map((sprint) => (
        <SprintCard key={sprint.id} sprint={sprint} />
      ))}
      {[
        { title: 'Upcoming sprints', found: upcoming },
        { title: 'Older sprints', found: older },
      ].map(
        ({ title, found }) =>
          found.length > 0 && (
            <Fold key={title} title={`${title} (${found.length})`}>
              <div className="grid gap-3">
                {found.map((sprint) => (
                  <SprintCard key={sprint.id} sprint={sprint} />
                ))}
              </div>
            </Fold>
          ),
      )}
      {unplanned.count > 0 && (
        <Fold title={`${plural(unplanned.count, 'open issue')} not in any sprint`}>
          <ul className="-mx-4 -my-4 divide-y">
            {unplanned.tickets.map((ticket) => (
              <TicketRow key={ticket.id} ticket={ticket} showState={false} />
            ))}
            {unplanned.count > unplanned.tickets.length && (
              <li className="px-4 py-3 text-sm text-muted-foreground">
                And {unplanned.count - unplanned.tickets.length} more on GitHub.
              </li>
            )}
          </ul>
        </Fold>
      )}
    </div>
  );
}
