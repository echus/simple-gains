import '../reset';
import { describe, expect, it } from 'vitest';
import { db } from '$lib/db';
import { adoptSources, archiveBlock, archiveSaved, blockEnd, blockWeek, deleteBlock, deleteSaved, dropSavedIfEmpty, planFromSaved, putBlocksBack, refreshCopies, saveAsSaved, saveBlock, updateSavedFrom } from '$lib/workouts/blocks';
import { listSaved, newSaved, upNext } from '$lib/workouts/saved';
import { addDays, mondayOf } from '$lib/workouts/dates';
import { addItem } from '$lib/workouts/items';
import { byPosition } from '$lib/workouts/order';
import { addSet, repsAim, setDone, updateSet, updateSetAndBelow } from '$lib/workouts/sets';
import { markActivity, newWorkout, updateWorkout } from '$lib/workouts/workouts';

async function upperA() {
  const id = await newSaved();
  await updateWorkout(id, { name: 'Upper A', notes: 'a note on the plan' });
  const item = await addItem(id, 'Bench press');
  const [set] = await db.sets.where('itemId').equals(item).toArray();
  await updateSet(set.id, { weight: 60, reps: 8 });
  return id;
}

const copiesOf = async (blockId: string) => (await db.workouts.toArray()).filter((w) => w.blockId === blockId).sort((a, b) => (a.date < b.date ? -1 : 1));
const setsOf = async (workoutId: string) => {
  const items = await db.items.where('workoutId').equals(workoutId).toArray();
  return (await db.sets.where('itemId').anyOf(items.map((i) => i.id)).toArray()).sort((a, b) => (a.id < b.id ? -1 : 1));
};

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

describe('saveBlock', () => {
  it('plans a copy of the workout on each of its days, sets not done, no workout note', async () => {
    const from = await upperA();
    const { id } = await saveBlock({ name: 'Hypertrophy', start: '2026-12-02', weeks: 2, days: [{ weekday: 1, from }, { weekday: 4, from }] }, NOW);
    const planned = (await db.workouts.toArray()).filter((w) => w.blockId === id).map((w) => w.date).sort();
    expect(planned).toEqual(['2026-11-30', '2026-12-03', '2026-12-07', '2026-12-10']);
    const w = (await db.workouts.toArray()).find((x) => x.date === '2026-12-03')!;
    expect(w).toMatchObject({ name: 'Upper A', notes: '', planned: true, time: null });
    const [item] = await db.items.where('workoutId').equals(w.id).toArray();
    const [source] = await db.items.where('workoutId').equals(from).toArray();
    expect(item).toMatchObject({ nameAsTyped: 'Bench press', exerciseId: source.exerciseId });
    expect(await db.sets.where('itemId').equals(item.id).toArray()).toMatchObject([{ weight: 60, reps: 8, done: false }]);
  });

  it('plans a range of reps as it is, to show until the reps done are typed', async () => {
    const from = await upperA();
    const [item] = await db.items.where('workoutId').equals(from).toArray();
    const [set] = await db.sets.where('itemId').equals(item.id).toArray();
    await updateSet(set.id, { reps: null, repsMin: 10, repsMax: 12 });
    const { id } = await saveBlock({ name: 'B', start: '2026-11-30', weeks: 1, days: [{ weekday: 1, from }] }, NOW);
    const [copy] = await copiesOf(id);
    expect(await setsOf(copy.id)).toMatchObject([{ weight: 60, reps: null, repsMin: 10, repsMax: 12, done: false }]);
  });

  it('plans intervals with their times, distances and easy parts', async () => {
    const from = await newSaved();
    const item = await addItem(from);
    await db.items.update(item, { nameAsTyped: 'Treadmill', exerciseId: 'treadmill' });
    await addSet(item);
    const [hard, easy] = (await db.sets.where('itemId').equals(item).toArray()).sort(byPosition);
    await updateSet(hard.id, { seconds: 60, distance: 250 });
    await updateSet(easy.id, { seconds: 90, isWarmup: true });
    const { id } = await saveBlock({ name: 'Intervals', start: '2026-11-30', weeks: 1, days: [{ weekday: 2, from }] }, NOW);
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
    const { id } = await saveBlock({ name: 'B', start: '2026-11-23', weeks: 2, days: [{ weekday: 1, from }] }, NOW);
    expect((await db.workouts.toArray()).filter((w) => w.blockId === id).map((w) => w.date)).toEqual(['2026-11-30']);
  });

  it('plans again when changed, keeping workouts already started', async () => {
    const from = await upperA();
    const { id } = await saveBlock({ name: 'B', start: '2026-11-30', weeks: 2, days: [{ weekday: 1, from }] }, NOW);
    const first = (await db.workouts.toArray()).find((w) => w.date === '2026-11-30')!;
    await markActivity(first.id, new Date(2026, 10, 30, 18, 0)); // started on its day
    await saveBlock({ id, name: 'B', start: '2026-11-30', weeks: 2, days: [{ weekday: 3, from }] }, new Date(2026, 10, 30, 19, 0));
    const dates = (await db.workouts.toArray()).filter((w) => w.blockId === id).map((w) => w.date).sort();
    expect(dates).toEqual(['2026-11-30', '2026-12-02', '2026-12-09']);
  });

  it('deletes only the planned workouts with the block', async () => {
    const from = await upperA();
    const { id } = await saveBlock({ name: 'B', start: '2026-11-30', weeks: 2, days: [{ weekday: 1, from }] }, NOW);
    const first = (await db.workouts.toArray()).find((w) => w.date === '2026-11-30')!;
    await markActivity(first.id, new Date(2026, 10, 30, 18, 0));
    await deleteBlock(id);
    expect((await db.workouts.toArray()).filter((w) => w.blockId === id).map((w) => w.date)).toEqual(['2026-11-30']);
    expect(await db.blocks.count()).toBe(0);
  });
});

