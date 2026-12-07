import { db } from '../db';
import { builtInById } from '../exercises/built-in';
import { guessRegion, regionOf, type Region } from '../exercises/region';
import type { Exercise, Workout, WorkoutSet } from '../types';
import { byStrength, estimatedMax } from './last-time';
import { byPosition } from './order';
import { byNewest } from './workouts';

// Every exercise logged, for the list of exercises, and every session of one, for its history
// page and chart (see SPEC "History").

export interface Logged {
  exerciseId: string;
  name: string; // as on its history page: the exercise's name, or as typed the last time
  sessions: number; // workouts it's in
  last: string; // the date of the latest
  best: WorkoutSet | null; // the best set of all (see byStrength)
  region: Region | null; // null when it can't be told (see region.ts)
  bests: { date: string; weight: number }[]; // each session's best set's weight, oldest first
}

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

/** Every exercise in a workout done or under way, the latest done first. */
export async function loggedExercises(): Promise<Logged[]> {
  return db.transaction('r', db.exercises, db.workouts, db.items, db.sets, async () => {
    const custom = new Map((await db.exercises.toArray()).map((e) => [e.id, e]));
    const workouts = new Map((await db.workouts.toArray()).filter((w) => !w.planned).map((w) => [w.id, w]));
    const items = (await db.items.toArray()).filter((i) => i.exerciseId && workouts.has(i.workoutId));
    const setsOf = new Map<string, WorkoutSet[]>();
    for (const s of await db.sets.where('itemId').anyOf(items.map((i) => i.id)).toArray())
      setsOf.set(s.itemId, [...(setsOf.get(s.itemId) ?? []), s]);

    const out = new Map<string, { typed: string; best: WorkoutSet | null; latest: Workout; in: Set<string>; bests: Map<string, number> }>();
    for (const item of items) {
      const workout = workouts.get(item.workoutId)!;
      const best = (setsOf.get(item.id) ?? []).filter(isWorkingSet).reduce<WorkoutSet | null>((b, s) => (!b || byStrength(s, b) > 0 ? s : b), null);
      const seen = out.get(item.exerciseId);
      if (!seen) {
        const bests = new Map(best ? [[workout.date, best.weight!]] : []);
        out.set(item.exerciseId, { typed: item.nameAsTyped, best, latest: workout, in: new Set([workout.id]), bests });
        continue;
      }
      if (best && best.weight! > (seen.bests.get(workout.date) ?? -Infinity)) seen.bests.set(workout.date, best.weight!);
      seen.in.add(workout.id); // once each, though it may be in a workout twice
      if (byNewest(workout, seen.latest) < 0) Object.assign(seen, { typed: item.nameAsTyped, latest: workout });
      if (best && (!seen.best || byStrength(best, seen.best) > 0)) seen.best = best;
    }
    return [...out.entries()]
      .sort(([, a], [, b]) => byNewest(a.latest, b.latest))
      .map(([exerciseId, e]) => {
        const exercise = builtInById.get(exerciseId) ?? custom.get(exerciseId);
        const name = exercise?.displayName ?? e.typed;
        const region = (exercise && regionOf(exercise)) ?? guessRegion(name);
        const bests = [...e.bests].sort(([a], [b]) => a.localeCompare(b)).map(([date, weight]) => ({ date, weight }));
        return { exerciseId, name, sessions: e.in.size, last: e.latest.date, best: e.best, region, bests };
      });
  });
}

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
