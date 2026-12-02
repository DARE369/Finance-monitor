/**
 * Calendar-date helpers. A "PlainDate" is an ISO string "YYYY-MM-DD" in Africa/Lagos local time.
 * Pure functions; "today" is always passed in. See docs/03-calculation-spec.md §11, D20.
 */

export type PlainDate = string;

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

export function parseDate(d: PlainDate): { y: number; m: number; day: number } {
  const match = ISO.exec(d);
  if (!match) throw new Error(`invalid date: ${d}`);
  const y = Number(match[1]);
  const m = Number(match[2]);
  const day = Number(match[3]);
  if (m < 1 || m > 12 || day < 1 || day > daysInMonth(y, m)) throw new Error(`invalid date: ${d}`);
  return { y, m, day };
}

export function formatDate(y: number, m: number, day: number): PlainDate {
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function isLeapYear(y: number): boolean {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
}

export function daysInMonth(y: number, m: number): number {
  return [31, isLeapYear(y) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1] ?? 0;
}

/** Day-of-month d in month (y, m); if the month is shorter, clamp to its last day (D20). */
export function clampDay(y: number, m: number, d: number): PlainDate {
  return formatDate(y, m, Math.min(d, daysInMonth(y, m)));
}

function toEpochDays(d: PlainDate): number {
  const { y, m, day } = parseDate(d);
  return Math.floor(Date.UTC(y, m - 1, day) / 86_400_000);
}

function fromEpochDays(n: number): PlainDate {
  const dt = new Date(n * 86_400_000);
  return formatDate(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

export function addDays(d: PlainDate, n: number): PlainDate {
  return fromEpochDays(toEpochDays(d) + n);
}

export function diffDays(a: PlainDate, b: PlainDate): number {
  return toEpochDays(a) - toEpochDays(b);
}

export function compareDates(a: PlainDate, b: PlainDate): number {
  return a < b ? -1 : a > b ? 1 : 0; // ISO strings sort lexicographically
}

/** 0 = Monday … 6 = Sunday */
export function weekdayMon0(d: PlainDate): number {
  const dow = new Date(toEpochDays(d) * 86_400_000).getUTCDay(); // 0 = Sunday
  return (dow + 6) % 7;
}

/** Monday–Sunday week containing d (D5). */
export function weekOf(d: PlainDate): { start: PlainDate; end: PlainDate } {
  const start = addDays(d, -weekdayMon0(d));
  return { start, end: addDays(start, 6) };
}

export function monthOf(d: PlainDate): { start: PlainDate; end: PlainDate } {
  const { y, m } = parseDate(d);
  return { start: formatDate(y, m, 1), end: formatDate(y, m, daysInMonth(y, m)) };
}

export function inRange(d: PlainDate, start: PlainDate, end: PlainDate): boolean {
  return d >= start && d <= end;
}

/** Days remaining in the calendar month including `today` (D6). */
export function daysLeftInclusive(today: PlainDate): number {
  const { y, m, day } = parseDate(today);
  return daysInMonth(y, m) - day + 1;
}

/** Next payday on or after `today` for a payday day-of-month 1–31 (clamped per month). */
export function nextPayday(today: PlainDate, paydayDay: number): PlainDate {
  if (!Number.isInteger(paydayDay) || paydayDay < 1 || paydayDay > 31) throw new Error("paydayDay must be 1-31");
  const { y, m } = parseDate(today);
  const thisMonth = clampDay(y, m, paydayDay);
  if (today <= thisMonth) return thisMonth;
  const ny = m === 12 ? y + 1 : y;
  const nm = m === 12 ? 1 : m + 1;
  return clampDay(ny, nm, paydayDay);
}

const lagosFmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Africa/Lagos",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** The Africa/Lagos calendar date of an instant (day boundaries are Lagos midnight, not UTC). */
export function lagosDateOf(instant: Date): PlainDate {
  return lagosFmt.format(instant); // en-CA formats as YYYY-MM-DD
}