describe('one block at a time', () => {
  it('ends the running block the week before another starts, its sessions after that gone', async () => {
    const from = await upperA();
    const { id: first } = await saveBlock({ name: 'Hypertrophy', start: '2026-11-30', weeks: 6, days: [{ weekday: 1, from }] }, NOW);
    const { moved } = await saveBlock({ name: 'Strength', start: '2026-12-14', weeks: 4, days: [{ weekday: 1, from }] }, NOW);
    expect(moved).toEqual([{ name: 'Hypertrophy', end: '2026-12-13' }]);
    expect(await db.blocks.get(first)).toMatchObject({ start: '2026-11-30', weeks: 2 });
    expect((await copiesOf(first)).map((w) => w.date)).toEqual(['2026-11-30', '2026-12-07']);
  });

  it('makes a block that starts later inactive, and leaves one over already as it is', async () => {
    const from = await upperA();
    const { id: past } = await saveBlock({ name: 'Past', start: '2026-10-05', weeks: 4, days: [{ weekday: 1, from }] }, NOW);
    const { id: later } = await saveBlock({ name: 'Later', start: '2026-12-14', weeks: 4, days: [{ weekday: 1, from }] }, NOW);
    const { moved } = await saveBlock({ name: 'Now', start: '2026-11-30', weeks: 6, days: [{ weekday: 1, from }] }, NOW);
    expect(moved).toEqual([{ name: 'Later' }]);
    expect(await db.blocks.get(later)).toMatchObject({ start: '' });
    expect(await copiesOf(later)).toEqual([]);
    expect(await db.blocks.get(past)).toMatchObject({ start: '2026-10-05', weeks: 4 });
  });

  it('leaves a block that ends before another starts, and puts every block back on an undo', async () => {
    const from = await upperA();
    const { id: first } = await saveBlock({ name: 'First', start: '2026-11-30', weeks: 2, days: [{ weekday: 1, from }] }, NOW);
    const before = (await db.blocks.toArray()).map((b) => ({ ...b }));
    const { moved: none } = await saveBlock({ name: 'Next', start: '2026-12-14', weeks: 2, days: [{ weekday: 1, from }] }, NOW);
    expect(none).toEqual([]);
    const { id: over, moved } = await saveBlock({ name: 'Over', start: '2026-11-30', weeks: 1, days: [{ weekday: 3, from }] }, NOW);
    // Both give way: one from the same week, and one to come later though it overlaps nothing
    expect(moved).toEqual([{ name: 'First' }, { name: 'Next' }]);
    expect(await db.blocks.get(first)).toMatchObject({ start: '' });
    await putBlocksBack(before, NOW);
    await db.blocks.delete(over);
    expect(await db.blocks.get(first)).toMatchObject({ start: '2026-11-30', weeks: 2 });
    expect((await copiesOf(first)).map((w) => w.date)).toEqual(['2026-11-30', '2026-12-07']);
  });
});

