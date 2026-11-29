import { db } from '../db';
import type { Unit, WorkoutSet } from '../types';
import { byPosition } from './order';
import { convertWeight, formatNumber } from './sets';
import { byNewest } from './workouts';

/** What an exercise was done with in an earlier workout: its done working sets, in order. */
export interface LastTime {
  date: string; // the workout's
  sets: WorkoutSet[];
  withWarmups: WorkoutSet[]; // every done set, warm-ups too: what a new exercise starts from
}

/**
 * The latest workout before `workoutId` where the exercise has a done working set, by its
 * `exerciseId` whatever the name typed there. Warm-ups and sets never ticked are left out. An
 * exercise in it twice gives the sets of both, in order.
 */
export async function lastTime(exerciseId: string, workoutId: string): Promise<LastTime | null> {
  if (!exerciseId) return null;
  return db.transaction('r', db.workouts, db.items, db.sets, async () => {
    const current = await db.workouts.get(workoutId);
    const items = (await db.items.where('exerciseId').equals(exerciseId).toArray()).filter((i) => i.workoutId !== workoutId);
    const workouts = (await db.workouts.bulkGet([...new Set(items.map((i) => i.workoutId))]))
      .filter((w) => w !== undefined)
      .filter((w) => !current || byNewest(w, current) > 0) // earlier than this one
      .sort(byNewest);
    for (const workout of workouts) {
      const its = items.filter((i) => i.workoutId === workout.id).sort(byPosition);
      const done: WorkoutSet[] = [];
      for (const item of its) {
        const all = (await db.sets.where('itemId').equals(item.id).toArray()).sort(byPosition);
        done.push(...all.filter((s) => s.done && s.weight !== null && s.reps !== null));
      }
      const sets = done.filter((s) => !s.isWarmup);
      if (sets.length) return { date: workout.date, sets, withWarmups: done };
    }
    return null;
  });
}

/** Sets in one unit, converted where they were in the other (see convertWeight). */
export function inUnit(sets: WorkoutSet[], unit: Unit): WorkoutSet[] {
  return sets.map((s) => ({ ...s, weight: convertWeight(s.weight, s.unit, unit), unit }));
}

/** A weight for reading: a true minus sign for assistance. */
const weight = (s: WorkoutSet) => formatNumber(s.weight).replace('-', '−');

/**
 * The sets in short, after "Last time: ". The same weight and reps throughout: "3×8 @ 60 kg".
 * The same weight: "60 kg × 8, 8, 6". Weights that change: "60×8, 62.5×6 kg". Sets in two
 * units each carry their own: "60 kg×8, 135 lb×5".
 */
export function formatLastTime(sets: WorkoutSet[]): string {
  if (new Set(sets.map((s) => s.unit)).size > 1) return sets.map((s) => `${weight(s)} ${s.unit}×${s.reps}`).join(', ');
  const unit = sets[0].unit;
  if (new Set(sets.map(weight)).size > 1) return `${sets.map((s) => `${weight(s)}×${s.reps}`).join(', ')} ${unit}`;
  const reps = sets.map((s) => s.reps);
  if (sets.length > 1 && new Set(reps).size === 1) return `${sets.length}×${reps[0]} @ ${weight(sets[0])} ${unit}`;
  return `${weight(sets[0])} ${unit} × ${reps.join(', ')}`;
}
