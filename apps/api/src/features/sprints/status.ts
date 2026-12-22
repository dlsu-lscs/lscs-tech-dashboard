import type { SprintPhase, TicketState } from '@lscs/shared';
import { manilaDate } from '../../time.ts';

export interface SprintDates {
  startsOn: string | null;
  endsOn: string | null;
  closedAt: Date | null;
}
export interface Stay {
  closedAt: Date | null;
  dropped: boolean;
  /** When the issue was taken out of this sprint. */
  leftAt: Date | null;
}

/** The last day that counted: its end date, or the day it was closed if that came first. */
export function lastDay({ endsOn, closedAt }: SprintDates) {
  const closedOn = closedAt && manilaDate(closedAt);
  if (!endsOn || !closedOn) return endsOn ?? closedOn;
  return closedOn < endsOn ? closedOn : endsOn;
}

export function phaseOf(s: SprintDates, today: string): SprintPhase {
  const end = lastDay(s);
  if (s.closedAt || (end && end < today)) return 'ended';
  if (s.startsOn && s.startsOn > today) return 'upcoming';
  return end ? 'current' : 'no_end_date';
}

/**
 * What became of an issue in one sprint. Still being open the day after the sprint ends is a miss,
 * and it stays one after the issue is finished late or moved to the next sprint.
 */
export function ticketState(s: SprintDates, stay: Stay, today: string): TicketState {
  const end = lastDay(s);
  const ended = phaseOf(s, today) === 'ended';
  const inTime = (at: Date) => !ended || !end || manilaDate(at) <= end;
  const { closedAt, dropped, leftAt } = stay;
  if (closedAt && inTime(closedAt) && !(leftAt && leftAt < closedAt)) {
    return dropped ? 'dropped' : 'done';
  }
  if (leftAt && inTime(leftAt)) return 'moved';
  return ended ? 'missed' : 'open';
}
