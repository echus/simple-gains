// Months and days for the calendar on the workout list. Months are YYYY-MM and days YYYY-MM-DD,
// both in local time, as Workout.date.

const pad = (n: number) => String(n).padStart(2, '0');

export const monthOf = (day: string) => day.slice(0, 7);

/** The month `n` months on from `month` (back for a negative n). */
export function addMonths(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number);
  const at = new Date(y, m - 1 + n, 1);
  return `${at.getFullYear()}-${pad(at.getMonth() + 1)}`;
}

/** The month's days in weeks from Monday, with null for the blanks before the 1st. */
export function monthCells(month: string): (string | null)[] {
  const [y, m] = month.split('-').map(Number);
  const first = new Date(y, m - 1, 1);
  const blanks = (first.getDay() + 6) % 7; // Monday first
  const days = new Date(y, m, 0).getDate();
  return [
    ...Array<null>(blanks).fill(null),
    ...Array.from({ length: days }, (_, i) => `${month}-${pad(i + 1)}`),
  ];
}

/** The days of the week from Monday, in the browser's language, e.g. "M", "T", "W". */
export function weekdayLabels(): string[] {
  // 2024-01-01 was a Monday
  return Array.from({ length: 7 }, (_, i) =>
    new Date(2024, 0, 1 + i).toLocaleDateString(undefined, { weekday: 'narrow' }),
  );
}

/** "November", with the year when it isn't this one: "December 2025". */
export function monthLabel(month: string, now = new Date()): string {
  const [y, m] = month.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString(undefined, {
    month: 'long',
    ...(y !== now.getFullYear() && { year: 'numeric' }),
  });
}

/** The month's days in whole weeks from Monday, with the days of the months either side. */
export function monthWeeks(month: string): { day: string; inMonth: boolean }[] {
  const cells = monthCells(month);
  const blanks = cells.indexOf(cells.find((c) => c !== null)!);
  const first = `${month}-01`;
  const total = Math.ceil(cells.length / 7) * 7;
  return Array.from({ length: total }, (_, i) => {
    const day = shiftDay(first, i - blanks);
    return { day, inMonth: monthOf(day) === month };
  });
}

function shiftDay(day: string, n: number): string {
  const d = new Date(`${day}T12:00`);
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** What a day of the calendar or the week shows: done once a session on it is, else planned. */
export type DayState = 'done' | 'planned' | 'rest';

export interface DayInfo {
  n: number; // sessions on it
  state: DayState;
}

/** Each day with a session on it, done or planned. */
export function dayInfo(workouts: { date: string; planned?: boolean }[]): Map<string, DayInfo> {
  const out = new Map<string, DayInfo>();
  for (const w of workouts) {
    const had = out.get(w.date);
    const state = had?.state === 'done' || !w.planned ? 'done' : 'planned';
    out.set(w.date, { n: (had?.n ?? 0) + 1, state });
  }
  return out;
}

/** A day's name for a screen reader: "2 sessions on Thursday, November 26, today". */
export function dayLabel(day: string, info: DayInfo | undefined, today: string): string {
  const long = new Date(`${day}T12:00`).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
  const what = info ? `${info.n} ${info.state === 'planned' ? 'planned ' : ''}${info.n === 1 ? 'session' : 'sessions'} on` : 'Nothing on';
  return `${what} ${long}${day === today ? ', today' : ''}`;
}
