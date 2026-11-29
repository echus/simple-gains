import { generateKeyBetween } from 'fractional-indexing';
import { ulid } from 'ulid';
import { db } from '../db';
import { defaultUnit } from '../settings.svelte';
import type { Unit, WorkoutSet } from '../types';
import { byPosition, positionAtEnd, positionBefore } from './order';

export function firstPosition(): string {
  return generateKeyBetween(null, null);
}

const KG_PER_LB = 0.45359237;

/**
 * A weight in another unit, rounded to what can be loaded: to 0.25 kg or 0.5 lb. The same
 * weight in the same unit.
 */
export function convertWeight(weight: number | null, from: Unit, to: Unit): number | null {
  if (weight === null || from === to) return weight;
  const step = to === 'kg' ? 0.25 : 0.5;
  const converted = to === 'kg' ? weight * KG_PER_LB : weight / KG_PER_LB;
  return Math.round(converted / step) * step;
}

/**
 * Adds a set at the end of an exercise: a copy of the last one, not done, in the unit set in
 * the menu - converted if the last one is in the other. Returns its id.
 */
export async function addSet(itemId: string): Promise<string> {
  return db.transaction('rw', db.sets, db.settings, async () => {
    const sets = (await db.sets.where('itemId').equals(itemId).toArray()).sort(byPosition);
    const last = sets.at(-1);
    const unit = await defaultUnit();
    const set: WorkoutSet = {
      id: ulid(),
      itemId,
      position: positionAtEnd(sets),
      weight: last ? convertWeight(last.weight, last.unit, unit) : null,
      unit,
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
  changes: Partial<Pick<WorkoutSet, 'weight' | 'reps' | 'unit' | 'isWarmup' | 'done'>>,
): Promise<void> {
  await db.sets.update(id, changes);
}

/**
 * Changes a set's weight or reps, and the sets below it follow: each later working set that
 * isn't done takes the new value while it's blank or still has the old one. A set given a value
 * of its own keeps it. Warm-ups neither lead nor follow.
 */
export async function updateSetAndBelow(id: string, changes: Partial<Pick<WorkoutSet, 'weight' | 'reps'>>): Promise<void> {
  await db.transaction('rw', db.sets, async () => {
    const set = await db.sets.get(id);
    if (!set) return;
    await db.sets.update(id, changes);
    if (set.isWarmup) return;
    const below = (await db.sets.where('itemId').equals(set.itemId).toArray())
      .filter((s) => s.position > set.position && !s.done && !s.isWarmup);
    for (const later of below) {
      const follow: Partial<WorkoutSet> = {};
      for (const field of ['weight', 'reps'] as const) {
        if (!(field in changes)) continue;
        if (later[field] === null || later[field] === set[field]) follow[field] = changes[field];
      }
      if (Object.keys(follow).length) await db.sets.update(later.id, follow);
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
