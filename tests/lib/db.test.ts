import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { db, inTime, isDatabaseNewer, openDatabase } from '$lib/db';

describe('isDatabaseNewer', () => {
  it('is false for the version this app declares', async () => {
    expect(await isDatabaseNewer()).toBe(false);
  });

  it('is true once a newer version of the app has upgraded the database', async () => {
    db.close();
    const newer = new Dexie('simple-gains');
    newer.version(db.verno).stores({
      exercises: 'id',
      aliases: 'name, exerciseId',
      workouts: 'id, date',
      items: 'id, workoutId, exerciseId',
      sets: 'id, itemId',
      settings: 'key',
    });
    newer.version(db.verno + 1).stores({ workouts: 'id, date, lastActivityAt' });
    await newer.open();
    newer.close();

    expect(await isDatabaseNewer()).toBe(true);
  });
});

describe('version 2', () => {
  it('converts sets kept in lb to kg and drops the unit', async () => {
    db.close();
    await Dexie.delete('simple-gains');
    const old = new Dexie('simple-gains');
    old.version(1).stores({
      exercises: 'id',
      aliases: 'name, exerciseId',
      workouts: 'id, date',
      items: 'id, workoutId, exerciseId',
      sets: 'id, itemId',
      settings: 'key',
    });
    await old.open();
    await old.table('sets').bulkAdd([
      { id: 'a', itemId: 'i', position: 'a0', weight: 135, unit: 'lb', reps: 5, isWarmup: false, done: true },
      { id: 'b', itemId: 'i', position: 'a1', weight: 60, unit: 'kg', reps: 8, isWarmup: false, done: true },
      { id: 'c', itemId: 'i', position: 'a2', weight: null, unit: 'lb', reps: null, isWarmup: false, done: false },
    ]);
    old.close();

    await db.open();
    const sets = await db.sets.toArray();
    expect(sets.map((s) => [s.id, s.weight])).toEqual([
      ['a', 135 * 0.45359237],
      ['b', 60],
      ['c', null],
    ]);
    expect(sets.some((s) => 'unit' in s)).toBe(false);
  });
});

describe('version 3', () => {
  it('moves custom exercises named as a built-in one onto it, and leaves the rest custom', async () => {
    db.close();
    await Dexie.delete('simple-gains');
    const old = new Dexie('simple-gains');
    old.version(2).stores({
      exercises: 'id',
      aliases: 'name, exerciseId',
      workouts: 'id, date',
      items: 'id, workoutId, exerciseId',
      sets: 'id, itemId',
      settings: 'key',
    });
    await old.open();
    // Names typed before the built-in list, as on a real phone
    const names = ['bench press', 'Squat', 'Leg curl', 'bicep curl', 'hip abductor', 'Chin-up', 'Cable row', 'Romanian deadlift', 'assisted pullups', 'Sqat'];
    const custom = (n: string) => `custom_${n.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`;
    await old.table('exercises').bulkAdd(
      names.map((n) => ({ id: custom(n), displayName: n, movement: null, equipment: null, grip: null, angle: null, primaryMuscles: [], assisted: false, isCustom: true })),
    );
    await old.table('items').bulkAdd(names.map((n, i) => ({ id: `i${i}`, workoutId: 'w', exerciseId: custom(n), nameAsTyped: n, position: `a${i}`, notes: '' })));
    await old.table('aliases').add({ name: 'bench', exerciseId: custom('bench press') });
    old.close();

    await db.open();
    const items = (await db.items.toArray()).sort((a, b) => (a.position < b.position ? -1 : 1));
    expect(items.map((i) => [i.nameAsTyped, i.exerciseId])).toEqual([
      ['bench press', 'barbell_bench_press'],
      ['Squat', 'barbell_back_squat'],
      ['Leg curl', 'leg_curl'],
      ['bicep curl', 'dumbbell_curl'],
      ['hip abductor', 'hip_abduction'],
      ['Chin-up', 'chin_up'],
      ['Cable row', 'seated_cable_row'],
      ['Romanian deadlift', 'romanian_deadlift'],
      ['assisted pullups', 'custom_assisted_pullups'],
      ['Sqat', 'custom_sqat'],
    ]);
    expect((await db.exercises.toArray()).map((e) => e.id).sort()).toEqual(['custom_assisted_pullups', 'custom_sqat']);
    expect(await db.aliases.get('bench')).toMatchObject({ exerciseId: 'barbell_bench_press' });
  });
});

describe('inTime', () => {
  afterEach(() => vi.useRealTimers());

  it('passes on the result or the error of a database that answers', async () => {
    expect(await inTime(Promise.resolve(1))).toBe(1);
    await expect(inTime(Promise.reject(new Error('Blocked')))).rejects.toThrow('Blocked');
  });

  it('fails when the database never answers', async () => {
    vi.useFakeTimers();
    const result = inTime(new Promise(() => {}), 10_000);
    const failed = expect(result).rejects.toThrow('No answer from the database in 10 seconds.');
    await vi.advanceTimersByTimeAsync(10_000);
    await failed;
  });
});

describe('openDatabase', () => {
  afterEach(() => vi.restoreAllMocks());

  it('opens on a later try when the browser fails the first', async () => {
    db.close();
    const open = vi.spyOn(db, 'open').mockRejectedValueOnce(new Error('Internal error'));
    await openDatabase([1_000, 1_000], [0]);
    expect(open).toHaveBeenCalledTimes(2);
    expect(db.isOpen()).toBe(true);
  });

  it('opens on a later try when the browser gives no answer to the first', async () => {
    db.close();
    const open = vi.spyOn(db, 'open').mockReturnValueOnce(new Promise(() => {}) as never);
    await openDatabase([20, 1_000], [0]);
    expect(open).toHaveBeenCalledTimes(2);
    expect(db.isOpen()).toBe(true);
  });

  it('fails with the last error once every try has failed', async () => {
    db.close();
    const open = vi.spyOn(db, 'open').mockRejectedValue(new Error('Internal error'));
    await expect(openDatabase([1_000, 1_000, 1_000], [0, 0])).rejects.toThrow('Internal error');
    expect(open).toHaveBeenCalledTimes(3);
  });

  it('stops trying once its time is up, when the browser gives no answer', async () => {
    db.close();
    const open = vi.spyOn(db, 'open').mockReturnValue(new Promise(() => {}) as never);
    await expect(openDatabase([30, 60, 60], [5, 15], 100)).rejects.toThrow('No answer from the database');
    expect(open).toHaveBeenCalledTimes(2);
  });
});
