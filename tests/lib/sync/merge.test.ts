import '../reset';
import { describe, expect, it } from 'vitest';
import { db } from '$lib/db';
import { combine, exportData, importData, parseDataFile, type DataFile } from '$lib/sync/data-file';
import { mergeEntry, stableStringify, type Entry } from '$lib/sync/merge';
import { addItem } from '$lib/workouts/items';
import { updateSet } from '$lib/workouts/sets';
import { deleteWorkout, newWorkout, updateWorkout } from '$lib/workouts/workouts';

const T = (m: number) => new Date(Date.UTC(2026, 10, 29, 10, m)).toISOString();
const entry = (row: Record<string, unknown> | null, at: Record<string, string>, deletedAt: string | null = null): Entry => ({ id: 'x', row, at, deletedAt });

describe('mergeEntry', () => {
  const cases: [string, Entry, Entry][] = [
    ['two edits', entry({ id: 'x', a: 1, b: 1 }, { a: T(1), b: T(5) }), entry({ id: 'x', a: 2, b: 2 }, { a: T(3), b: T(2) })],
    ['a tie', entry({ id: 'x', a: 1 }, { a: T(1) }), entry({ id: 'x', a: 2 }, { a: T(1) })],
    ['a delete after an edit', entry({ id: 'x', a: 1 }, { a: T(1) }), entry(null, { a: T(0) }, T(2))],
    ['an edit after a delete', entry({ id: 'x', a: 1 }, { a: T(3) }), entry(null, { a: T(0) }, T(2))],
    ['two deletes', entry(null, { a: T(1) }, T(2)), entry(null, { a: T(3) }, T(4))],
    ['a row from before sync', entry({ id: 'x', a: 1 }, {}), entry({ id: 'x', a: 2 }, { a: T(1) })],
  ];
  it.each(cases)('is the same either way round, and merging again changes nothing: %s', (_, a, b) => {
    const ab = mergeEntry(a, b);
    expect(stableStringify(ab)).toBe(stableStringify(mergeEntry(b, a)));
    expect(stableStringify(mergeEntry(ab, ab))).toBe(stableStringify(ab));
    expect(stableStringify(mergeEntry(ab, a))).toBe(stableStringify(ab));
  });

  it('takes the newer value of each field', () => {
    expect(mergeEntry(cases[0][1], cases[0][2]).row).toEqual({ id: 'x', a: 2, b: 1 });
  });

  it('keeps a delete over an older edit, and an edit over an older delete', () => {
    expect(mergeEntry(cases[2][1], cases[2][2]).row).toBeNull();
    expect(mergeEntry(cases[3][1], cases[3][2]).row).toEqual({ id: 'x', a: 1 });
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
});
