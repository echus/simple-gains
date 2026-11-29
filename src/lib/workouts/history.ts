import { db } from '../db';
import { builtInById } from '../exercises/built-in';
import type { Exercise, Workout, WorkoutSet } from '../types';
import { estimatedMax } from './last-time';
import { byPosition } from './order';
import { byNewest } from './workouts';

// Every session of one exercise, for its history page and chart (see SPEC "History").

export interface Session {
  workout: Workout;
  names: string[]; // as typed there - the exercise may be in it twice
  sets: WorkoutSet[]; // every set, warm-ups and sets not done too, in order
  best: WorkoutSet | null; // the heaviest done working set, the most reps of those
  max: number | null; // the highest estimated one-rep max of its done working sets
}

export interface History {
  exercise: Exercise | null; // null for an id nothing knows
  sessions: Session[]; // newest first
}

/** A done working set with a weight and reps: what the chart and the bests count. */
export const isWorkingSet = (s: WorkoutSet) => s.done && !s.isWarmup && s.weight !== null && s.reps !== null;

export async function exerciseHistory(exerciseId: string): Promise<History> {
  return db.transaction('r', db.exercises, db.workouts, db.items, db.sets, async () => {
    const exercise = builtInById.get(exerciseId) ?? (await db.exercises.get(exerciseId)) ?? null;
    const items = await db.items.where('exerciseId').equals(exerciseId).toArray();
    // Not planned ones: they're still to come
    const workouts = (await db.workouts.bulkGet([...new Set(items.map((i) => i.workoutId))])).filter((w): w is Workout => !!w && !w.planned).sort(byNewest);
    const sessions: Session[] = [];
    for (const workout of workouts) {
      const its = items.filter((i) => i.workoutId === workout.id).sort(byPosition);
      const sets: WorkoutSet[] = [];
      for (const item of its) sets.push(...(await db.sets.where('itemId').equals(item.id).toArray()).sort(byPosition));
      const working = sets.filter(isWorkingSet);
      const best = working.reduce<WorkoutSet | null>(
        (b, s) => (!b || s.weight! > b.weight! || (s.weight === b.weight && s.reps! > b.reps!) ? s : b),
        null,
      );
      const max = working.length ? Math.max(...working.map(estimatedMax)) : null;
      sessions.push({ workout, names: [...new Set(its.map((i) => i.nameAsTyped))], sets, best, max });
    }
    return { exercise, sessions };
  });
}
