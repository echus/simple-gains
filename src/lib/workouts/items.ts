import { generateKeyBetween } from 'fractional-indexing';
import { ulid } from 'ulid';
import { db } from '../db';
import { saveAlias } from '../exercises/aliases';
import { exerciseForName } from '../exercises/custom';
import type { WorkoutItem, WorkoutSet } from '../types';
import { positionAtEnd, positionBefore } from './order';
import { lastTime } from './last-time';
import { firstPosition, valuesOf } from './sets';

/**
 * Adds an exercise at the end of the workout, with one blank set. Returns its id. With no name
 * it has no exercise yet (exerciseId ''): naming it later picks one (see renameItem).
 */
/** A typed name tidied: no space at the ends, and one between words. */
export const tidyName = (name: string) => name.trim().replace(/\s+/g, ' ');

export async function addItem(workoutId: string, name = ''): Promise<string> {
  const typed = tidyName(name);
  return db.transaction('rw', [db.exercises, db.items, db.sets], async () => {
    const exercise = typed ? await exerciseForName(typed) : null;
    const siblings = await db.items.where('workoutId').equals(workoutId).toArray();
    const item: WorkoutItem = {
      id: ulid(),
      workoutId,
      exerciseId: exercise?.id ?? '',
      nameAsTyped: typed,
      position: positionAtEnd(siblings),
      notes: '',
    };
    const set: WorkoutSet = {
      id: ulid(),
      itemId: item.id,
      position: firstPosition(),
      weight: null,
      reps: null,
      isWarmup: false,
      done: false,
    };
    await db.items.add(item);
    await db.sets.add(set);
    return item.id;
  });
}

export async function updateItemNotes(id: string, notes: string): Promise<void> {
  await db.items.update(id, { notes });
}

/** Moves an exercise to just before another in its workout, or to the end with null. */
export async function moveItem(id: string, beforeId: string | null): Promise<void> {
  await db.transaction('rw', db.items, async () => {
    const item = await db.items.get(id);
    if (!item) return;
    const siblings = await db.items.where('workoutId').equals(item.workoutId).toArray();
    await db.items.update(id, { position: positionBefore(siblings, id, beforeId) });
  });
}

/** Deletes an exercise from its workout, with its sets. */
export async function deleteItem(id: string): Promise<void> {
  await db.transaction('rw', db.items, db.sets, async () => {
    await db.sets.where('itemId').equals(id).delete();
    await db.items.delete(id);
  });
}

/**
 * Renames an exercise in a workout: the name it shows and the exercise it points to. Other
 * workouts keep theirs. `pick` is the exercise picked for it (see ExerciseCard). With none, the
 * name is a custom exercise of its own, made if new.
 */
export async function renameItem(id: string, name: string, pick?: Pick): Promise<void> {
  const typed = tidyName(name);
  if (!typed) throw new Error('An exercise needs a name.');
  await db.transaction('rw', [db.exercises, db.aliases, db.items, db.sets, db.workouts], async () => {
    const item = await db.items.get(id);
    if (!item) return;
    const exerciseId = pick ? pick.exerciseId : (await exerciseForName(typed)).id;
    if (pick?.alias) await saveAlias(pick.alias, exerciseId);
    await db.items.update(id, { nameAsTyped: typed, exerciseId });
    if (exerciseId !== item.exerciseId) await startFromLastTime(item.id, exerciseId, item.workoutId);
  });
}

/** An exercise picked for a name (see ExerciseCard), and the typed name to save as its alias. */
export interface Pick {
  exerciseId: string;
  alias?: string;
}

/**
 * An exercise still on its one blank set starts from last time: a set for each done set there,
 * warm-ups too, with its weight and reps - or time and distance. Not done.
 */
async function startFromLastTime(itemId: string, exerciseId: string, workoutId: string): Promise<void> {
  const sets = await db.sets.where('itemId').equals(itemId).toArray();
  const [blank] = sets;
  if (sets.length !== 1 || blank.done || [blank.weight, blank.reps, blank.seconds, blank.distance].some((v) => v != null)) return;
  const last = await lastTime(exerciseId, workoutId);
  if (!last) return;
  let position = blank.position;
  for (const [i, from] of last.withWarmups.entries()) {
    const values = valuesOf(from);
    if (i === 0) await db.sets.update(blank.id, values);
    else {
      position = generateKeyBetween(position, null);
      await db.sets.add({ id: ulid(), itemId, position, ...values, done: false });
    }
  }
}
