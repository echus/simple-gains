const pad = (n: number) => String(n).padStart(2, '0');

/** YYYY-MM-DD in local time. toISOString would give the day in UTC. */
export function localDate(at: Date): string {
  return `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`;
}

/** HH:MM in local time. */
export function localTime(at: Date): string {
  return `${pad(at.getHours())}:${pad(at.getMinutes())}`;
}

/** A stored YYYY-MM-DD as a local date, e.g. "Thu 26 Nov", with the year when it isn't this one. */
export function formatDate(date: string, now = new Date()): string {
  const [y, m, d] = date.split('-').map(Number);
  const day = new Date(y, m - 1, d);
  return day.toLocaleDateString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    ...(y !== now.getFullYear() && { year: 'numeric' }),
  });
}

/** A stored HH:MM in the browser's own style, e.g. "6:05 pm" or "18:05". */
export function formatTime(time: string): string {
  const [h, m] = time.split(':').map(Number);
  return new Date(2000, 0, 1, h, m).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

/** Time since the start as a running clock, e.g. "0:05", "20:41", "1:02:05". */
export function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

/** The name a new session starts with, from its day, e.g. "Thursday session". */
export function defaultName(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  return `${new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'long' })} session`;
}

/** Whether a name is one a session started with: today's, or "Thursday workout" from before. */
export const isDefaultName = (name: string, date: string) => name === defaultName(date) || name === defaultName(date).replace(/ session$/, ' workout');

const asLocal = (date: string) => {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d);
};


/** A stored YYYY-MM-DD's short weekday and day of the month, e.g. "Thu" and "26". */
export function dayParts(date: string): { weekday: string; day: string } {
  const day = asLocal(date);
  return { weekday: day.toLocaleDateString(undefined, { weekday: 'short' }), day: String(day.getDate()) };
}

/** A length in whole minutes, e.g. "52 min" or "1 h 5 min". Under a minute is "0 min". */
export function formatDuration(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 60_000));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (!h) return `${m} min`;
  return m ? `${h} h ${m} min` : `${h} h`;
}

/** A date some days on: "2026-12-07" + 3 → "2026-12-10". */
export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T12:00`);
  d.setDate(d.getDate() + days);
  return localDate(d);
}

/** The Monday of a date's week. */
export function mondayOf(date: string): string {
  const weekday = (new Date(`${date}T12:00`).getDay() + 6) % 7; // 0 Monday
  return addDays(date, -weekday);
}

/** Where a block made active starts: today on a Monday, else next Monday. */
export function nextStart(today: string): string {
  const monday = mondayOf(today);
  return monday === today ? today : addDays(monday, 7);
}
