import { generateKeyBetween } from 'fractional-indexing';
import { ulid } from 'ulid';
import { db } from '../db';
import type { WorkoutSet } from '../types';
import { byPosition, positionAtEnd, positionBefore } from './order';

export function firstPosition(): string {
  return generateKeyBetween(null, null);
}

/** The fields a set is typed with: weight and reps for a lift, time and distance for cardio. */
export type SetField = 'weight' | 'reps' | 'seconds' | 'distance';

/** A copy of a set's values, not done. Time and distance only if it has them, as cardio does. */
export function valuesOf(set: WorkoutSet): Pick<WorkoutSet, 'weight' | 'reps' | 'repsMin' | 'repsMax' | 'repsPlanned' | 'seconds' | 'distance' | 'isWarmup'> {
  return {
    weight: set.weight,
    reps: set.reps,
    ...(set.reps == null && set.repsMin != null && { repsMin: set.repsMin, repsMax: set.repsMax }), // a range only while no reps are typed
    ...(set.reps == null && set.repsPlanned != null && { repsPlanned: set.repsPlanned }), // as are the reps planned
    ...(set.seconds !== undefined && { seconds: set.seconds }),
    ...(set.distance !== undefined && { distance: set.distance }),
    isWarmup: set.isWarmup,
  };
}

/**
 * Adds a set at the end of an exercise: a copy of the last one, not done. Returns its id. For
 * cardio (`pair`) ending on an easy part after a harder one, both come again, so a round of
 * intervals is one press.
 */
export async function addSet(itemId: string, pair = false): Promise<string> {
  return db.transaction('rw', db.sets, async () => {
    const sets = (await db.sets.where('itemId').equals(itemId).toArray()).sort(byPosition);
    const [before, last] = [sets.at(-2), sets.at(-1)];
    const copies = pair && last?.isWarmup && before && !before.isWarmup ? [before, last] : last ? [last] : [];
    if (!copies.length) copies.push({ weight: null, reps: null, isWarmup: false } as WorkoutSet);
    let position = positionAtEnd(sets);
    let first = '';
    for (const [i, from] of copies.entries()) {
      if (i) position = generateKeyBetween(position, null);
      const set: WorkoutSet = { id: ulid(), itemId, position, ...valuesOf(from), done: false };
      await db.sets.add(set);
      first ||= set.id;
    }
    return first;
  });
}

/** Moves a set to just before another of its exercise's sets, or to the end with null. */
export async function moveSet(id: string, beforeId: string | null): Promise<void> {
  await db.transaction('rw', db.sets, async () => {
    const set = await db.sets.get(id);
    if (!set) return;
    const siblings = await db.sets.where('itemId').equals(set.itemId).toArray();
    await db.sets.update(id, { position: positionBefore(siblings, id, beforeId) });
  });
}

export async function updateSet(id: string, changes: Partial<Pick<WorkoutSet, SetField | 'repsMin' | 'repsMax' | 'isWarmup' | 'done' | 'doneAt'>>): Promise<void> {
  await db.sets.update(id, changes);
}

/**
 * The reps a set aims for, as they show in its empty field: its range, or the reps it was
 * planned with. Null with nothing planned.
 */
export function repsAim(set: Pick<WorkoutSet, 'repsMin' | 'repsMax' | 'repsPlanned'>): { shown: string; top: number } | null {
  if (set.repsMin != null && set.repsMax != null) return { shown: `${set.repsMin}–${set.repsMax}`, top: set.repsMax };
  return set.repsPlanned != null ? { shown: formatNumber(set.repsPlanned), top: set.repsPlanned } : null;
}

/**
 * Ticks a set done or not. Ticked with no reps but some to aim for, it takes those - of a range,
 * the top.
 */
export async function setDone(id: string, done: boolean, at: string): Promise<void> {
  const set = await db.sets.get(id);
  if (!set) return;
  const aim = done && set.reps == null ? repsAim(set) : null;
  await db.sets.update(id, { done, doneAt: done ? at : null, ...(aim && { reps: aim.top }) });
}

/** Ticks a set that isn't done yet and has every one of the fields given. Returns whether it did. */
export async function tickIfFilled(id: string, fields: SetField[], at: string): Promise<boolean> {
  const set = await db.sets.get(id);
  if (!set || set.done || fields.some((f) => set[f] == null)) return false;
  await db.sets.update(id, { done: true, doneAt: at });
  return true;
}

