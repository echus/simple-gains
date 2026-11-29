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
] as const;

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
