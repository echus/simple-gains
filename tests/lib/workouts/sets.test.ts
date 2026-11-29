import '../reset';
import { describe, expect, it } from 'vitest';
import { db } from '$lib/db';
import { addItem, moveItem } from '$lib/workouts/items';
import { byPosition, positionBefore } from '$lib/workouts/order';
import {
  addSet,
  convertWeight,
  formatNumber,
  moveSet,
  parseReps,
  parseWeight,
  setLabels,
  updateSet,
  updateSetAndBelow,
} from '$lib/workouts/sets';
import { newWorkout } from '$lib/workouts/workouts';

describe('setLabels', () => {
  it('numbers working sets without the warm-ups', () => {
    const sets = [true, true, false, false, true, false].map((isWarmup) => ({ isWarmup }));
    expect(setLabels(sets)).toEqual(['W', 'W', '1', '2', 'W', '3']);
  });
});

describe('parseWeight', () => {
  it.each([
    ['60', 60],
    ['62.5', 62.5],
    ['62,5', 62.5],
    ['-20', -20],
    ['−20', -20],
    ['62.', 62],
    ['.5', 0.5],
    [' 40 ', 40],
  ])('reads %j as %j', (text, weight) => {
    expect(parseWeight(text)).toBe(weight);
  });

  it('is null for a blank field', () => {
    expect(parseWeight('')).toBeNull();
    expect(parseWeight('  ')).toBeNull();
  });

  it('is undefined for text that is not a number yet', () => {
    for (const text of ['-', '.', 'abc', '6o', '1.2.3']) expect(parseWeight(text)).toBeUndefined();
  });
});

describe('parseReps', () => {
  it('reads whole numbers only', () => {
    expect(parseReps('8')).toBe(8);
    expect(parseReps('')).toBeNull();
    expect(parseReps('8.5')).toBeUndefined();
    expect(parseReps('-1')).toBeUndefined();
  });
});

describe('formatNumber', () => {
  it('shows a blank for null', () => {
    expect(formatNumber(null)).toBe('');
    expect(formatNumber(62.5)).toBe('62.5');
  });
});

describe('addSet', () => {
  async function anItem() {
    return addItem(await newWorkout(), 'Bench press');
  }

  const setsOf = async (itemId: string) => (await db.sets.where('itemId').equals(itemId).toArray()).sort(byPosition);

  it('copies the last set, not done', async () => {
    const itemId = await anItem();
    const [first] = await setsOf(itemId);
    await updateSet(first.id, { weight: 60, reps: 8, isWarmup: true, done: true });
    await addSet(itemId);
    const [, second] = await setsOf(itemId);
    expect(second).toMatchObject({ weight: 60, reps: 8, unit: 'kg', isWarmup: true, done: false });
  });

  it('is in the unit set in the menu, converted from a last set in the other', async () => {
    const itemId = await anItem();
    const [first] = await setsOf(itemId);
    await updateSet(first.id, { weight: 135, reps: 5, unit: 'lb' });
    await addSet(itemId);
    const [, second] = await setsOf(itemId);
    expect(second).toMatchObject({ weight: 61.25, reps: 5, unit: 'kg' });
  });

  it('adds each set after the last', async () => {
    const itemId = await anItem();
    const ids = [await addSet(itemId), await addSet(itemId), await addSet(itemId)];
    const sets = await setsOf(itemId);
    expect(sets.slice(1).map((s) => s.id)).toEqual(ids);
  });

  it('is blank in the default unit for an exercise with no sets', async () => {
    const itemId = await anItem();
    await db.sets.where('itemId').equals(itemId).delete();
    await db.settings.put({ key: 'unit', value: 'lb' });
    await addSet(itemId);
    expect((await setsOf(itemId))[0]).toMatchObject({ weight: null, reps: null, unit: 'lb' });
  });
});

