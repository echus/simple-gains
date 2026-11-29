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
export function valuesOf(set: WorkoutSet): Pick<WorkoutSet, 'weight' | 'reps' | 'seconds' | 'distance' | 'isWarmup'> {
  return {
    weight: set.weight,
    reps: set.reps,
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

export async function updateSet(id: string, changes: Partial<Pick<WorkoutSet, SetField | 'isWarmup' | 'done'>>): Promise<void> {
  await db.sets.update(id, changes);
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
 * Changes a set's field, and the sets below it follow: each later set of the same kind (see
 * followersOf) that isn't done takes the new value while it's blank or still had the value it
 * had when typing began. A set given a value of its own keeps it.
 */
export async function updateSetAndBelow(id: string, changes: Partial<Pick<WorkoutSet, SetField>>): Promise<void> {
  await db.transaction('rw', db.sets, async () => {
    const set = await db.sets.get(id);
    if (!set) return;
    const below = (await db.sets.where('itemId').equals(set.itemId).toArray()).filter((s) => s.position > set.position);
    await db.sets.update(id, changes);
    for (const field of ['weight', 'reps', 'seconds', 'distance'] as const) {
      if (!(field in changes)) continue;
      const key = `${id}:${field}`;
      if (!typing.has(key)) typing.set(key, followersOf(set, below, field));
      const ids = new Set(typing.get(key));
      for (const later of below)
        if (ids.has(later.id) && !later.done && later.isWarmup === set.isWarmup) await db.sets.update(later.id, { [field]: changes[field] });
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
 * A typed time in seconds. Phone keypads have no colon, so plain digits fill from the right as
 * on a timer: "130" is 1:30, "2000" 20:00, "10000" 1:00:00. "1:30" and "1:05:00" count too.
 * Null when blank, undefined for anything else.
 */
export function parseTime(text: string): number | null | undefined {
  const t = text.trim();
  if (!t) return null;
  let parts: number[];
  if (/^\d+$/.test(t)) {
    const d = t.padStart(6, '0');
    parts = [Number(d.slice(0, -4)), Number(d.slice(-4, -2)), Number(d.slice(-2))];
  } else if (/^(\d*:)?\d*:\d{2}$/.test(t)) {
    parts = t.split(':').map(Number);
    // With a colon each part after the first is under 60: "1:0130" is a slip, not 3:10
    if (parts.slice(1).some((n) => n >= 60)) return undefined;
  } else return undefined;
  return parts.reduce((total, n) => total * 60 + n, 0);
}

/** Seconds as a time: "1:30", "20:00", "1:05:00". */
export function formatTime(seconds: number | null | undefined): string {
  if (seconds == null) return '';
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = String(Math.round(seconds % 60)).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}
