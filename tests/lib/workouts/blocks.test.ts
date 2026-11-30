import '../reset';
import { describe, expect, it } from 'vitest';
import { db } from '$lib/db';
import { blockEnd, blockWeek, deleteBlock, planRepeat, saveBlock } from '$lib/workouts/blocks';
import { addDays, mondayOf } from '$lib/workouts/dates';
import { addItem } from '$lib/workouts/items';
import { byPosition } from '$lib/workouts/order';
import { addSet, updateSet } from '$lib/workouts/sets';
import { markActivity, newWorkout, updateWorkout } from '$lib/workouts/workouts';

async function upperA() {
  const id = await newWorkout(new Date(2026, 10, 23, 18, 0));
  await updateWorkout(id, { name: 'Upper A', notes: 'felt tired' });
  const item = await addItem(id, 'Bench press');
  const [set] = await db.sets.where('itemId').equals(item).toArray();
  await updateSet(set.id, { weight: 60, reps: 8, done: true });
  return id;
}

const NOW = new Date(2026, 10, 29, 20, 0); // a Sunday

describe('dates', () => {
  it('steps days, finds Mondays, and the week of a block', () => {
    expect(addDays('2026-11-30', 7)).toBe('2026-12-07');
    expect(mondayOf('2026-12-03')).toBe('2026-11-30');
    expect(mondayOf('2026-11-30')).toBe('2026-11-30');
    const block = { start: '2026-11-30', weeks: 8 };
    expect(blockEnd(block)).toBe('2027-01-24');
    expect(blockWeek(block, '2026-12-16')).toBe(3);
    expect(blockWeek(block, '2027-01-25')).toBeNull();
  });
});

describe('planRepeat', () => {
  it('plans a copy of a workout on a day, on its own: sets not done, no workout note', async () => {
    const from = await upperA();
    const id = await planRepeat(from, '2026-12-03', NOW);
    const w = (await db.workouts.get(id))!;
    expect([w.date, w.name, w.notes, w.planned, w.time, w.blockId]).toEqual(['2026-12-03', 'Upper A', '', true, null, undefined]);
    const [item] = await db.items.where('workoutId').equals(id).toArray();
    expect(item.nameAsTyped).toBe('Bench press');
    const sets = await db.sets.where('itemId').equals(item.id).toArray();
    expect(sets.map((s) => [s.weight, s.reps, s.done])).toEqual([[60, 8, false]]);
    // The workout it copies stays as it was
    expect((await db.sets.toArray()).filter((s) => s.done)).toHaveLength(1);
  });
});

