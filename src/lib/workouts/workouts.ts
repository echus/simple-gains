import { ulid } from 'ulid';
import { db } from '../db';
import type { Workout, WorkoutItem, WorkoutSet } from '../types';
import { addDays, defaultName, isDefaultName, localDate, localTime } from './dates';
import { byPosition } from './order';

// A workout goes by its last change. Its length runs from its start to that change. Ten minutes
// without one and its timer stops on that length, as it would end there. Two hours without one
// and it has ended - long enough for a long cardio block between sets. Later edits then don't
// move its end, and the app no longer opens into it. A change before then counts the break as
// part of the workout. Finish ends it at once (finishWorkout).
const PAUSE_AFTER = 10 * 60 * 1000;
const END_AFTER = 2 * 60 * 60 * 1000;

export type WorkoutState = 'going' | 'paused' | 'ended' | 'planned' | 'missed';

/** What decides a workout's state: its last change, and for a planned one its day. */
type StateOf = Pick<Workout, 'lastActivityAt'> & Partial<Pick<Workout, 'date' | 'planned' | 'saved' | 'endedAt'>>;

/** Whether a workout is going (changed in the last 10 minutes), paused or ended (two hours). */
export function workoutState(workout: StateOf, now = Date.now()): WorkoutState {
  // Planned and not started: still to come today or later, missed once its day is gone. A saved
  // workout has no day and is always planned
  if (workout.saved) return 'planned';
  if (workout.planned) return workout.date! < localDate(new Date(now)) ? 'missed' : 'planned';
  if (workout.endedAt) return 'ended';
  const idle = now - Date.parse(workout.lastActivityAt);
  return idle < PAUSE_AFTER ? 'going' : idle < END_AFTER ? 'paused' : 'ended';
}

/**
 * How long a workout has run: to now while it's going, else to its last change. Null when it
 * ended with no change after its start - no length was recorded, as for an imported workout.
 */
export function workoutLength(workout: StateOf & Pick<Workout, 'createdAt'>, now = Date.now()): number | null {
  if (workout.planned) return 0;
  const state = workoutState(workout, now);
  const end = state === 'going' ? now : Date.parse(workout.lastActivityAt);
  const length = end - Date.parse(workout.createdAt);
  if (state === 'ended' && length <= 0) return null;
  return Math.max(0, length);
}

/** Notes a change to a workout, while it hasn't ended. Call inside a transaction. */
export async function markActivity(id: string, now = new Date()): Promise<void> {
  const workout = await db.workouts.get(id);
  if (!workout || workout.saved) return; // a template never starts
  if (workout.planned) return startPlanned(workout, now);
  if (workoutState(workout, now.getTime()) !== 'ended') {
    await db.workouts.update(id, { lastActivityAt: now.toISOString() });
  }
}

/**
 * A planned workout changed: on its day it starts, the timer counting from now. Before its day
 * it stays planned - it's being planned. After its day (missed, filled in later) it's done that
 * day, with no time running.
 */
async function startPlanned(workout: Workout, now: Date): Promise<void> {
  const today = localDate(now);
  if (workout.date > today) return;
  const at = now.toISOString();
  if (workout.date === today) await db.workouts.update(workout.id, { planned: false, time: localTime(now), createdAt: at, lastActivityAt: at });
  else await db.workouts.update(workout.id, { planned: false, lastActivityAt: workout.createdAt });
}

/**
 * Ends a session at once, as Finish does. Going, its length runs to now. Paused, it already
 * stands on its last change - the timer never drops back or jumps on. Call inside edit, so undo
 * brings it back.
 */
export async function finishWorkout(id: string, now = new Date()): Promise<void> {
  const workout = await db.workouts.get(id);
  if (!workout || workout.saved || workout.planned || workout.endedAt) return;
  const at = now.toISOString();
  const going = workoutState(workout, now.getTime()) === 'going';
  await db.workouts.update(id, { endedAt: at, ...(going && { lastActivityAt: at }) });
}

/** Takes back Finish: the session goes by its last change again. */
export async function unfinishWorkout(id: string): Promise<void> {
  await db.workouts.update(id, { endedAt: undefined });
}

// How long after Finish a session can still be gone on with
const RESUME_FOR = 30 * 60 * 1000;

/** Whether a session was finished in the last half hour, so it can be resumed. */
export function canResume(workout: StateOf, now = Date.now()): boolean {
  if (workout.saved || workout.planned || !workout.endedAt) return false;
  return now - Date.parse(workout.endedAt) < RESUME_FOR;
}