describe('an inactive block', () => {
  it('keeps its days with no start and plans nothing, and its copies to come go once it is made inactive', async () => {
    const upper = await upperA();
    const { id } = await saveBlock({ name: 'Later', start: '', weeks: 6, days: [{ weekday: 1, from: upper }] }, NOW);
    expect(await db.blocks.get(id)).toMatchObject({ start: '', weeks: 6, days: [{ weekday: 1, from: upper }] });
    expect(await copiesOf(id)).toEqual([]);
    expect(blockWeek({ start: '', weeks: 6 }, '2026-11-30')).toBeNull();

    await saveBlock({ id, name: 'Later', start: '2026-11-30', weeks: 6, days: [{ weekday: 1, from: upper }] }, NOW);
    expect(await copiesOf(id)).toHaveLength(6);
    await saveBlock({ id, name: 'Later', start: '', weeks: 6, days: [{ weekday: 1, from: upper }] }, NOW);
    expect(await copiesOf(id)).toEqual([]);
  });
});

describe('history', () => {
  it('leaves out the template and its planned copies', async () => {
    const { exerciseHistory } = await import('$lib/workouts/history');
    const from = await upperA();
    await saveBlock({ name: 'B', start: '2026-11-30', weeks: 2, days: [{ weekday: 1, from }] }, NOW);
    const [item] = await db.items.where('workoutId').equals(from).toArray();
    expect((await exerciseHistory(item.exerciseId)).sessions).toEqual([]);
  });
});

describe('refreshCopies', () => {
  it('brings the copies not started yet in line with the template, from today on', async () => {
    const from = await upperA();
    const { id } = await saveBlock({ name: 'B', start: '2026-11-30', weeks: 3, days: [{ weekday: 1, from }] }, NOW);
    const [started, later, last] = await copiesOf(id);
    await markActivity(started.id, new Date(2026, 10, 30, 18, 0)); // Nov 30, started on its day

    // The plan changes: a range of reps, another set, and a new name
    await updateWorkout(from, { name: 'Upper A v2' });
    const [item] = await db.items.where('workoutId').equals(from).toArray();
    const [set] = await db.sets.where('itemId').equals(item.id).toArray();
    await updateSet(set.id, { reps: null, repsMin: 10, repsMax: 12 });
    await addSet(item.id);
    await refreshCopies(from, new Date(2026, 10, 30, 19, 0));

    expect((await setsOf(started.id)).map((s) => [s.reps, s.repsMin ?? null])).toEqual([[8, null]]);
    for (const copy of [later, last]) {
      expect((await db.workouts.get(copy.id))!.name).toBe('Upper A v2');
      expect((await setsOf(copy.id)).map((s) => [s.reps, s.repsMin, s.repsMax, s.done])).toEqual([
        [null, 10, 12, false],
        [null, 10, 12, false],
      ]);
    }
  });

  it('writes nothing when nothing changed, and takes away a set taken from the plan', async () => {
    const from = await upperA();
    const [item] = await db.items.where('workoutId').equals(from).toArray();
    await addSet(item.id);
    const { id } = await saveBlock({ name: 'B', start: '2026-11-30', weeks: 1, days: [{ weekday: 1, from }] }, NOW);
    const before = JSON.stringify(await db.changes.toArray());
    await refreshCopies(from, NOW);
    expect(JSON.stringify(await db.changes.toArray())).toBe(before);
    const sets = (await db.sets.where('itemId').equals(item.id).toArray()).sort(byPosition);
    await db.sets.delete(sets[1].id);
    await refreshCopies(from, NOW);
    const [copy] = await copiesOf(id);
    expect(await setsOf(copy.id)).toHaveLength(1);
  });
});

