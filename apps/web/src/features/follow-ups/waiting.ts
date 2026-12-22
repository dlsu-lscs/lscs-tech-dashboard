import type { FollowUp } from '@lscs/shared';

/** The division head can handle any step, but only the assigned handler is being waited for. */
export const isWaitingFor = (f: FollowUp, personId: string | undefined) =>
  f.status === 'open' && (f.mine || f.handler.id === personId);
