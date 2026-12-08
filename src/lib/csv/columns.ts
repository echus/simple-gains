// The CSV file's columns: one row per set. See SPEC "Columns".

export const COLUMNS = [
  'date',
  'workout',
  'exercise',
  'canonical_id',
  'set',
  'weight',
  'unit',
  'reps',
  'is_warmup',
  'notes',
  'done',
  'workout_notes',
  'time',
  'distance',
  'distance_unit',
  // Plans: templates and blocks (see SPEC "Templates and blocks")
  'row_type',
  'reps_max',
  'block',
  'block_start',
  'block_weeks',
  'weekday',
  'created_at',
  'archived', // a template or block put away: "true". Blank is false
  'ended_at', // a session's last change - its length runs from created_at to it
] as const;

/** What a row is: a set of a logged workout (blank too), a set of a template, or a day of a block. */
export const ROW_TYPES = ['workout', 'template', 'block'] as const;
export type RowType = (typeof ROW_TYPES)[number];

/** As export writes them, Monday first. */
export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
const DAY_NAMES = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];

/** 1 for Monday to 7 for Sunday, from "Mon", "monday" or "1". Undefined for anything else. */
export function parseWeekday(text: string): number | undefined {
  const t = text.trim().toLowerCase();
  if (/^[1-7]$/.test(t)) return Number(t);
  const i = t.length >= 3 ? DAY_NAMES.findIndex((d) => d.startsWith(t)) : -1;
  return i === -1 ? undefined : i + 1;
}

export type Column = (typeof COLUMNS)[number];

/** A file without these is refused. */
export const REQUIRED: Column[] = ['date', 'exercise', 'weight', 'reps'];

/** "true"/"false", "yes"/"no", "1"/"0" - or the default when blank. Undefined for anything else. */
export function parseBool(text: string, blank: boolean): boolean | undefined {
  const t = text.trim().toLowerCase();
  if (!t) return blank;
  if (['true', 'yes', 'y', '1'].includes(t)) return true;
  if (['false', 'no', 'n', '0'].includes(t)) return false;
  return undefined;
}

/** A number, a decimal comma allowed ("62,5"). Undefined when it isn't one. */
export function parseNumber(text: string): number | undefined {
  const t = text.trim().replace(',', '.').replace('−', '-');
  if (!/^-?(\d+\.?\d*|\.\d+)$/.test(t)) return undefined;
  return Number(t);
}

/**
 * When a workout, template or block was made: an ISO timestamp as export writes it, or a date
 * with a time as `date` takes. Null when blank, undefined when it isn't one.
 */
export function parseCreatedAt(text: string): string | null | undefined {
  const t = text.trim();
  if (!t) return null;
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/.test(t) && Number.isFinite(Date.parse(t))) return new Date(t).toISOString();
  const local = parseDate(t);
  return local ? new Date(`${local.date}T${local.time ?? '12:00'}`).toISOString() : undefined;
}

/** "2026-11-20" or "2026-11-20T18:05" (a space for the T too): the date and the time or null. */
export function parseDate(text: string): { date: string; time: string | null } | undefined {
  const m = text.trim().match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{1,2}):(\d{2}))?/);
  if (!m) return undefined;
  const [, y, mo, d, h, mi] = m;
  const day = new Date(Number(y), Number(mo) - 1, Number(d));
  if (day.getFullYear() !== Number(y) || day.getMonth() !== Number(mo) - 1 || day.getDate() !== Number(d)) return undefined;
  if (h !== undefined && (Number(h) > 23 || Number(mi) > 59)) return undefined;
  return { date: `${y}-${mo}-${d}`, time: h === undefined ? null : `${h.padStart(2, '0')}:${mi}` };
}
