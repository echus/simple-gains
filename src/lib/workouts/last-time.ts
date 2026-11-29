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

/**
 * The sets in short, after "Last time: ", in `unit`, as parts to show apart. The same weight
 * and reps throughout: "3×8 @ 60 kg". The same weight: "60 kg × 8, 8, 6". Weights that change:
 * each run of one weight is a part - "60×8", "62.5×6, 5", "57.5×10 kg".
 */
export function lastTimeParts(sets: WorkoutSet[], unit: Unit): string[] {
  // A true minus sign for assistance
  const shown = sets.map((s) => ({ weight: formatNumber(toShown(s.weight, unit)).replace('-', '−'), reps: s.reps }));
  const reps = shown.map((s) => s.reps);
  if (new Set(shown.map((s) => s.weight)).size === 1) {
    if (sets.length > 1 && new Set(reps).size === 1) return [`${sets.length}×${reps[0]} @ ${shown[0].weight} ${unit}`];
    return [`${shown[0].weight} ${unit} × ${reps.join(', ')}`];
  }
  const runs: { weight: string; reps: (number | null)[] }[] = [];
  for (const s of shown) {
    const run = runs.at(-1);
    if (run?.weight === s.weight) run.reps.push(s.reps);
    else runs.push({ weight: s.weight, reps: [s.reps] });
  }
  const parts = runs.map((r) => `${r.weight}×${r.reps.join(', ')}`);
  parts[parts.length - 1] += ` ${unit}`;
  return parts;
}

/** The sets in short on one line, the parts apart with dots: "60×8 · 62.5×6, 5 kg". */
export function formatLastTime(sets: WorkoutSet[], unit: Unit): string {
  return lastTimeParts(sets, unit).join(' · ');
}
