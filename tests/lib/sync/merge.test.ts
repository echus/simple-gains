import '../reset';
import { describe, expect, it } from 'vitest';
import { db } from '$lib/db';
import { combine, exportData, importData, parseDataFile, type DataFile } from '$lib/sync/data-file';
import { mergeEntry, stableStringify, type Entry } from '$lib/sync/merge';
import { addItem } from '$lib/workouts/items';
import { updateSet } from '$lib/workouts/sets';
import { newSaved } from '$lib/workouts/saved';
import { deleteWorkout, newWorkout, updateWorkout } from '$lib/workouts/workouts';

const T = (m: number) => new Date(Date.UTC(2026, 10, 29, 10, m)).toISOString();
const entry = (row: Record<string, unknown>, at: Record<string, string>, deletedAt: string | null = null, deleted = deletedAt !== null): Entry => ({
  id: 'x',
  row: { id: 'x', ...row },
  at,
  deleted,
  deletedAt,
});
const same = (a: Entry, b: Entry) => expect(stableStringify(a)).toBe(stableStringify(b));

describe('mergeEntry', () => {
  it('takes the newer value of each field', () => {
    expect(mergeEntry(entry({ a: 1, b: 1 }, { a: T(1), b: T(5) }), entry({ a: 2, b: 2 }, { a: T(3), b: T(2) })).row).toEqual({ id: 'x', a: 2, b: 1 });
  });

  it('takes a field only one copy has, as a set from before cardio meets one with a time', () => {
    const old = entry({ weight: null }, { weight: T(1) });
    const timed = entry({ weight: null, seconds: 60 }, { weight: T(1), seconds: T(2) });
    expect(mergeEntry(old, timed).row).toEqual({ id: 'x', weight: null, seconds: 60 });
    same(mergeEntry(old, timed), mergeEntry(timed, old));
  });

  it('keeps a delete over edits made before or after it elsewhere, as Dumb Tasks', () => {
    const deleted = entry({ a: 1 }, { a: T(1) }, T(2));
    expect(mergeEntry(entry({ a: 5 }, { a: T(3) }), deleted).deleted).toBe(true);
    expect(mergeEntry(deleted, entry({ a: 5 }, { a: T(3) })).row.a).toBe(5); // its values still merge
  });

  it('brings a row back that was added again after the delete', () => {
    const deleted = entry({ a: 1 }, { a: T(1) }, T(2));
    const back = entry({ a: 1 }, { a: T(3) }, T(3), false);
    expect(mergeEntry(deleted, back).deleted).toBe(false);
  });

  it('is the same in any order and grouping, and merging again changes nothing', () => {
    // Every mix of three copies of one row: values, times, deletes and add-backs
    let seed = 7;
    const rand = (n: number) => ((seed = (seed * 48271) % 2147483647) % n);
    const copy = (): Entry => {
      const at: Record<string, string> = {};
      const row: Record<string, unknown> = {};
      for (const f of ['a', 'b']) if (rand(3)) (row[f] = rand(3)), (at[f] = T(rand(5)));
      const deletedAt = rand(2) ? T(rand(5)) : null;
      return entry(row, at, deletedAt, deletedAt !== null && rand(3) > 0);
    };
    for (let i = 0; i < 500; i++) {
      const [a, b, c] = [copy(), copy(), copy()];
      const ab = mergeEntry(a, b);
      same(ab, mergeEntry(b, a));
      same(mergeEntry(ab, c), mergeEntry(a, mergeEntry(b, c)));
      same(mergeEntry(ab, ab), ab);
    }
  });
});

/** This device's file, then the database emptied as if a second device. */
async function leave(): Promise<DataFile> {
  const file = parseDataFile(JSON.stringify(await exportData()));
  await Promise.all(db.tables.map((t) => t.clear()));
  return file;
}

