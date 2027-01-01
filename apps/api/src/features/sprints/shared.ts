import type { SharedSprint, SharedSprints } from '@lscs/shared';
import { asc, eq } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import * as t from '../../db/schema.ts';
import { phaseOf } from './status.ts';

/** The sprints every team shares, from one GitHub board. Empty until that board is set up. */
export async function sharedSprints(db: Db, today: string): Promise<SharedSprints | null> {
  const rows = await db.query.sprints.findMany({
    where: eq(t.sprints.shared, true),
    orderBy: asc(t.sprints.startsOn),
  });
  if (rows.length === 0) return null;
  const inPhase = (phase: ReturnType<typeof phaseOf>): SharedSprint[] =>
    rows.flatMap(({ id, title, url, startsOn, endsOn, ...row }) =>
      startsOn && endsOn && phaseOf({ startsOn, endsOn, ...row }, today) === phase
        ? [{ id, title, url, startsOn, endsOn }]
        : [],
    );
  return {
    current: inPhase('current')[0] ?? null,
    next: inPhase('upcoming')[0] ?? null,
    last: inPhase('ended').at(-1) ?? null,
  };
}