/**
 * Goes on with a finished session: the timer runs again from its start, the break since counted
 * in. Resuming is a change itself, so one finished long after its last one is going too. Call
 * inside edit.
 */
export async function resumeWorkout(id: string, now = new Date()): Promise<void> {
  const workout = await db.workouts.get(id);
  if (!workout || !canResume(workout, now.getTime())) return;
  await db.workouts.update(id, { endedAt: undefined, lastActivityAt: now.toISOString() });
}

// An end earlier in the day than the start is the next day's, up to this long after the start.
// Longer, and it's taken for a slip
const LONGEST_OVERNIGHT = 12 * 60 * 60 * 1000;

/**
 * Sets when a session started, as HH:MM on its day. One that has ended keeps its end - or goes
 * on without one, if no length was recorded. Returns why not, if the time can't be. Call inside
 * edit, as setEnd.
 */
export async function setStart(id: string, time: string, now = new Date()): Promise<string | null> {
  const workout = await db.workouts.get(id);
  if (!workout || workout.saved || workout.planned) return null;
  const start = new Date(`${workout.date}T${time}`);
  if (start > now) return 'The start must be before now';
  const at = start.toISOString();
  // Going or paused, its last change stays - or comes along, if the start is now after it
  let end: Partial<Workout> = at > workout.lastActivityAt ? { lastActivityAt: at } : {};
  if (workoutState(workout, now.getTime()) === 'ended') {
    const timed = workout.lastActivityAt > workout.createdAt;
    if (timed && at >= workout.lastActivityAt) return 'The start must be before the end';
    end = endingAt(workout, timed ? workout.lastActivityAt : at);
  }
  await db.workouts.update(id, { createdAt: at, time, updatedAt: now.toISOString(), ...end });
  return null;
}

/** Sets when an ended session ended, as HH:MM: the first such time after its start. See setStart. */
export async function setEnd(id: string, time: string, now = new Date()): Promise<string | null> {
  const workout = await db.workouts.get(id);
  if (!workout || workout.saved || workout.planned || workoutState(workout, now.getTime()) !== 'ended') return null;
  const start = new Date(workout.createdAt);
  let end = new Date(`${localDate(start)}T${time}`);
  if (end <= start) {
    end = new Date(`${addDays(localDate(start), 1)}T${time}`);
    if (end.getTime() - start.getTime() > LONGEST_OVERNIGHT) return 'The end must be after the start';
  }
  if (end > now) return 'The end must be before now';
  await db.workouts.update(id, { ...endingAt(workout, end.toISOString()), updatedAt: now.toISOString() });
  return null;
}

// Ended by hand from here on: gone by its last change, an end in the last two hours would have
// it going again
const endingAt = (workout: Workout, at: string) => ({ lastActivityAt: at, endedAt: workout.endedAt ?? at });

/** Plans an empty workout on a later day (or today), its name from the day. Returns its id. */
export async function planWorkout(date: string, now = new Date()): Promise<string> {
  const at = now.toISOString();
  const workout: Workout = {
    id: ulid(now.getTime()),
    date,
    time: null,
    name: defaultName(date),
    notes: '',
    createdAt: at,
    updatedAt: at,
    lastActivityAt: at,
    planned: true,
  };
  await db.workouts.add(workout);
  return workout.id;
}

/** A blank workout for now. Returns its id. */
export async function newWorkout(now = new Date()): Promise<string> {
  const at = now.toISOString();
  const date = localDate(now);
  const workout: Workout = {
    id: ulid(now.getTime()),
    date,
    time: localTime(now),
    name: defaultName(date),
    notes: '',
    createdAt: at,
    updatedAt: at,
    lastActivityAt: at,
  };
  await db.workouts.add(workout);
  return workout.id;
}

export async function updateWorkout(
  id: string,
  changes: Partial<Pick<Workout, 'name' | 'notes' | 'date' | 'time'>>,
  now = new Date(),
): Promise<void> {
  await db.workouts.update(id, { ...changes, updatedAt: now.toISOString() });
}

/** Deletes a workout with its exercises and sets. */
export async function deleteWorkout(id: string): Promise<void> {
  await db.transaction('rw', db.workouts, db.items, db.sets, async () => {
    const itemIds = await db.items.where('workoutId').equals(id).primaryKeys();
    await db.sets.where('itemId').anyOf(itemIds).delete();
    await db.items.bulkDelete(itemIds);
    await db.workouts.delete(id);
  });
}

/**
 * Deletes a workout that was opened and left with nothing in it - no exercise, no note and the
 * name it started with - so stray taps on New don't fill the list. Returns whether it did.
 */