describe('two devices', () => {
  it('takes in another device’s workouts, and its changes and deletes later', async () => {
    const id = await newWorkout(new Date(2026, 10, 28, 10, 0));
    const item = await addItem(id, 'Squat');
    const [set] = await db.sets.where('itemId').equals(item).toArray();
    const first = await leave(); // device A, as first synced

    expect(await importData(first)).toMatchObject({ added: 4 }); // workout, item, set, alias... or custom
    expect(await db.sets.get(set.id)).toBeDefined();
    await updateWorkout(id, { name: 'Legs' }); // device B renames it
    const fromB = await exportData();

    // A, meanwhile, ticked the set, then gets B's rename
    await Promise.all(db.tables.map((t) => t.clear()));
    await importData(first);
    await db.changes.clear(); // A's own records, as A had them
    await importData(first);
    await updateSet(set.id, { weight: 100, done: true });
    await importData(fromB);
    expect((await db.workouts.get(id))!.name).toBe('Legs');
    expect(await db.sets.get(set.id)).toMatchObject({ weight: 100, done: true });

    // B deletes the workout: it goes here with its exercise and set
    await deleteWorkout(id);
    const deleted = await exportData();
    await Promise.all(db.tables.map((t) => t.clear()));
    await importData(fromB);
    await importData(deleted);
    expect(await db.workouts.get(id)).toBeUndefined();
    expect(await db.items.count()).toBe(0);
    expect(await db.sets.count()).toBe(0);
  });

  it('drops a set added to a workout another device deleted', async () => {
    const id = await newWorkout();
    const item = await addItem(id, 'Squat');
    const base = await exportData();
    await deleteWorkout(id);
    const deleted = await exportData();
    await Promise.all(db.tables.map((t) => t.clear()));
    await importData(base);
    await db.sets.add({ id: 'late', itemId: item, position: 'a5', weight: 50, reps: 5, isWarmup: false, done: true });
    await importData(deleted);
    expect(await db.sets.count()).toBe(0);
  });

  it('combines files the same in any order', async () => {
    const a = await newWorkout();
    const fa = await leave();
    const b = await newWorkout();
    await updateWorkout(b, { name: 'B' });
    const fb = await leave();
    expect(stableStringify(combine([fa, fb]).tables)).toBe(stableStringify(combine([fb, fa]).tables));
    await importData(combine([fa, fb]));
    expect((await db.workouts.toArray()).map((w) => w.id).sort()).toEqual([a, b].sort());
  });
});

describe('parseDataFile', () => {
  it('turns down other files, newer versions and damaged rows', async () => {
    expect(() => parseDataFile('{}')).toThrow('not a Simple Gains backup');
    expect(() => parseDataFile('not json')).toThrow('not a Simple Gains backup');
    const file = await exportData();
    expect(() => parseDataFile(JSON.stringify({ ...file, schemaVersion: 99 }))).toThrow('newer version');
    const bad = { ...file, tables: { ...file.tables, workouts: [{ id: 'w', row: { id: 'w' }, at: {}, deletedAt: null }] } };
    expect(() => parseDataFile(JSON.stringify(bad))).toThrow('damaged');
  });

  it('takes a saved workout with no date and a range of reps, and a dated one only with its date', async () => {
    const saved = await newSaved();
    const item = await addItem(saved, 'Squat');
    const [set] = await db.sets.where('itemId').equals(item).toArray();
    await updateSet(set.id, { reps: null, repsMin: 10, repsMax: 12 });
    const file = await exportData();
    expect(parseDataFile(JSON.stringify(file)).tables.sets[0].row).toMatchObject({ repsMin: 10, repsMax: 12 });
    const undated = { ...file, tables: { ...file.tables, workouts: file.tables.workouts.map((e) => ({ ...e, row: { ...e.row, saved: false } })) } };
    expect(() => parseDataFile(JSON.stringify(undated))).toThrow('damaged');
  });

  it('reads a file from before saved workouts', async () => {
    await newWorkout();
    const file = await exportData();
    expect(parseDataFile(JSON.stringify({ ...file, schemaVersion: 1 })).tables.workouts).toHaveLength(1);
  });
});