describe('adoptSources', () => {
  it('turns a block from before templates to repeat a saved copy of its logged workout', async () => {
    const logged = await newWorkout(new Date(2026, 10, 23, 18, 0));
    await updateWorkout(logged, { name: 'Upper A', notes: 'felt tired' });
    const item = await addItem(logged, 'Bench press');
    const [set] = await db.sets.where('itemId').equals(item).toArray();
    await updateSet(set.id, { weight: 60, reps: 8, done: true });
    const { id } = await saveBlock({ name: 'B', start: '2026-11-30', weeks: 2, days: [{ weekday: 1, from: logged }] }, NOW);

    await adoptSources(NOW);
    const block = (await db.blocks.get(id))!;
    expect(block.days).toEqual([{ weekday: 1, from: `s${logged}` }]);
    expect(await db.workouts.get(`s${logged}`)).toMatchObject({ name: 'Upper A', notes: '', saved: true, planned: true, date: '' });
    expect(await setsOf(`s${logged}`)).toMatchObject([{ weight: 60, reps: 8, done: false }]);
    const copies = await copiesOf(id);
    expect(copies.map((w) => [w.date, w.id.endsWith(`-s${logged}`)])).toEqual([
      ['2026-11-30', true],
      ['2026-12-07', true],
    ]);
    // The logged workout stays as it was, and a second pass changes nothing
    expect(await setsOf(logged)).toMatchObject([{ done: true }]);
    const before = JSON.stringify(await db.changes.toArray());
    await adoptSources(NOW);
    expect(JSON.stringify(await db.changes.toArray())).toBe(before);
  });
});

describe('dropSavedIfEmpty', () => {
  it('drops a template emptied out as deleteSaved does, and keeps one with anything in it', async () => {
    const from = await upperA();
    const { id } = await saveBlock({ name: 'B', start: '2026-11-30', weeks: 1, days: [{ weekday: 1, from }] }, NOW);
    expect(await dropSavedIfEmpty(from, NOW)).toBe(false);
    await updateWorkout(from, { name: '', notes: '' });
    for (const item of await db.items.where('workoutId').equals(from).toArray()) await db.items.delete(item.id);
    expect(await dropSavedIfEmpty(from, NOW)).toBe(true);
    expect((await db.blocks.get(id))!.days).toEqual([]);
    expect(await copiesOf(id)).toEqual([]);
  });
});

describe('deleteSaved', () => {
  it('goes with its copies to come, and the blocks rest on its days', async () => {
    const from = await upperA();
    const other = await upperA();
    const { id } = await saveBlock({ name: 'B', start: '2026-11-30', weeks: 1, days: [{ weekday: 1, from }, { weekday: 3, from: other }] }, NOW);
    await deleteSaved(from, NOW);
    expect(await db.workouts.get(from)).toBeUndefined();
    expect((await db.blocks.get(id))!.days).toEqual([{ weekday: 3, from: other }]);
    expect((await copiesOf(id)).map((w) => w.date)).toEqual(['2026-12-02']);
  });
});

describe('saving again', () => {
  it('leaves planned workouts the block still wants as they are', async () => {
    const from = await upperA();
    const { id } = await saveBlock({ name: 'B', start: '2026-11-30', weeks: 2, days: [{ weekday: 1, from }] }, NOW);
    const before = await db.changes.toArray();
    await saveBlock({ id, name: 'Renamed', start: '2026-11-30', weeks: 2, days: [{ weekday: 1, from }] }, new Date(2026, 10, 29, 21, 0));
    const after = await db.changes.toArray();
    // Only the block itself changed
    expect(after.filter((c) => !before.some((b) => JSON.stringify(b) === JSON.stringify(c))).map((c) => c.table)).toEqual(['blocks']);
  });
});

describe('planFromSaved', () => {
  it('plans a copy for today that starts on its first change, and that its template no longer changes', async () => {
    const from = await upperA();
    const id = await planFromSaved(from, NOW);
    expect(await db.workouts.get(id)).toMatchObject({ date: '2026-11-29', name: 'Upper A', notes: '', planned: true, time: null });
    expect((await db.workouts.get(id))!.blockId).toBeUndefined();
    expect(await setsOf(id)).toMatchObject([{ weight: 60, reps: 8, done: false }]);
    await updateWorkout(from, { name: 'Upper B' });
    await refreshCopies(from, NOW);
    expect((await db.workouts.get(id))!.name).toBe('Upper A');
    const later = new Date(2026, 10, 29, 20, 5);
    await markActivity(id, later);
    expect(await db.workouts.get(id)).toMatchObject({ planned: false, time: '20:05' });
  });

  it("names a copy of an unnamed template after the day", async () => {
    const id = await planFromSaved(await newSaved(), NOW);
    expect((await db.workouts.get(id))!.name).not.toBe('');
  });
});

