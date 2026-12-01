import { ulid } from 'ulid';
import { db } from '../db';
import type { Workout, WorkoutItem } from '../types';
import { byPosition } from './order';

// Templates: plans with no day - exercises and the sets to aim for, reps as a range if need
// be. Blocks repeat them (see blocks.ts). Each is a workout kept planned with no date, so the
// calendar, history, last time and CSV, which read done or dated workouts, never see it.

/** A new, empty template. Returns its id. */
export async function newSaved(now = new Date()): Promise<string> {
  const at = now.toISOString();
  const workout: Workout = { id: ulid(now.getTime()), date: '', time: null, name: '', notes: '', createdAt: at, updatedAt: at, lastActivityAt: at, planned: true, saved: true };
  await db.workouts.add(workout);
  return workout.id;
}

export interface SavedSummary {
  workout: Workout;
  exerciseNames: string[];
}

/** Every template, newest first, with the names of its exercises in order. */
export async function listSaved(): Promise<SavedSummary[]> {
  return db.transaction('r', db.workouts, db.items, async () => {
    const saved = await db.workouts.filter((w) => !!w.saved).toArray();
    const items = await db.items.where('workoutId').anyOf(saved.map((w) => w.id)).toArray();
    const byWorkout = new Map<string, WorkoutItem[]>();
    for (const item of items) byWorkout.set(item.workoutId, [...(byWorkout.get(item.workoutId) ?? []), item]);
    return saved
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : (a.name || 'Template').localeCompare(b.name || 'Template')))
      .map((workout) => ({
        workout,
        exerciseNames: (byWorkout.get(workout.id) ?? [])
          .sort(byPosition)
          .map((i) => i.nameAsTyped)
          .filter(Boolean),
      }));
  });
}
