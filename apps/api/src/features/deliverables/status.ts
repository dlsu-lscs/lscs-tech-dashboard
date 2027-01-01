import type { Status } from '@lscs/shared';
import { addDays, daysBetween, manilaDate, weekday, weekStart } from '../../time.ts';
import { RULES } from '../settings.ts';

export interface Facts {
  acceptance: 'pending' | 'accepted' | 'declined';
  acceptedAt: Date | null;
  dueOn: string | null;
  progress: 'on_track' | 'at_risk' | 'ready' | 'done';
  blockedReason: string | null;
  lastUpdateAt: Date | null;
  /** The last sign of work on GitHub, which counts as an update. */
  lastActivityAt: Date | null;
}

/** The single most serious thing to say about a deliverable. */
export function statusOf(d: Facts, today: string): Exclude<Status, 'in_progress'> {
  if (d.progress === 'done') return 'done';
  if (d.acceptance !== 'accepted' || !d.dueOn) return 'not_ready';
  // The owner has finished, so waiting for someone to check it isn't their lateness.
  if (d.progress === 'ready') return 'ready';
  if (isLate(d.dueOn, today)) return 'late';
  if (d.blockedReason !== null) return 'blocked';
  if (d.progress === 'at_risk' || missedUpdate(d, today)) return 'at_risk';
  if (daysBetween(today, d.dueOn) <= RULES.dueSoonDays) return 'due_soon';
  return 'on_track';
}

/** Late starts the day after the due date, in Manila. */
export const isLate = (dueOn: string, today: string) => today > dueOn;

/**
 * Updates are due by Friday night. From Saturday, this week's update must exist.
 * Before that, last week's is enough.
 */
export function missedUpdate(d: Facts, today: string): boolean {
  const isWeekend = weekday(today) === 6 || weekday(today) === 0;
  const needed = isWeekend ? weekStart(today) : addDays(weekStart(today), -7);
  return lastSignOfLife(d) < needed;
}

export const updatedThisWeek = (d: Facts, today: string) => lastSignOfLife(d) >= weekStart(today);

/** Accepting the work counts as the first update, and so does work on its pull requests. */
function lastSignOfLife(d: Facts): string {
  const times = [d.acceptedAt, d.lastUpdateAt, d.lastActivityAt].flatMap((at) =>
    at ? [manilaDate(at)] : [],
  );
  return times.sort().at(-1) ?? '';
}