describe('a session from a workout', () => {
  it('names the workout it came from, and counts as its last done once started', async () => {
    const from = await upperA();
    const id = await planFromSaved(from, NOW);
    expect((await db.workouts.get(id))!.fromId).toBe(from);
    expect((await listSaved())[0].lastDone).toBeNull(); // planned only, not started
    await markActivity(id, new Date(2026, 10, 29, 20, 5));
    expect((await listSaved())[0].lastDone).toBe('2026-11-29');
  });

  it("counts a block's copy for its workout too", async () => {
    const from = await upperA();
    const { id: block } = await saveBlock({ name: 'B', start: '2026-11-30', weeks: 1, days: [{ weekday: 1, from }] }, NOW);
    const [copy] = await copiesOf(block);
    await markActivity(copy.id, new Date(2026, 10, 30, 18, 0));
    expect((await listSaved())[0].lastDone).toBe('2026-11-30');
  });

  it('keeps a session as a workout, which it then counts as coming from', async () => {
    const session = await newWorkout(NOW);
    await updateWorkout(session, { name: 'Arms' });
    const item = await addItem(session, 'Barbell curl');
    const [set] = await db.sets.where('itemId').equals(item).toArray();
    await updateSet(set.id, { weight: 25, reps: 10, done: true });
    const saved = await saveAsSaved(session, NOW);
    expect(await db.workouts.get(saved)).toMatchObject({ name: 'Arms', saved: true, planned: true, date: '' });
    expect(await setsOf(saved)).toMatchObject([{ weight: 25, reps: 10, done: false }]);
    expect((await db.workouts.get(session))!.fromId).toBe(saved);
  });

  it('updates the workout it came from with its sets', async () => {
    const from = await upperA();
    const id = await planFromSaved(from, NOW);
    const [set] = await setsOf(id);
    await updateSet(set.id, { weight: 65, done: true });
    await updateSavedFrom(id, from, NOW);
    expect(await setsOf(from)).toMatchObject([{ weight: 65, reps: 8, done: false }]);
  });

  it('keeps a range of reps in the workout it updates', async () => {
    const from = await upperA();
    const [planSet] = await setsOf(from);
    await updateSet(planSet.id, { reps: null, repsMin: 8, repsMax: 10 });
    const id = await planFromSaved(from, NOW);
    const [set] = await setsOf(id);
    await updateSet(set.id, { reps: 9, done: true });
    await updateSavedFrom(id, from, NOW);
    expect(await setsOf(from)).toMatchObject([{ reps: null, repsMin: 8, repsMax: 10 }]);
  });
});