export async function dropIfEmpty(id: string): Promise<boolean> {
  return db.transaction('rw', db.workouts, db.items, async () => {
    const workout = await db.workouts.get(id);
    if (!workout || workout.notes.trim()) return false;
    if (workout.name.trim() && (workout.saved || !isDefaultName(workout.name, workout.date))) return false;
    if ((await db.items.where('workoutId').equals(id).count()) > 0) return false;
    await db.workouts.delete(id);
    return true;
  });
}

/** The newest workout that hasn't ended, if any: the app opens into it. */
export async function workoutToResume(now = new Date()): Promise<Workout | undefined> {
  const since = localDate(new Date(now.getTime() - END_AFTER - 24 * 60 * 60 * 1000)); // any start since yesterday
  const recent = await db.workouts
    .where('date')
    .aboveOrEqual(since)
    .filter((w) => !w.planned && workoutState(w, now.getTime()) !== 'ended' && Date.parse(w.createdAt) <= now.getTime())
    .toArray();
  return recent.sort((a, b) => (a.lastActivityAt < b.lastActivityAt ? 1 : -1))[0];
}

export interface LoadedItem {
  item: WorkoutItem;
  sets: WorkoutSet[];
}

export interface LoadedWorkout {
  workout: Workout;
  items: LoadedItem[];
}

/** A workout with its exercises and sets in order, or undefined once it's gone. */
export async function loadWorkout(id: string): Promise<LoadedWorkout | undefined> {
  return db.transaction('r', db.workouts, db.items, db.sets, async () => {
    const workout = await db.workouts.get(id);
    if (!workout) return undefined;
    const items = (await db.items.where('workoutId').equals(id).toArray()).sort(byPosition);
    const sets = await db.sets.where('itemId').anyOf(items.map((i) => i.id)).toArray();
    return {
      workout,
      items: items.map((item) => ({ item, sets: sets.filter((s) => s.itemId === item.id).sort(byPosition) })),
    };
  });
}

export interface WorkoutSummary {
  workout: Workout;
  exerciseNames: string[];
}

/** Newest first: by date, then time, then when it was made. */
export function byNewest(a: Workout, b: Workout): number {
  const ka = `${a.date} ${a.time ?? ''} ${a.createdAt}`;
  const kb = `${b.date} ${b.time ?? ''} ${b.createdAt}`;
  return ka < kb ? 1 : ka > kb ? -1 : 0;
}

/** Earliest first within a day: by start time, then when it was made. */
function byStart(a: Workout, b: Workout): number {
  return -byNewest(a, b);
}

/** Each workout's place in its day, from 1, earliest first. Its link is its date and this number. */
export function dayNumbers(workouts: Workout[]): Map<string, number> {
  const out = new Map<string, number>();
  const seen = new Map<string, number>();
  for (const w of [...workouts].sort(byStart)) {
    const n = (seen.get(w.date) ?? 0) + 1;
    seen.set(w.date, n);
    out.set(w.id, n);
  }
  return out;
}

/** A workout's date and its place in that day (see dayNumbers): what its link names. */
export async function placeInDay(id: string): Promise<{ date: string; n: number } | undefined> {
  const workout = await db.workouts.get(id);
  if (!workout) return undefined;
  const day = await db.workouts.where('date').equals(workout.date).toArray();
  return { date: workout.date, n: dayNumbers(day).get(id)! };
}

/** The id of a day's nth workout, earliest first - what a link names. */
export async function workoutOnDay(date: string, n: number): Promise<string | undefined> {
  const day = (await db.workouts.where('date').equals(date).toArray()).sort(byStart);
  return day[n - 1]?.id;
}

/** Every workout on a day, newest first, with the names of its exercises in order. Not templates. */
export async function listWorkouts(): Promise<WorkoutSummary[]> {
  return db.transaction('r', db.workouts, db.items, async () => {
    const [workouts, items] = await Promise.all([db.workouts.filter((w) => !w.saved).toArray(), db.items.toArray()]);
    const byWorkout = new Map<string, WorkoutItem[]>();
    for (const item of items) byWorkout.set(item.workoutId, [...(byWorkout.get(item.workoutId) ?? []), item]);
    return workouts.sort(byNewest).map((workout) => ({
      workout,
      exerciseNames: (byWorkout.get(workout.id) ?? [])
        .sort(byPosition)
        .map((i) => i.nameAsTyped)
        .filter(Boolean), // not one added but not named yet
    }));
  });
}