/**
 * The sets that follow a set's field: the sets below it not done, blank or the same. For a lift,
 * working sets - a warm-up neither leads nor follows. For cardio, the parts of the same kind:
 * a hard one leads the hard ones, an easy one the easy ones.
 */
function followersOf(set: WorkoutSet, below: WorkoutSet[], field: SetField): string[] {
  const cardio = field === 'seconds' || field === 'distance';
  if (set.isWarmup && !cardio) return [];
  return below
    .filter((s) => !s.done && s.isWarmup === set.isWarmup && (s[field] == null || s[field] === set[field]))
    .map((s) => s.id);
}

// The followers of the field being typed in, found at its first key press: found again on each
// one, a half-typed value could pick up a set that only matched it by chance, as 10 on the way
// from 100 to 1. Cleared as a field gets focus (startTyping)
const typing = new Map<string, string[]>();

/** A set's field gets focus: the next key press finds which sets below follow it. */
export function startTyping(id: string, field: SetField) {
  typing.delete(`${id}:${field}`);
}

/**
 * What to keep with the first reps typed over a planned copy's: the reps it was planned with. A
 * copy's set is known by its id, which starts with its exercise's (see writeCopy in blocks.ts). A
 * set added since has no plan, and one with a range keeps that.
 */
function planKept(set: WorkoutSet): Pick<WorkoutSet, 'repsPlanned'> {
  return set.repsPlanned === undefined && set.repsMin == null && set.id.startsWith(`${set.itemId}-`) ? { repsPlanned: set.reps } : {};
}

/**
 * Changes a set's field, and the sets below it follow: each later set of the same kind (see
 * followersOf) that isn't done takes the new value while it's blank or still had the value it
 * had when typing began. A set given a value of its own keeps it.
 */
export async function updateSetAndBelow(id: string, changes: Partial<Pick<WorkoutSet, SetField | 'repsMin' | 'repsMax'>>): Promise<void> {
  await db.transaction('rw', db.sets, async () => {
    const set = await db.sets.get(id);
    if (!set) return;
    const below = (await db.sets.where('itemId').equals(set.itemId).toArray()).filter((s) => s.position > set.position);
    // Typed in a template, reps come with a range or its nulls: there they are the plan
    const inSession = 'reps' in changes && !('repsMin' in changes);
    await db.sets.update(id, { ...changes, ...(inSession && planKept(set)) });
    for (const field of ['weight', 'reps', 'seconds', 'distance'] as const) {
      if (!(field in changes)) continue;
      const key = `${id}:${field}`;
      if (!typing.has(key)) typing.set(key, followersOf(set, below, field));
      const ids = new Set(typing.get(key));
      for (const later of below)
        if (ids.has(later.id) && !later.done && later.isWarmup === set.isWarmup)
          // Reps go with their range, if any
          await db.sets.update(later.id, field === 'reps' && 'repsMin' in changes ? { reps: changes.reps, repsMin: changes.repsMin, repsMax: changes.repsMax } : { [field]: changes[field], ...(field === 'reps' && planKept(later)) });
    }
  });
}

export async function deleteSet(id: string): Promise<void> {
  await db.sets.delete(id);
}

/** What each set's number shows: W for a warm-up, and 1, 2, 3 for working sets without them. */
export function setLabels(sets: Pick<WorkoutSet, 'isWarmup'>[]): string[] {
  let n = 0;
  return sets.map((s) => (s.isWarmup ? 'W' : String(++n)));
}

/** Drops float noise, e.g. 0.1 + 0.2. Weights never need more than 3 decimals. */
function roundWeight(n: number): number {
  return Math.round(n * 1000) / 1000;
}

/**
 * A typed number: null for a blank field, undefined for text that isn't a number yet (keep it
 * and don't write). A decimal comma and the minus sign − count.
 */
export function parseWeight(text: string): number | null | undefined {
  const t = text.trim().replace(',', '.').replace('−', '-');
  if (!t) return null;
  if (!/^-?(\d+\.?\d*|\.\d+)$/.test(t)) return undefined;
  return roundWeight(Number(t));
}

/** Typed reps: a whole number of 0 or more, null when blank, undefined for anything else. */
export function parseReps(text: string): number | null | undefined {
  const t = text.trim();
  if (!t) return null;
  if (!/^\d+$/.test(t)) return undefined;
  return Number(t);
}

/**
 * Typed reps in a template: a number, or a range to aim for - "10-12", "10–12" or "10 to
 * 12". Null when blank, undefined for anything else.
 */