describe('reps planned', () => {
  it('are kept once others are typed, aimed for again with the field emptied, and taken by a tick', async () => {
    const from = await upperA();
    const [planSet] = await setsOf(from);
    await addSet(planSet.itemId);
    const id = await planFromSaved(from, NOW);
    const [first, second] = await setsOf(id);
    await updateSetAndBelow(first.id, { reps: 1 });
    await updateSetAndBelow(first.id, { reps: 12 });
    await updateSetAndBelow(first.id, { reps: null });
    const sets = await setsOf(id);
    expect(sets).toMatchObject([{ reps: null, repsPlanned: 8 }, { reps: null, repsPlanned: 8 }]); // the one below followed
    expect(repsAim(sets[0])).toEqual({ shown: '8', top: 8 });
    await setDone(second.id, true, NOW.toISOString());
    expect(await db.sets.get(second.id)).toMatchObject({ reps: 8, done: true });
    // A set added copies the last one: emptied again, it has the plan too
    await setDone(second.id, false, NOW.toISOString());
    await updateSetAndBelow(second.id, { reps: null });
    expect(await db.sets.get(await addSet(second.itemId))).toMatchObject({ reps: null, repsPlanned: 8 });
  });

  it('are none for a set planned blank, one with a range, or one in a workout or an empty session', async () => {
    const from = await upperA();
    const [planSet] = await setsOf(from);
    await updateSet(planSet.id, { reps: null });
    const [blank] = await setsOf(await planFromSaved(from, NOW));
    await updateSetAndBelow(blank.id, { reps: 5 });
    await updateSetAndBelow(blank.id, { reps: null });
    expect(repsAim((await db.sets.get(blank.id))!)).toBeNull();

    await updateSet(planSet.id, { repsMin: 8, repsMax: 10 });
    const [ranged] = await setsOf(await planFromSaved(from, NOW));
    await updateSetAndBelow(ranged.id, { reps: 5 });
    await updateSetAndBelow(ranged.id, { reps: null });
    expect(repsAim((await db.sets.get(ranged.id))!)).toEqual({ shown: '8–10', top: 10 });

    const session = await newWorkout(NOW);
    const item = await addItem(session, 'Squat');
    const [own] = await db.sets.where('itemId').equals(item).toArray();
    await updateSetAndBelow(own.id, { reps: 5 });
    await updateSetAndBelow(own.id, { reps: null });
    expect(repsAim((await db.sets.get(own.id))!)).toBeNull();
    // A workout saved from a session has ids like a copy's, and typing in it is the plan itself
    const [plan] = await setsOf(await saveAsSaved(session, NOW));
    await updateSetAndBelow(plan.id, { reps: 5, repsMin: null, repsMax: null });
    expect('repsPlanned' in (await db.sets.get(plan.id))!).toBe(false);
  });

  it('go to the workout a session updates, for a set left empty', async () => {
    const from = await upperA();
    const id = await planFromSaved(from, NOW);
    const [set] = await setsOf(id);
    await updateSetAndBelow(set.id, { reps: 9 });
    await updateSetAndBelow(set.id, { reps: null });
    await updateSavedFrom(id, from, NOW);
    const [plan] = await setsOf(from);
    expect(plan).toMatchObject({ reps: 8 });
    expect('repsPlanned' in plan).toBe(false);
  });
});

describe('upNext', () => {
  it('is the workout done longest ago among those done in the last four weeks', async () => {
    const summary = (id: string, lastDone: string | null) => ({ workout: { id, archived: false } as never, exerciseNames: [], lastDone });
    const saved = [summary('a', '2026-11-27'), summary('b', '2026-11-20'), summary('c', '2026-09-01'), summary('d', null)];
    expect(upNext(saved, '2026-11-29')?.workout.id).toBe('b');
    expect(upNext([summary('c', '2026-09-01')], '2026-11-29')).toBeUndefined();
  });
});

describe('archiving', () => {
  it('takes a workout off its blocks, and keeps it to bring back', async () => {
    const from = await upperA();
    const { id: block } = await saveBlock({ name: 'B', start: '2026-11-30', weeks: 2, days: [{ weekday: 1, from }] }, NOW);
    await archiveSaved(from, true, NOW);
    expect((await db.workouts.get(from))!.archived).toBe(true);
    expect((await db.blocks.get(block))!.days).toEqual([]);
    expect(await copiesOf(block)).toEqual([]);
    await archiveSaved(from, false, NOW);
    expect((await db.workouts.get(from))!.archived).toBe(false);
  });

  it('puts a workout back on its blocks on an undo, and a block back on its dates', async () => {
    const from = await upperA();
    const { id: block } = await saveBlock({ name: 'B', start: '2026-11-30', weeks: 2, days: [{ weekday: 1, from }] }, NOW);
    const before = await archiveSaved(from, true, NOW);
    await archiveSaved(from, false, NOW, before);
    expect((await db.blocks.get(block))!.days).toEqual([{ weekday: 1, from }]);
    expect((await copiesOf(block)).map((w) => w.date)).toEqual(['2026-11-30', '2026-12-07']);
    await archiveBlock(block, true, NOW);
    await archiveBlock(block, false, NOW, '2026-11-30');
    expect(await db.blocks.get(block)).toMatchObject({ archived: false, start: '2026-11-30' });
    expect(await copiesOf(block)).toHaveLength(2);
  });

  it('stops a block planning, and brings it back with no dates', async () => {
    const from = await upperA();
    const { id: block } = await saveBlock({ name: 'B', start: '2026-11-30', weeks: 2, days: [{ weekday: 1, from }] }, NOW);
    await archiveBlock(block, true, NOW);
    expect(await db.blocks.get(block)).toMatchObject({ archived: true, start: '' });
    expect(await copiesOf(block)).toEqual([]);
    await archiveBlock(block, false, NOW);
    expect(await db.blocks.get(block)).toMatchObject({ archived: false, start: '' });
  });
});
