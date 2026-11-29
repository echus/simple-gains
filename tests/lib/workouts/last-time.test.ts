import '../reset';
import { describe, expect, it } from 'vitest';
import { db } from '$lib/db';
import { addItem, renameItem } from '$lib/workouts/items';
import { formatLastTime, inUnit, lastTime } from '$lib/workouts/last-time';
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

  it('reads in the unit set in the menu once converted', () => {
    expect(formatLastTime(inUnit(sets([[135, 5, 'lb'], [135, 5, 'lb']]), 'kg'))).toBe('2×5 @ 61.25 kg');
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
  it("starts from every set done last time, warm-ups too, none of them done", async () => {
    await workoutWith(23, 'Squat', [[40, 5, true, true], [60, 8, true], [65, 6, true], [70, 3, false]]);
    const workout = await newWorkout(new Date(2026, 10, 26, 18, 0));
    const item = await addItem(workout);
    await renameItem(item, 'Squat');
    const rows = (await db.sets.where('itemId').equals(item).toArray()).sort(byPosition);
    expect(rows.map((s) => [s.weight, s.reps, s.isWarmup, s.done, s.unit])).toEqual([
      [40, 5, true, false, 'kg'],
      [60, 8, false, false, 'kg'],
      [65, 6, false, false, 'kg'],
    ]);
  });

  it('converts sets done in the other unit to the one set in the menu', async () => {
    const { item: before } = await workoutWith(23, 'Squat', [[135, 5, true]]);
    const [set] = await db.sets.where('itemId').equals(before).toArray();
    await updateSet(set.id, { unit: 'lb' });
    const workout = await newWorkout(new Date(2026, 10, 26, 18, 0));
    const item = await addItem(workout);
    await renameItem(item, 'Squat');
    const [first] = await db.sets.where('itemId').equals(item).toArray();
    expect(first).toMatchObject({ weight: 61.25, reps: 5, unit: 'kg' });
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
