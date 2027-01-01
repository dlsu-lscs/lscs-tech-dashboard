import { expect, test } from 'vitest';
import { statusOf, type Facts } from '../src/features/deliverables/status.ts';
import { manilaDate } from '../src/time.ts';

const base: Facts = {
  acceptance: 'accepted',
  acceptedAt: new Date('2027-01-18T09:00:00+08:00'),
  dueOn: '2027-02-12',
  progress: 'on_track',
  blockedReason: null,
  lastUpdateAt: null,
  lastActivityAt: null,
};
const status = (today: string, changes: Partial<Facts> = {}) =>
  statusOf({ ...base, ...changes }, today);

test('a deadline lasts until midnight in Manila, not in UTC', () => {
  const dueOn = '2027-01-21';
  expect(status(manilaDate(new Date('2027-01-21T15:59:59Z')), { dueOn })).toBe('due_soon');
  expect(status(manilaDate(new Date('2027-01-21T16:00:00Z')), { dueOn })).toBe('late');
});

test('work nobody has accepted is never on track', () => {
  expect(status('2027-01-19', { acceptance: 'pending' })).toBe('not_ready');
  expect(status('2027-01-19', { acceptance: 'declined' })).toBe('not_ready');
  expect(status('2027-03-01', { acceptance: 'pending' })).toBe('not_ready');
});

test('shows only the most serious problem', () => {
  const problems = { dueOn: '2027-01-15', blockedReason: 'no data', progress: 'at_risk' as const };
  expect(status('2027-01-18', problems)).toBe('late');
  expect(status('2027-01-18', { ...problems, dueOn: '2027-01-20' })).toBe('blocked');
});

test('waiting to be checked is not the owner being late', () => {
  expect(status('2027-03-01', { progress: 'ready' })).toBe('ready');
  expect(status('2027-03-01', { progress: 'done' })).toBe('done');
});

test('a missing weekly update turns into "at risk" on Saturday', () => {
  const lastUpdateAt = new Date('2027-01-20T12:00:00+08:00');
  expect(status('2027-01-29', { lastUpdateAt })).toBe('on_track'); // Friday, still time
  expect(status('2027-01-30', { lastUpdateAt })).toBe('at_risk'); // Saturday
  expect(status('2027-02-01', { lastUpdateAt })).toBe('at_risk'); // Monday after
  expect(status('2027-01-30', { lastUpdateAt: new Date('2027-01-25T00:30:00+08:00') })).toBe(
    'on_track',
  );
  // Work on a pull request is as good as writing an update.
  const lastActivityAt = new Date('2027-01-26T12:00:00+08:00');
  expect(status('2027-01-30', { lastUpdateAt, lastActivityAt })).toBe('on_track');
});