describe('saveBlock', () => {
  it('plans a copy of the workout on each of its days, sets not done, no workout note', async () => {
    const from = await upperA();
    const id = await saveBlock({ name: 'Hypertrophy', start: '2026-12-02', weeks: 2, days: [{ weekday: 1, from }, { weekday: 4, from }] }, NOW);
    const planned = (await db.workouts.toArray()).filter((w) => w.blockId === id).map((w) => w.date).sort();
    expect(planned).toEqual(['2026-11-30', '2026-12-03', '2026-12-07', '2026-12-10']);
    const w = (await db.workouts.toArray()).find((x) => x.date === '2026-12-03')!;
    expect(w).toMatchObject({ name: 'Upper A', notes: '', planned: true, time: null });
    const [item] = await db.items.where('workoutId').equals(w.id).toArray();
    const [source] = await db.items.where('workoutId').equals(from).toArray();
    expect(item).toMatchObject({ nameAsTyped: 'Bench press', exerciseId: source.exerciseId });
    expect(await db.sets.where('itemId').equals(item.id).toArray()).toMatchObject([{ weight: 60, reps: 8, done: false }]);
  });

  it('plans intervals with their times, distances and easy parts', async () => {
    const from = await newWorkout(new Date(2026, 10, 23, 18, 0));
    const item = await addItem(from);
    await db.items.update(item, { nameAsTyped: 'Treadmill', exerciseId: 'treadmill' });
    await addSet(item);
    const [hard, easy] = (await db.sets.where('itemId').equals(item).toArray()).sort(byPosition);
    await updateSet(hard.id, { seconds: 60, distance: 250, done: true });
    await updateSet(easy.id, { seconds: 90, isWarmup: true, done: true });
    const id = await saveBlock({ name: 'Intervals', start: '2026-11-30', weeks: 1, days: [{ weekday: 2, from }] }, NOW);
    const w = (await db.workouts.toArray()).find((x) => x.blockId === id)!;
    const [copy] = await db.items.where('workoutId').equals(w.id).toArray();
    const sets = (await db.sets.where('itemId').equals(copy.id).toArray()).sort(byPosition);
    expect(sets.map((s) => [s.seconds, s.distance ?? null, s.isWarmup, s.done])).toEqual([
      [60, 250, false, false],
      [90, null, true, false],
    ]);
  });

  it('plans nothing before today', async () => {
    const from = await upperA();
    const id = await saveBlock({ name: 'B', start: '2026-11-23', weeks: 2, days: [{ weekday: 1, from }] }, NOW);
    expect((await db.workouts.toArray()).filter((w) => w.blockId === id).map((w) => w.date)).toEqual(['2026-11-30']);
  });

  it('plans again when changed, keeping workouts already started', async () => {
    const from = await upperA();
    const id = await saveBlock({ name: 'B', start: '2026-11-30', weeks: 2, days: [{ weekday: 1, from }] }, NOW);
    const first = (await db.workouts.toArray()).find((w) => w.date === '2026-11-30')!;
    await markActivity(first.id, new Date(2026, 10, 30, 18, 0)); // started on its day
    await saveBlock({ id, name: 'B', start: '2026-11-30', weeks: 2, days: [{ weekday: 3, from }] }, new Date(2026, 10, 30, 19, 0));
    const dates = (await db.workouts.toArray()).filter((w) => w.blockId === id).map((w) => w.date).sort();
    expect(dates).toEqual(['2026-11-30', '2026-12-02', '2026-12-09']);
  });

  it('deletes only the planned workouts with the block', async () => {
    const from = await upperA();
    const id = await saveBlock({ name: 'B', start: '2026-11-30', weeks: 2, days: [{ weekday: 1, from }] }, NOW);
    const first = (await db.workouts.toArray()).find((w) => w.date === '2026-11-30')!;
    await markActivity(first.id, new Date(2026, 10, 30, 18, 0));
    await deleteBlock(id);
    expect((await db.workouts.toArray()).filter((w) => w.blockId === id).map((w) => w.date)).toEqual(['2026-11-30']);
    expect(await db.blocks.count()).toBe(0);
  });
});

describe('history', () => {
  it('leaves out the planned copies', async () => {
    const { exerciseHistory } = await import('$lib/workouts/history');
    const from = await upperA();
    await saveBlock({ name: 'B', start: '2026-11-30', weeks: 2, days: [{ weekday: 1, from }] }, NOW);
    const [item] = await db.items.where('workoutId').equals(from).toArray();
    expect((await exerciseHistory(item.exerciseId)).sessions.map((s) => s.workout.id)).toEqual([from]);
  });
});

describe('saving again', () => {
  it('leaves planned workouts the block still wants as they are', async () => {
    const from = await upperA();
    const id = await saveBlock({ name: 'B', start: '2026-11-30', weeks: 2, days: [{ weekday: 1, from }] }, NOW);
    const before = await db.changes.toArray();
    await saveBlock({ id, name: 'Renamed', start: '2026-11-30', weeks: 2, days: [{ weekday: 1, from }] }, new Date(2026, 10, 29, 21, 0));
    const after = await db.changes.toArray();
    // Only the block itself changed
    expect(after.filter((c) => !before.some((b) => JSON.stringify(b) === JSON.stringify(c))).map((c) => c.table)).toEqual(['blocks']);
  });
});
