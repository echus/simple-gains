import '../reset';
import { describe, expect, it } from 'vitest';
import { db } from '$lib/db';
import { addItem, renameItem } from '$lib/workouts/items';
import { cardioRows, cardioTotals, estimatedMax, lastTime, lastTimeRows } from '$lib/workouts/last-time';
import { byPosition } from '$lib/workouts/order';
import { addSet, updateSet } from '$lib/workouts/sets';
import { newWorkout } from '$lib/workouts/workouts';
import type { WorkoutSet } from '$lib/types';

const sets = (list: [number, number][]): WorkoutSet[] =>
  list.map(([weight, reps], i) => ({
    id: `s${i}`,
    itemId: 'i',
    position: `a${i}`,
    weight,
    reps,
    isWarmup: false,
    done: true,
  }));

describe('lastTimeRows', () => {
  const rows = (list: [number, number][], unit: 'kg' | 'lb' = 'kg') => lastTimeRows(sets(list), unit).map((r) => `${r.reps} × ${r.weight}`);

  it.each([
    [[[60, 8], [60, 8], [60, 8]], ['3 sets of 8 × 60 kg']],
    [[[60, 8], [60, 8], [60, 6]], ['2 sets of 8 × 60 kg', '6 × 60 kg']],
    [[[60, 8], [62.5, 6], [62.5, 5], [57.5, 10]], ['8 × 60 kg', '6 × 62.5 kg', '5 × 62.5 kg', '10 × 57.5 kg']],
    [[[60, 8], [65, 5], [60, 8]], ['8 × 60 kg', '5 × 65 kg', '8 × 60 kg']],
    [[[-20, 8], [-20, 8]], ['2 sets of 8 × −20 kg']],
    [[[60, 8]], ['8 × 60 kg']],
  ] as [[number, number][], string[]][])('%j as %j', (list, expected) => {
    expect(rows(list)).toEqual(expected);
  });

  it('reads in lb when imperial is picked', () => {
    expect(rows([[61.235, 5], [61.235, 5]], 'lb')).toEqual(['2 sets of 5 × 135 lb']);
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

describe('best', () => {
  it('is the highest estimated one-rep max before this workout, any workout', async () => {
    await workoutWith(16, 'Squat', [[100, 3, true], [80, 12, true]]); // 110 and 112
    await workoutWith(20, 'Squat', [[105, 1, true], [90, 10, false]]); // 105; 120 never done
    await workoutWith(23, 'Squat', [[60, 8, true]]);
    const { workout, item } = await workoutWith(26, 'Squat', [[200, 1, true]]); // this one: left out
    const last = await lastTime(await exerciseOf(item), workout);
    expect([last?.best?.set.weight, last?.best?.set.reps, last?.best?.date]).toEqual([80, 12, '2026-11-16']);
  });

  it('is the heaviest, then the most reps, with no weight or assistance', () => {
    const [a, b, c] = sets([[0, 10], [0, 15], [-20, 20]]);
    expect(estimatedMax(a)).toBe(0);
    expect(estimatedMax(c)).toBe(-20);
    expect(estimatedMax({ ...b, weight: 100, reps: 1 })).toBe(100);
    expect(estimatedMax({ ...b, weight: 90, reps: 10 })).toBe(120);
  });
});

describe('naming a new exercise', () => {
  it("starts from every set done last time, warm-ups too, none of them done", async () => {
    await workoutWith(23, 'Squat', [[40, 5, true, true], [60, 8, true], [65, 6, true], [70, 3, false]]);
    const workout = await newWorkout(new Date(2026, 10, 26, 18, 0));
    const item = await addItem(workout);
    await renameItem(item, 'Squat');
    const rows = (await db.sets.where('itemId').equals(item).toArray()).sort(byPosition);
    expect(rows.map((s) => [s.weight, s.reps, s.isWarmup, s.done])).toEqual([
      [40, 5, true, false],
      [60, 8, false, false],
      [65, 6, false, false],
    ]);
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

/** Cardio parts as [seconds, metres, easy, done]. */
const parts = (list: [number | null, number | null, boolean, boolean?][]): WorkoutSet[] =>
  list.map(([seconds, distance, isWarmup, done = true], i) => ({
    id: `c${i}`,
    itemId: 'i',
    position: `a${i}`,
    weight: null,
    reps: null,
    seconds,
    distance,
    isWarmup,
    done,
  }));

describe('cardioRows', () => {
  const rows = (list: [number | null, number | null, boolean][]) => cardioRows(parts(list), 'km').map((r) => `${r.count}|${r.text}`);

  it('makes a run of the same hard and easy parts one row, as intervals are', () => {
    const intervals = Array.from({ length: 8 }, () => [[60, null, false], [90, null, true]] as [number, null, boolean][]).flat();
    expect(rows([[300, 1000, true], ...intervals, [300, null, true]])).toEqual(['|easy 5:00 · 1 km', '8|1:00, easy 1:30', '|easy 5:00']);
  });

  it('makes a run of the same part one row, and leaves a steady run as it is', () => {
    expect(rows([[1200, 5000, false]])).toEqual(['|20:00 · 5 km']);
    expect(rows([[60, null, false], [60, null, false], [60, null, false]])).toEqual(['3|1:00']);
  });

  it('reads distance in the unit given: miles, or metres and yards for a swim', () => {
    expect(cardioRows(parts([[null, 1609.344, false]]), 'mi')[0].text).toBe('1 mi');
    expect(cardioRows(parts([[600, 400, false]]), 'm')[0].text).toBe('10:00 · 400 m');
    expect(cardioRows(parts([[null, 365.76, false]]), 'yd')[0].text).toBe('400 yd');
  });
});

describe('cardioTotals', () => {
  it('adds up the done parts, counting the hard ones as intervals', () => {
    expect(cardioTotals(parts([[60, 200, false], [90, null, true], [60, 250, false], [60, null, false, false]]), 'km')).toBe('2 intervals · 3:30 · 0.45 km');
    expect(cardioTotals(parts([[1200, null, false]]), 'km')).toBe('20:00');
    expect(cardioTotals(parts([[60, null, false, false]]), 'km')).toBe('');
  });
});

describe('lastTime for cardio', () => {
  it('has the done parts, easy ones too, and no best', async () => {
    const earlier = await newWorkout(new Date(2026, 10, 20, 18, 0));
    const item = await addItem(earlier);
    await renameItem(item, 'Treadmill', { exerciseId: 'treadmill' }); // as the card matches it
    await addSet(item);
    const [hard, easy] = (await db.sets.where('itemId').equals(item).toArray()).sort(byPosition);
    await updateSet(hard.id, { seconds: 60, done: true });
    await updateSet(easy.id, { seconds: 90, isWarmup: true, done: true });
    const now = await newWorkout(new Date(2026, 10, 23, 18, 0));
    const last = await lastTime('treadmill', now);
    expect(last?.sets.map((s) => [s.seconds, s.isWarmup])).toEqual([[60, false], [90, true]]);
    expect(last?.best).toBeNull();

    // A new treadmill starts from them
    const next = await addItem(now);
    await renameItem(next, 'Treadmill', { exerciseId: 'treadmill' });
    expect((await db.sets.where('itemId').equals(next).toArray()).sort(byPosition).map((s) => [s.seconds, s.isWarmup, s.done])).toEqual([
      [60, false, false],
      [90, true, false],
    ]);
  });
});
