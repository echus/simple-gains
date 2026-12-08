import '../reset';
import { describe, expect, it } from 'vitest';
import { db } from '$lib/db';
import { addItem, moveItem } from '$lib/workouts/items';
import { byPosition, positionBefore } from '$lib/workouts/order';
import {
  setDone,
  addSet,
  formatNumber,
  clockTime,
  formatTime,
  moveSet,
  parseDistance,
  parseReps,
  parseRepsGoal,
  formatReps,
  valuesOf,
  parseTime,
  parseWeight,
  setLabels,
  updateSet,
  updateSetAndBelow,
  startTyping,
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

describe('parseRepsGoal', () => {
  it('reads a number or a range to aim for', () => {
    expect(parseRepsGoal('8')).toEqual({ reps: 8, repsMin: null, repsMax: null });
    for (const text of ['10-12', '10–12', '10 - 12', '10 to 12']) expect(parseRepsGoal(text), text).toEqual({ reps: null, repsMin: 10, repsMax: 12 });
    expect(parseRepsGoal('10-10')).toEqual({ reps: 10, repsMin: null, repsMax: null });
    expect(parseRepsGoal('')).toBeNull();
    for (const text of ['12-10', '10-', 'abc', '1.5', '-3']) expect(parseRepsGoal(text), text).toBeUndefined();
  });

  it('shows a range with a dash, or the reps', () => {
    expect(formatReps({ reps: null, repsMin: 10, repsMax: 12 })).toBe('10–12');
    expect(formatReps({ reps: 8, repsMin: null, repsMax: null })).toBe('8');
    expect(formatReps({ reps: null })).toBe('');
  });

  it('copies a range with the set, and leaves it off a set without one', () => {
    const set = { id: 's', itemId: 'i', position: 'a', weight: 60, reps: null, repsMin: 10, repsMax: 12, isWarmup: false, done: false };
    expect(valuesOf(set)).toEqual({ weight: 60, reps: null, repsMin: 10, repsMax: 12, isWarmup: false });
    expect(valuesOf({ ...set, reps: 8, repsMin: null, repsMax: null })).toEqual({ weight: 60, reps: 8, isWarmup: false });
    // Reps typed over a range: the range stays behind on the set, but isn't copied on
    expect(valuesOf({ ...set, reps: 11 })).toEqual({ weight: 60, reps: 11, isWarmup: false });
  });
});

describe('formatNumber', () => {
  it('shows a blank for null', () => {
    expect(formatNumber(null)).toBe('');
    expect(formatNumber(62.5)).toBe('62.5');
  });
});

describe('parseTime', () => {
  it.each([
    ['130', 90], // digits fill from the right, as on a timer
    ['45', 45],
    ['2000', 1200],
    ['10000', 3600],
    ['90', 90], // 0:90 is a minute and a half
    ['1:30', 90],
    [':45', 45],
    ['1:05:00', 3900],
    [' 20:00 ', 1200],
    ['1.20', 80], // a dot as a colon
    ['1.05.00', 3900],
    ['1.5', 90], // any other decimal is minutes
    ['1,5', 90],
    ['.5', 30],
    ['1.75', 105],
    ['1.333', 80],
    ['1h 30m 5s', 5405],
    ['1h30m5s', 5405],
    ['30 mins', 1800],
    ['30 seconds', 30],
    ['28.5 mins', 1710],
    ['28,5 min', 1710],
    ['1h', 3600],
    ['1.5 hours', 5400],
    ['1h 30', 5400], // a number left bare takes the next unit down
    ['2m 15', 135],
    ['1 hr 5 min', 3900],
    ['90s', 90],
    ['1H 30M', 5400],
  ])('%s is %i seconds', (text, seconds) => {
    expect(parseTime(text)).toBe(seconds);
  });

  it('is null for a blank field and undefined for anything else', () => {
    expect(parseTime('')).toBeNull();
    for (const text of ['1:', '1.', 'abc', '1:2:3:4', '1:0130', '1:75', '1:60:00', '30s 1m', '1h 2h', '1 2', 'm', '5x', '30s 5', '30 mi', '1h 30 5s'])
      expect(parseTime(text), text).toBeUndefined();
  });
});

describe('formatTime', () => {
  it.each([
    [90, '1m 30s'],
    [5, '5s'],
    [1200, '20m'],
    [3900, '1h 5m'],
    [5405, '1h 30m 5s'],
    [0, '0s'],
  ])('%i seconds is %s', (seconds, text) => {
    expect(formatTime(seconds)).toBe(text);
  });

  it('shows a blank for no time', () => {
    expect(formatTime(null)).toBe('');
    expect(formatTime(undefined)).toBe('');
  });
});

describe('clockTime', () => {
  it('reads as on a clock, for a spreadsheet', () => {
    expect([90, 5, 1200, 3900].map(clockTime)).toEqual(['1:30', '0:05', '20:00', '1:05:00']);
    expect(clockTime(null)).toBe('');
  });
});

describe('parseDistance', () => {
  it('reads decimals, never below 0', () => {
    expect(parseDistance('2,5')).toBe(2.5);
    expect(parseDistance('')).toBeNull();
    expect(parseDistance('-1')).toBeUndefined();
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
    expect(second).toMatchObject({ weight: 60, reps: 8, isWarmup: true, done: false });
  });

  it('adds each set after the last', async () => {
    const itemId = await anItem();
    const ids = [await addSet(itemId), await addSet(itemId), await addSet(itemId)];
    const sets = await setsOf(itemId);
    expect(sets.slice(1).map((s) => s.id)).toEqual(ids);
  });

  it('copies time and distance, and a lift set gets neither', async () => {
    const itemId = await anItem();
    const [first] = await setsOf(itemId);
    await addSet(itemId);
    expect(Object.keys((await setsOf(itemId))[1])).not.toContain('seconds');
    await updateSet(first.id, { seconds: 60, distance: 250 });
    await db.sets.delete((await setsOf(itemId))[1].id);
    await addSet(itemId);
    expect((await setsOf(itemId))[1]).toMatchObject({ seconds: 60, distance: 250, weight: null });
  });

  it('for cardio ending on an easy part, adds the hard and easy parts again', async () => {
    const itemId = await anItem();
    const [first] = await setsOf(itemId);
    await updateSet(first.id, { seconds: 60, done: true });
    const easy = await addSet(itemId, true); // a hard part last: one copy
    await updateSet(easy, { seconds: 90, isWarmup: true });
    await addSet(itemId, true);
    expect((await setsOf(itemId)).map((s) => [s.seconds, s.isWarmup, s.done])).toEqual([
      [60, false, true],
      [90, true, false],
      [60, false, false],
      [90, true, false],
    ]);
    await addSet(itemId); // a lift's add: the last one only
    expect((await setsOf(itemId)).length).toBe(5);
  });

  it('is blank for an exercise with no sets', async () => {
    const itemId = await anItem();
    await db.sets.where('itemId').equals(itemId).delete();
    await addSet(itemId);
    expect((await setsOf(itemId))[0]).toMatchObject({ weight: null, reps: null });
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

  it('fills the sets below with a range to aim for, and a number in its place', async () => {
    const sets = await fourSets();
    await updateSetAndBelow(sets[0].id, { reps: null, repsMin: 10, repsMax: 12 });
    const ranges = async () => Promise.all(sets.map(async (s) => formatReps((await db.sets.get(s.id))!)));
    expect(await ranges()).toEqual(['10–12', '10–12', '10–12', '10–12']);
    await updateSetAndBelow(sets[0].id, { reps: 8, repsMin: null, repsMax: null });
    expect(await ranges()).toEqual(['8', '8', '8', '8']);
  });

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

  it('keeps the followers found as typing began, so a half-typed value picks up no other set', async () => {
    const sets = await fourSets();
    await updateSet(sets[0].id, { weight: 100 });
    await updateSet(sets[1].id, { weight: 10 });
    startTyping(sets[0].id, 'weight');
    // 100 rubbed out to 1 on the way through 10, then 120 typed
    for (const weight of [10, 1, 12, 120]) await updateSetAndBelow(sets[0].id, { weight });
    expect((await values(sets)).map(([w]) => w)).toEqual([120, 10, 120, 120]);
  });

  it('for cardio, a hard part leads the hard ones below and an easy part the easy ones', async () => {
    const sets = await fourSets();
    await updateSet(sets[1].id, { isWarmup: true });
    await updateSet(sets[3].id, { isWarmup: true });
    await updateSetAndBelow(sets[0].id, { seconds: 60 });
    await updateSetAndBelow(sets[1].id, { seconds: 120 });
    expect(await Promise.all(sets.map(async (s) => (await db.sets.get(s.id))!.seconds))).toEqual([60, 120, 60, 120]);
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

describe('setDone', () => {
  it('takes the top of the range when ticked with no reps, and leaves typed reps as they are', async () => {
    const id = await newWorkout();
    const item = await addItem(id, 'Squat');
    const [set] = await db.sets.where('itemId').equals(item).toArray();
    await db.sets.update(set.id, { weight: 100, reps: null, repsMin: 8, repsMax: 10 });
    await setDone(set.id, true, '2026-12-08T10:00:00.000Z');
    expect(await db.sets.get(set.id)).toMatchObject({ reps: 10, done: true, doneAt: '2026-12-08T10:00:00.000Z' });
    await setDone(set.id, false, '2026-12-08T10:01:00.000Z');
    await db.sets.update(set.id, { reps: 9 });
    await setDone(set.id, true, '2026-12-08T10:02:00.000Z');
    expect(await db.sets.get(set.id)).toMatchObject({ reps: 9, done: true });
  });
});