describe('updateSetAndBelow', () => {
  async function fourSets() {
    const itemId = await addItem(await newWorkout(), 'Squat');
    for (let i = 0; i < 3; i++) await addSet(itemId);
    return (await db.sets.where('itemId').equals(itemId).toArray()).sort(byPosition);
  }
  const values = async (sets: { id: string }[]) =>
    Promise.all(sets.map(async (s) => { const r = (await db.sets.get(s.id))!; return [r.weight, r.reps]; }));

  it('fills the blank sets below', async () => {
    const sets = await fourSets();
    await updateSetAndBelow(sets[0].id, { weight: 100 });
    await updateSetAndBelow(sets[0].id, { reps: 5 });
    expect(await values(sets)).toEqual([[100, 5], [100, 5], [100, 5], [100, 5]]);
  });

  it('moves the sets below that still follow, and leaves one given its own value', async () => {
    const sets = await fourSets();
    await updateSetAndBelow(sets[0].id, { weight: 100, reps: 5 });
    await updateSet(sets[2].id, { weight: 90 });
    await updateSetAndBelow(sets[1].id, { weight: 105 });
    expect(await values(sets)).toEqual([[100, 5], [105, 5], [90, 5], [105, 5]]);
  });

  it('follows each key press, as typing does', async () => {
    const sets = await fourSets();
    for (const weight of [1, 10, 102.5]) await updateSetAndBelow(sets[0].id, { weight });
    expect((await values(sets)).map(([w]) => w)).toEqual([102.5, 102.5, 102.5, 102.5]);
  });

  it('leaves sets above, done sets and warm-ups alone, and a warm-up leads nothing', async () => {
    const sets = await fourSets();
    await updateSet(sets[0].id, { isWarmup: true });
    await updateSet(sets[2].id, { done: true, weight: 80, reps: 8 });
    await updateSet(sets[3].id, { isWarmup: true });
    await updateSetAndBelow(sets[1].id, { weight: 100, reps: 5 });
    expect(await values(sets)).toEqual([[null, null], [100, 5], [80, 8], [null, null]]);
    await updateSetAndBelow(sets[0].id, { weight: 40 });
    expect((await values(sets)).map(([w]) => w)).toEqual([40, 100, 80, null]);
  });
});

describe('moving', () => {
  const order = async (itemId: string) =>
    (await db.sets.where('itemId').equals(itemId).toArray()).sort(byPosition).map((s) => s.id);

  it('puts a set before another, or at the end, and leaves the rest in order', async () => {
    const item = await addItem(await newWorkout(), 'Squat');
    const [a] = await order(item);
    const b = await addSet(item);
    const c = await addSet(item);
    await moveSet(c, a);
    expect(await order(item)).toEqual([c, a, b]);
    await moveSet(c, null);
    expect(await order(item)).toEqual([a, b, c]);
    await moveSet(a, c);
    expect(await order(item)).toEqual([b, a, c]);
  });

  it('moves an exercise within its workout', async () => {
    const workout = await newWorkout();
    const squat = await addItem(workout, 'Squat');
    const bench = await addItem(workout, 'Bench press');
    const row = await addItem(workout, 'Row');
    await moveItem(row, squat);
    const items = (await db.items.where('workoutId').equals(workout).toArray()).sort(byPosition);
    expect(items.map((i) => i.id)).toEqual([row, squat, bench]);
  });

  it('places a row after two that share a spot', () => {
    const rows = [
      { id: 'a', position: 'a0' },
      { id: 'b', position: 'a0' },
      { id: 'c', position: 'a1' },
    ];
    expect(positionBefore(rows, 'c', 'b') > 'a0').toBe(true);
  });
});

describe('convertWeight', () => {
  it('rounds to what can be loaded: 0.25 kg or 0.5 lb', () => {
    expect(convertWeight(135, 'lb', 'kg')).toBe(61.25);
    expect(convertWeight(60, 'kg', 'lb')).toBe(132.5);
    expect(convertWeight(-20, 'kg', 'lb')).toBe(-44);
    expect(convertWeight(60, 'kg', 'kg')).toBe(60);
    expect(convertWeight(null, 'kg', 'lb')).toBeNull();
  });
});
