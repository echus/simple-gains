import { db } from '../db';
import { isCardio } from '../exercises/region';
import type { Unit, WorkoutSet } from '../types';
import { distanceShown, toShown, type DistanceUnit } from '../units';
import { byPosition } from './order';
import { formatNumber, formatTime } from './sets';
import { byNewest } from './workouts';

/** A set and the day of its workout. */
export interface DatedSet {
  set: WorkoutSet;
  date: string;
}

/** What an exercise was done with in earlier workouts. */
export interface LastTime {
  date: string; // the latest one's
  sets: WorkoutSet[]; // its done working sets, in order. For cardio, the easy parts too
  withWarmups: WorkoutSet[]; // every done set there, warm-ups too: what a new exercise starts from
  best: DatedSet | null; // the best set of all (see byStrength). None for cardio
}

/** A set with something in it: a weight and reps, or for cardio a time or a distance. */
export const isFilled = (s: WorkoutSet, cardio: boolean) => (cardio ? s.seconds != null || s.distance != null : s.weight !== null && s.reps !== null);

/**
 * Estimated one-rep max by Epley: weight × (1 + reps / 30). One rep is its weight. For no weight
 * or assistance (0 or below) it means nothing, so it's the weight.
 */
export function estimatedMax(set: WorkoutSet): number {
  const weight = set.weight!;
  return weight > 0 && set.reps! > 1 ? weight * (1 + set.reps! / 30) : weight;
}

/**
 * Which set is stronger: the higher estimated one-rep max - it weighs the weight and the reps
 * together. Then the heavier, then the most reps (for no weight or assistance, all one max).
 */
export const byStrength = (a: WorkoutSet, b: WorkoutSet) =>
  estimatedMax(a) - estimatedMax(b) || a.weight! - b.weight! || a.reps! - b.reps!;

/**
 * The latest workout before `workoutId` where the exercise has a done working set, by its
 * `exerciseId` whatever the name typed there, and its best sets in every workout before this
 * one. Warm-ups and sets never ticked are left out. An exercise in a workout twice gives the
 * sets of both, in order.
 */
export async function lastTime(exerciseId: string, workoutId: string): Promise<LastTime | null> {
  if (!exerciseId) return null;
  const cardio = isCardio(exerciseId);
  return db.transaction('r', db.workouts, db.items, db.sets, async () => {
    const current = await db.workouts.get(workoutId);
    const items = (await db.items.where('exerciseId').equals(exerciseId).toArray()).filter((i) => i.workoutId !== workoutId);
    const workouts = (await db.workouts.bulkGet([...new Set(items.map((i) => i.workoutId))]))
      .filter((w) => w !== undefined)
      .filter((w) => !current || current.saved || byNewest(w, current) > 0) // earlier than this one - any for a saved workout, which has no day
      .sort(byNewest);
    let latest: Omit<LastTime, 'best'> | null = null;
    const working: DatedSet[] = [];
    // Oldest first, so the first of equal bests is the earliest
    for (const workout of [...workouts].reverse()) {
      const its = items.filter((i) => i.workoutId === workout.id).sort(byPosition);
      const done: WorkoutSet[] = [];
      for (const item of its) {
        const all = (await db.sets.where('itemId').equals(item.id).toArray()).sort(byPosition);
        done.push(...all.filter((s) => s.done && isFilled(s, cardio)));
      }
      const sets = cardio ? done : done.filter((s) => !s.isWarmup);
      if (sets.length) latest = { date: workout.date, sets, withWarmups: done };
      working.push(...sets.map((set) => ({ set, date: workout.date })));
    }
    if (!latest) return null;
    if (cardio) return { ...latest, best: null };
    // The first of equals: the earliest
    const best = working.reduce((b, s) => (byStrength(s.set, b.set) > 0 ? s : b));
    return { ...latest, best };
  });
}

/** One row of last time: a set, or a run of the same set. */
export interface LastTimeRow {
  reps: string; // "8", or "3 sets of 8" for a run
  weight: string; // "62.5 kg", "−20 kg" with its unit
}

/** A weight for reading, with its unit: a true minus sign for assistance. */
const weightIn = (set: WorkoutSet, unit: Unit) => `${formatNumber(toShown(set.weight, unit)).replace('-', '−')} ${unit}`;

/** One set as a row, reps first: "8 × 60 kg". */
export const setRow = (set: WorkoutSet, unit: Unit): LastTimeRow => ({ reps: String(set.reps), weight: weightIn(set, unit) });

/**
 * Last time as rows, reps first, in `unit`: a row for each set, "6 × 62.5 kg". A run of the
 * same weight and reps is one row: "3 sets of 8 × 60 kg".
 */
export function lastTimeRows(sets: WorkoutSet[], unit: Unit): LastTimeRow[] {
  const runs: { weight: string; reps: number | null; count: number }[] = [];
  for (const s of sets) {
    const weight = weightIn(s, unit);
    const run = runs.at(-1);
    if (run?.weight === weight && run.reps === s.reps) run.count++;
    else runs.push({ weight, reps: s.reps, count: 1 });
  }
  return runs.map(({ weight, reps, count }) => ({ reps: count > 1 ? `${count} sets of ${reps}` : String(reps), weight }));
}

/** A cardio part for reading: its time and distance, either left out when blank - "1:00 · 0.25 km". */
export function cardioText(set: Pick<WorkoutSet, 'seconds' | 'distance'>, unit: DistanceUnit): string {
  const distance = set.distance == null ? '' : `${formatNumber(distanceShown(set.distance, unit))} ${unit}`;
  return [formatTime(set.seconds), distance].filter(Boolean).join(' · ');
}

/** One row of cardio's last time: a part, or a run of the same - "8" × "1:00, easy 1:30". */
export interface CardioRow {
  count: string; // '' for once
  text: string;
}

/**
 * Cardio's last time as rows: a run of the same part is one row, and so is a run of the same
 * hard and easy parts, as intervals are - "8 × 1:00, easy 1:30".
 */
export function cardioRows(sets: WorkoutSet[], unit: DistanceUnit): CardioRow[] {
  const parts = sets.map((s) => (s.isWarmup ? `easy ${cardioText(s, unit)}` : cardioText(s, unit)));
  const rows: CardioRow[] = [];
  let i = 0;
  while (i < parts.length) {
    // The same pair over and over, or the same part
    let pairs = 0;
    while (parts[i + 1] !== undefined && parts[i] !== parts[i + 1] && parts[i + 2 * pairs] === parts[i] && parts[i + 2 * pairs + 1] === parts[i + 1]) pairs++;
    if (pairs > 1) {
      rows.push({ count: String(pairs), text: `${parts[i]}, ${parts[i + 1]}` });
      i += 2 * pairs;
      continue;
    }
    let same = 1;
    while (parts[i + same] === parts[i]) same++;
    rows.push({ count: same > 1 ? String(same) : '', text: parts[i] });
    i += same;
  }
  return rows;
}

/** A cardio exercise's done parts added up: "8 intervals · 16:00 · 2.4 km". Empty with none done. */
export function cardioTotals(sets: WorkoutSet[], unit: DistanceUnit): string {
  const done = sets.filter((s) => s.done);
  if (!done.length) return '';
  const hard = done.filter((s) => !s.isWarmup).length;
  const sum = (field: 'seconds' | 'distance') => (done.some((s) => s[field] != null) ? done.reduce((t, s) => t + (s[field] ?? 0), 0) : null);
  return [hard > 1 ? `${hard} intervals` : '', cardioText({ seconds: sum('seconds'), distance: sum('distance') }, unit)].filter(Boolean).join(' · ');
}
