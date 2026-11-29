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
