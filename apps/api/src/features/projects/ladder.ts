import type { AlarmLevel, PersonRef } from '@lscs/shared';
import { RULES } from '../settings.ts';

export interface Ladder {
  /** The Project Manager or Tech Lead, depending on the problem. */
  first: PersonRef | null;
  /** The project's VP or Deputy VP. */
  head: PersonRef | null;
  divisionHeads: PersonRef[];
}
export interface Step {
  level: AlarmLevel;
  people: PersonRef[];
}

/**
 * Whose turn it is to act on a problem. The team's own lead goes first, then their head, then the
 * division head. Nobody is asked to act on their own work, so their turn goes to the next person.
 */
export function whoActs(ladder: Ladder, days: number, ownerId?: string | null): Step | null {
  const step = (level: AlarmLevel, people: (PersonRef | null)[]): Step => ({
    level,
    people: people.filter((p) => p !== null).filter((p) => p.id !== ownerId),
  });
  const steps = [
    step('lead', [ladder.first]),
    step('head', [ladder.head]),
    step('division_head', ladder.divisionHeads),
  ];
  const turn = days >= RULES.divisionHeadAfterDays ? 2 : days >= RULES.headAfterDays ? 1 : 0;
  const canAct = (step: Step) => step.people.length > 0;
  // With nobody above, it stays with the last person who could act.
  return steps.slice(turn).find(canAct) ?? steps.slice(0, turn).findLast(canAct) ?? null;
}
