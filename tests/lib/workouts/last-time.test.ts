import '../reset';
import { describe, expect, it } from 'vitest';
import { db } from '$lib/db';
import { addItem, renameItem } from '$lib/workouts/items';
import { formatLastTime, lastTime } from '$lib/workouts/last-time';
import { byPosition } from '$lib/workouts/order';
import { addSet, updateSet } from '$lib/workouts/sets';
import { newWorkout } from '$lib/workouts/workouts';
import type { Unit, WorkoutSet } from '$lib/types';

const sets = (list: [number, number, Unit?][]): WorkoutSet[] =>
  list.map(([weight, reps, unit = 'kg'], i) => ({
    id: `s${i}`,
    itemId: 'i',
    position: `a${i}`,
    weight,
    unit,
    reps,
    isWarmup: false,
    done: true,
  }));

describe('formatLastTime', () => {
  it.each([
    [[[60, 8], [60, 8], [60, 8]], '3×8 @ 60 kg'],
    [[[60, 8], [60, 8], [60, 6]], '60 kg × 8, 8, 6'],
    [[[60, 8], [62.5, 6], [62.5, 5]], '60×8, 62.5×6, 62.5×5 kg'],
    [[[-20, 8], [-20, 8]], '2×8 @ −20 kg'],
    [[[60, 8]], '60 kg × 8'],
    [[[60, 8], [135, 5, 'lb']], '60 kg×8, 135 lb×5'],
  ] as [[number, number, Unit?][], string][])('%j as "%s"', (list, hint) => {
    expect(formatLastTime(sets(list))).toBe(hint);
  });
});

/** A workout on a day with the exercise's sets as [weight, reps, done, warm-up]. */
async function workoutWith(day: number, name: string, list: [number, number, boolean, boolean?][]) {
  const workout = await newWorkout(new Date(2026, 10, day, 18, 0));
  const item = await addItem(workout, name);
  for (let i = 1; i < list.length; i++) await addSet(item);
  const rows = (await db.sets.where('itemId').equals(item).toArray()).sort(byPosition);
  for (const [i, [weight, reps, done, isWarmup = false]] of list.entries()) {
    await updateSet(rows[i].id, { weight, reps, done, isWarmup });
  }
  return { workout, item };
}

const exerciseOf = async (item: string) => (await db.items.get(item))!.exerciseId;

describe('lastTime', () => {
  it('is the latest earlier workout with the exercise done, any name, warm-ups and unticked sets out', async () => {
    await workoutWith(20, 'Squat', [[50, 5, true]]);
    await workoutWith(23, 'squat', [[40, 5, true, true], [60, 8, true], [60, 8, false]]);
    await workoutWith(25, 'Squat', [[70, 5, false]]); // nothing done: passed over
    const { workout, item } = await workoutWith(26, 'Squat', [[0, 0, false]]);
    const last = await lastTime(await exerciseOf(item), workout);
    expect(last?.date).toBe('2026-11-23');
    expect(last?.sets.map((s) => [s.weight, s.reps])).toEqual([[60, 8]]);
  });

  it('leaves out later workouts, and is none with nothing before', async () => {
    const { workout, item } = await workoutWith(20, 'Squat', [[50, 5, true]]);
    await workoutWith(23, 'Squat', [[60, 8, true]]);
    expect(await lastTime(await exerciseOf(item), workout)).toBeNull();
  });
});

describe('naming a new exercise', () => {
  it('starts its blank set from last time', async () => {
    await workoutWith(23, 'Squat', [[40, 5, true, true], [60, 8, true], [65, 6, true]]);
    const workout = await newWorkout(new Date(2026, 10, 26, 18, 0));
    const item = await addItem(workout);
    await renameItem(item, 'Squat');
    const [set] = await db.sets.where('itemId').equals(item).toArray();
    expect(set).toMatchObject({ weight: 60, reps: 8, unit: 'kg', done: false });
  });

  it('leaves sets already typed in', async () => {
    await workoutWith(23, 'Squat', [[60, 8, true]]);
    const workout = await newWorkout(new Date(2026, 10, 26, 18, 0));
    const item = await addItem(workout);
    const [set] = await db.sets.where('itemId').equals(item).toArray();
    await updateSet(set.id, { weight: 100 });
    await renameItem(item, 'Squat');
    expect(await db.sets.get(set.id)).toMatchObject({ weight: 100, reps: null });
  });
});
