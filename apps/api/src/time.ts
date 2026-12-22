const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** Manila is always UTC+8, with no daylight saving. */
const OFFSET = 8 * HOUR;

/** The date in Manila, such as "2027-01-21". */
export const manilaDate = (at: Date) => new Date(at.getTime() + OFFSET).toISOString().slice(0, 10);
export const manilaHour = (at: Date) => new Date(at.getTime() + OFFSET).getUTCHours();
/** 0 is Sunday and 6 is Saturday. */
export const weekday = (date: string) => new Date(date).getUTCDay();
export const addDays = (date: string, days: number) =>
  new Date(Date.parse(date) + days * DAY).toISOString().slice(0, 10);
export const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / DAY);
export const hoursBetween = (from: Date, to: Date) => (to.getTime() - from.getTime()) / HOUR;
/** The Monday of the week a date is in. */
export const weekStart = (date: string) => addDays(date, -((weekday(date) + 6) % 7));

const format = new Intl.DateTimeFormat('en-US', {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
});
/** "Thu, Jan 21" */
export const formatDate = (date: string) => format.format(new Date(date));
