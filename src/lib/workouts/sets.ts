import { generateKeyBetween } from 'fractional-indexing';
import { ulid } from 'ulid';
import { db } from '../db';
import type { WorkoutSet } from '../types';
import { byPosition, positionAtEnd, positionBefore } from './order';

export function firstPosition(): string {
  return generateKeyBetween(null, null);
}

/** Adds a set at the end of an exercise: a copy of the last one, not done. Returns its id. */
export async function addSet(itemId: string): Promise<string> {
  return db.transaction('rw', db.sets, async () => {
    const sets = (await db.sets.where('itemId').equals(itemId).toArray()).sort(byPosition);
    const last = sets.at(-1);
    const set: WorkoutSet = {
      id: ulid(),
      itemId,
      position: positionAtEnd(sets),
      weight: last?.weight ?? null,
      reps: last?.reps ?? null,
      isWarmup: last?.isWarmup ?? false,
      done: false,
    };
    await db.sets.add(set);
    return set.id;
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

export async function updateSet(
  id: string,
  changes: Partial<Pick<WorkoutSet, 'weight' | 'reps' | 'isWarmup' | 'done'>>,
): Promise<void> {
  await db.sets.update(id, changes);
}

/** The sets that follow a set's field: the working sets below it, not done, blank or the same. */
function followersOf(set: WorkoutSet, below: WorkoutSet[], field: 'weight' | 'reps'): string[] {
  if (set.isWarmup) return [];
  return below.filter((s) => !s.done && !s.isWarmup && (s[field] === null || s[field] === set[field])).map((s) => s.id);
}

// The followers of the field being typed in, found at its first key press: found again on each
// one, a half-typed value could pick up a set that only matched it by chance, as 10 on the way
// from 100 to 1. Cleared as a field gets focus (startTyping)
const typing = new Map<string, string[]>();

/** A set's field gets focus: the next key press finds which sets below follow it. */
export function startTyping(id: string, field: 'weight' | 'reps') {
  typing.delete(`${id}:${field}`);
}

/**
 * Changes a set's weight or reps, and the sets below it follow: each later working set that
 * isn't done takes the new value while it's blank or still had the value it had when typing
 * began. A set given a value of its own keeps it. Warm-ups neither lead nor follow.
 */
export async function updateSetAndBelow(id: string, changes: Partial<Pick<WorkoutSet, 'weight' | 'reps'>>): Promise<void> {
  await db.transaction('rw', db.sets, async () => {
    const set = await db.sets.get(id);
    if (!set) return;
    const below = (await db.sets.where('itemId').equals(set.itemId).toArray()).filter((s) => s.position > set.position);
    await db.sets.update(id, changes);
    for (const field of ['weight', 'reps'] as const) {
      if (!(field in changes)) continue;
      const key = `${id}:${field}`;
      if (!typing.has(key)) typing.set(key, followersOf(set, below, field));
      const ids = new Set(typing.get(key));
      for (const later of below) if (ids.has(later.id) && !later.done && !later.isWarmup) await db.sets.update(later.id, { [field]: changes[field] });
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
export function formatNumber(n: number | null): string {
  return n === null ? '' : String(n);
}
