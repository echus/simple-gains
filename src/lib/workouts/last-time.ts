import { db } from '../db';
import type { Unit, WorkoutSet } from '../types';
import { toShown } from '../units';
import { byPosition } from './order';
import { formatNumber } from './sets';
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

/** One row of last time: the reps of a run of sets at one weight, and that weight. */
export interface LastTimeRow {
  reps: string; // "8", "6, 5", "3 sets of 8"
  weight: string; // "62.5 kg", "−20 kg" with its unit
}

/**
 * Last time as rows, reps first, in `unit`. Each run of sets at one weight is a row:
 * "8 × 60 kg", "6, 5 × 62.5 kg". A run with the same reps throughout is "3 sets of 8".
 */
export function lastTimeRows(sets: WorkoutSet[], unit: Unit): LastTimeRow[] {
  const runs: { weight: string; reps: (number | null)[] }[] = [];
  for (const s of sets) {
    // A true minus sign for assistance
    const weight = `${formatNumber(toShown(s.weight, unit)).replace('-', '−')} ${unit}`;
    const run = runs.at(-1);
    if (run?.weight === weight) run.reps.push(s.reps);
    else runs.push({ weight, reps: [s.reps] });
  }
  return runs.map(({ weight, reps }) => ({
    reps: reps.length > 1 && new Set(reps).size === 1 ? `${reps.length} sets of ${reps[0]}` : reps.join(', '),
    weight,
  }));
}

/** Last time on one line, for reading out: "8 × 60 kg, then 6, 5 × 62.5 kg". */
export function formatLastTime(sets: WorkoutSet[], unit: Unit): string {
  return lastTimeRows(sets, unit)
    .map((r) => `${r.reps} × ${r.weight}`)
    .join(', then ');
}