export function parseRepsGoal(text: string): Pick<WorkoutSet, 'reps' | 'repsMin' | 'repsMax'> | null | undefined {
  const t = text.trim();
  if (!t) return null;
  const range = t.match(/^(\d+)\s*(?:-|–|—|to)\s*(\d+)$/i);
  if (range) {
    const [min, max] = [Number(range[1]), Number(range[2])];
    if (min >= max) return min === max ? { reps: min, repsMin: null, repsMax: null } : undefined;
    return { reps: null, repsMin: min, repsMax: max };
  }
  const reps = parseReps(t);
  return reps == null ? reps : { reps, repsMin: null, repsMax: null };
}

/** A set's reps to show: its own, or the range to aim for - "10–12". */
export function formatReps(set: Pick<WorkoutSet, 'reps' | 'repsMin' | 'repsMax'>): string {
  if (set.reps == null && set.repsMin != null) return `${set.repsMin}–${set.repsMax}`;
  return formatNumber(set.reps);
}

/** A weight or reps for its field. Minus as typed, so it reads back the same. */
export function formatNumber(n: number | null | undefined): string {
  return n == null ? '' : String(n);
}

/** A typed distance: as a weight, but never below 0. */
export function parseDistance(text: string): number | null | undefined {
  const n = parseWeight(text);
  return n != null && n < 0 ? undefined : n;
}

/**
 * A typed time in seconds, null when blank and undefined for anything else:
 *   "1h 30m 5s", "30 mins", "28.5 min", "1h 30" - with units, each once, biggest first. A
 *     number left without one takes the unit after the one before it
 *   "1:30", "1.20", "1:05:00" - minutes and seconds, or hours too. Each part after the first is
 *     under 60: "1:0130" is a slip, not 3:10
 *   "1.5", "1.75" - any other decimal is minutes: 1m 30s, 1m 45s
 *   "130", "2000" - plain digits fill from the right as on a timer: 1m 30s, 20m
 */
export function parseTime(text: string): number | null | undefined {
  const t = text.trim().toLowerCase();
  if (!t) return null;
  let parts: number[];
  if (/^\d+$/.test(t)) {
    const d = t.padStart(6, '0');
    parts = [Number(d.slice(0, -4)), Number(d.slice(-4, -2)), Number(d.slice(-2))];
  } else if (/^\d*([:.,]\d{2}){1,2}$/.test(t) && t.split(/[:.,]/).slice(1).every((n) => Number(n) < 60)) {
    parts = t.split(/[:.,]/).map(Number);
  } else if (/^\d*[.,]\d+$/.test(t)) {
    return Math.round(Number(t.replace(',', '.')) * 60);
  } else return withUnits(t);
  return parts.reduce((total, n) => total * 60 + n, 0);
}

const SECONDS_IN: Record<string, number> = { h: 3600, m: 60, s: 1 };

/** A time written with units, "1h 30m 5s" or "28.5 mins" (see parseTime). */
function withUnits(t: string): number | undefined {
  const token = /(\d+(?:[.,]\d+)?|[.,]\d+)\s*(hours?|hrs?|h|minutes?|mins?|m|seconds?|secs?|s)?\s*/y;
  let total = 0;
  let last = Infinity; // the unit before, in seconds: each is smaller than the one before
  while (token.lastIndex < t.length) {
    const at = token.lastIndex;
    const match = token.exec(t);
    if (!match) return undefined;
    let unit: number;
    if (match[2]) unit = SECONDS_IN[match[2][0]];
    else {
      // A bare number last, after a unit: the next unit down - "1h 30" is 1h 30m
      if (last === Infinity || last === 1 || token.lastIndex < t.length) return undefined;
      unit = last / 60;
    }
    if (unit >= last || at === token.lastIndex) return undefined;
    total += Number(match[1].replace(',', '.')) * unit;
    last = unit;
  }
  return Math.round(total);
}

/** Seconds as a time to read: "1h 30m 5s", "20m", "45s". */
export function formatTime(seconds: number | null | undefined): string {
  if (seconds == null) return '';
  const t = Math.round(seconds);
  const parts = [[Math.floor(t / 3600), 'h'], [Math.floor((t % 3600) / 60), 'm'], [t % 60, 's']] as const;
  return parts.flatMap(([n, unit]) => (n ? [`${n}${unit}`] : [])).join(' ') || '0s';
}

/** Seconds as on a clock, for a spreadsheet: "1:30", "20:00", "1:05:00". */
export function clockTime(seconds: number | null | undefined): string {
  if (seconds == null) return '';
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = String(Math.round(seconds % 60)).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}
