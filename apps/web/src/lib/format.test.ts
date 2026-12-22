import { expect, test } from 'vitest';
import { addDays, formatDay, formatInstant, formatWait } from './format';

test('due dates never shift with the reader’s time zone', () => {
  expect(formatDay('2027-01-21')).toBe('Thu, Jan 21');
  expect(addDays('2027-02-27', 2)).toBe('2027-03-01');
});
test('times are shown in Manila', () => {
  expect(formatInstant('2027-01-21T16:30:00Z')).toBe('Jan 22, 12:30 AM');
});
test('waits read naturally', () => {
  expect(formatWait(1)).toBe('1 hour');
  expect(formatWait(47)).toBe('47 hours');
  expect(formatWait(73)).toBe('3 days');
});
