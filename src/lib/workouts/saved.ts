import { ulid } from 'ulid';
import { db } from '../db';
import type { Workout, WorkoutItem } from '../types';
import { addDays } from './dates';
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
  lastDone: string | null; // the day of the newest session started from it, if any
}

/** The template a session came from: its own note of it, or a block copy's id (see planId). */
export function sourceOf(w: Pick<Workout, 'id' | 'blockId' | 'fromId'>): string | undefined {
  return w.fromId ?? (w.blockId ? w.id.slice(w.id.lastIndexOf('-') + 1) : undefined);
}

/** Each template's last day done: the newest session from it that started. */
function lastDoneOf(workouts: Workout[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const w of workouts) {
    if (w.saved || w.planned) continue;
    const from = sourceOf(w);
    if (from && w.date > (out.get(from) ?? '')) out.set(from, w.date);
  }
  return out;
}

/** Every template, newest first, with the names of its exercises in order. Archived ones too. */
export async function listSaved(): Promise<SavedSummary[]> {
  return db.transaction('r', db.workouts, db.items, async () => {
    const all = await db.workouts.toArray();
    const saved = all.filter((w) => !!w.saved);
    const lastDone = lastDoneOf(all);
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
        lastDone: lastDone.get(workout.id) ?? null,
      }));
  });
}

/** The ones in use, most recently done first, then the ones never done, newest first. */
export const byLastDone = (a: SavedSummary, b: SavedSummary) => (b.lastDone ?? '').localeCompare(a.lastDone ?? '');

// What counts as a workout being rotated through, for Up next
const ROTATION_DAYS = 28;

/**
 * With no block to say what's next: the template done longest ago among those done in the last
 * four weeks - the one due in a rotation. None done lately: undefined.
 */
export function upNext(saved: SavedSummary[], today: string): SavedSummary | undefined {
  const since = addDays(today, -ROTATION_DAYS);
  return saved
    .filter((s) => !s.workout.archived && s.lastDone && s.lastDone >= since && s.lastDone < today)
    .sort((a, b) => a.lastDone!.localeCompare(b.lastDone!))[0];
}
