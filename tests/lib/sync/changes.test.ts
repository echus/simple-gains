import '../reset';
import Dexie from 'dexie';
import { describe, expect, it, vi } from 'vitest';
import { db } from '$lib/db';
import { markFromSync, stampAfter } from '$lib/sync/changes';
import { addItem } from '$lib/workouts/items';
import { addSet, deleteSet, updateSet } from '$lib/workouts/sets';
import { newWorkout } from '$lib/workouts/workouts';

const change = (table: string, id: string) => db.changes.get(`${table}/${id}`);

describe('change tracking', () => {
  it('stamps every field of a new row, then only the fields that change', async () => {
    vi.useFakeTimers({ now: new Date('2026-11-29T10:00:00Z'), toFake: ['Date'] });
    const workout = await newWorkout(new Date(2026, 10, 29, 10, 0));
    const item = await addItem(workout, 'Squat');
    const [set] = await db.sets.where('itemId').equals(item).toArray();
    const first = (await change('sets', set.id))!;
    expect(first.at.weight).toBe('2026-11-29T10:00:00.000Z');
    expect(first.deletedAt).toBeNull();

    vi.setSystemTime(new Date('2026-11-29T10:05:00Z'));
    await updateSet(set.id, { weight: 100 });
    const second = (await change('sets', set.id))!;
    expect(second.at.weight).toBe('2026-11-29T10:05:00.000Z');
    expect(second.at.reps).toBe('2026-11-29T10:00:00.000Z');
    vi.useRealTimers();
  });

  it('records a delete, inside a transaction that names only the row tables', async () => {
    const workout = await newWorkout();
    const item = await addItem(workout, 'Squat');
    const set = await addSet(item);
    await db.transaction('rw', [db.sets], async () => await db.sets.delete(set));
    expect((await change('sets', set))!.deletedAt).not.toBeNull();
    // Collection deletes too
    await db.sets.where('itemId').equals(item).delete();
    const all = await db.changes.where('key').startsWith('sets/').toArray();
    expect(all.every((c) => c.deletedAt)).toBe(true);
    await deleteSet; // unused import guard
  });

  it('brings a row back when it is added again after a delete', async () => {
    const workout = await newWorkout();
    const row = (await db.workouts.get(workout))!;
    await db.workouts.delete(workout);
    await db.workouts.add(row);
    const c = (await change('workouts', workout))!;
    expect(Object.values(c.at).every((t) => t > c.deletedAt!)).toBe(true);
  });

  it('leaves the records alone in a sync transaction', async () => {
    await db.transaction('rw', [db.aliases, db.changes], async () => {
      markFromSync(Dexie.currentTransaction as never);
      await db.aliases.put({ name: 'squat', exerciseId: 'barbell_back_squat' });
    });
    expect(await change('aliases', 'squat')).toBeUndefined();
  });

  it('stamps after the time it replaces, when the clock is behind', () => {
    expect(stampAfter('2030-01-01T00:00:00.000Z', new Date('2026-01-01'))).toBe('2030-01-01T00:00:00.001Z');
  });
});
