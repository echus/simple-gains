import '../reset';
import { describe, expect, it } from 'vitest';
import { db } from '$lib/db';
import { addItem, deleteItem } from '$lib/workouts/items';
import { addSet } from '$lib/workouts/sets';
import {
  canResume,
  deleteWorkout,
  dropIfEmpty,
  finishWorkout,
  listWorkouts,
  loadWorkout,
  markActivity,
  newWorkout,
  placeInDay,
  planWorkout,
  resumeWorkout,
  setEnd,
  setStart,
  unfinishWorkout,
  updateWorkout,
  workoutOnDay,
  workoutLength,
  workoutState,
  workoutToResume,
} from '$lib/workouts/workouts';
import { clearHistory, edit, undo } from '$lib/workouts/undo.svelte';
import { localDate, localTime } from '$lib/workouts/dates';
import { listSaved, newSaved } from '$lib/workouts/saved';
import { loggedExercises } from '$lib/workouts/history';
import { buildCsv } from '$lib/csv/export';
import { updateSet } from '$lib/workouts/sets';

const HOUR = 60 * 60 * 1000;

describe('newWorkout', () => {
  it('has the local date and time, and a name from its day', async () => {
    // 23:30 local: toISOString would give the next day in a zone west of UTC, the same in UTC
    const at = new Date(2026, 10, 26, 23, 30);
    const workout = await db.workouts.get(await newWorkout(at));
    expect(workout).toMatchObject({ date: '2026-11-26', time: '23:30', notes: '', lastActivityAt: at.toISOString() });
    expect(workout!.name).toBe(`${at.toLocaleDateString(undefined, { weekday: 'long' })} session`);
  });
});

const MIN = 60 * 1000;
const at = (start: Date, minutes: number) => new Date(start.getTime() + minutes * MIN);
const aWorkout = (start: Date, lastMinutes: number) => ({
  createdAt: start.toISOString(),
  lastActivityAt: at(start, lastMinutes).toISOString(),
});

describe('workoutState and workoutLength', () => {
  const start = new Date(2026, 10, 26, 18, 0);

  it('is going for 10 minutes after the last change, its length running to now', () => {
    const w = aWorkout(start, 40);
    const now = at(start, 49).getTime();
    expect(workoutState(w, now)).toBe('going');
    expect(workoutLength(w, now)).toBe(49 * MIN);
  });

  it('is paused from 10 minutes, its length standing at the last change', () => {
    const w = aWorkout(start, 40);
    expect(workoutState(w, at(start, 50).getTime())).toBe('paused');
    expect(workoutLength(w, at(start, 50).getTime())).toBe(40 * MIN);
    expect(workoutLength(w, at(start, 99).getTime())).toBe(40 * MIN);
    expect(workoutState(w, at(start, 155).getTime())).toBe('paused'); // a long cardio block
  });

  it('has ended from two hours, its length the same as when it paused', () => {
    const w = aWorkout(start, 40);
    expect(workoutState(w, at(start, 160).getTime())).toBe('ended');
    expect(workoutLength(w, at(start, 160).getTime())).toBe(40 * MIN);
  });

  it('has no length once ended with no change after its start, as an imported workout', () => {
    const w = aWorkout(start, 0);
    expect(workoutLength(w, at(start, 5).getTime())).toBe(5 * MIN);
    expect(workoutLength(w, at(start, 30).getTime())).toBe(0); // paused
    expect(workoutLength(w, at(start, 160).getTime())).toBeNull();
  });
});

describe('a template', () => {
  it('stays saved when changed, left out of the list and history, and in the CSV as a template', async () => {
    const id = await newSaved();
    await edit(id, () => updateWorkout(id, { name: 'Upper A' }));
    const itemId = await addItem(id, 'Squat');
    const [set] = await db.sets.where('itemId').equals(itemId).toArray();
    await edit(id, () => updateSet(set.id, { weight: 100, reps: 5 }));
    expect(await db.workouts.get(id)).toMatchObject({ saved: true, planned: true, date: '' });
    expect(workoutState((await db.workouts.get(id))!)).toBe('planned');
    expect(await listWorkouts()).toEqual([]);
    expect(await loggedExercises()).toEqual([]);
    // Only as a template: no date, so no logged workout
    expect((await buildCsv('kg')).split('\n').slice(1).filter(Boolean).map((r) => r.split(',')[0] + '|' + r.split(',')[15])).toEqual(['|template']);
    expect((await listSaved()).map((s) => [s.workout.name, s.exerciseNames])).toEqual([['Upper A', ['Squat']]]);
  });

  it('goes when left with the name it started with - "Sunday workout" from before too', async () => {
    const id = await newWorkout(new Date(2026, 10, 29, 18, 0));
    await updateWorkout(id, { name: 'Sunday workout' });
    expect(await dropIfEmpty(id)).toBe(true);
  });

  it('goes when left empty, and stays once named', async () => {
    expect(await dropIfEmpty(await newSaved())).toBe(true);
    const id = await newSaved();
    await updateWorkout(id, { name: 'Upper A' });
    expect(await dropIfEmpty(id)).toBe(false);
  });
});

describe('a change through the undo history', () => {
  it('moves the last activity while the workout is going or paused, the break counting', async () => {
    const start = new Date(Date.now() - 30 * MIN);
    const id = await newWorkout(start);
    const itemId = await addItem(id, 'Squat');
    const [set] = await db.sets.where('itemId').equals(itemId).toArray();
    await edit(id, () => updateSet(set.id, { reps: 5 }));
    const w = (await db.workouts.get(id))!;
    expect(Date.now() - Date.parse(w.lastActivityAt)).toBeLessThan(MIN);
    expect(workoutLength(w)).toBeGreaterThanOrEqual(30 * MIN);
  });

  it('leaves the end of a workout that has ended', async () => {
    const start = new Date(Date.now() - 3 * 60 * MIN); // ended at two hours
    const id = await newWorkout(start);
    const itemId = await addItem(id, 'Squat');
    const [set] = await db.sets.where('itemId').equals(itemId).toArray();
    await edit(id, () => updateSet(set.id, { reps: 5 }));
    expect((await db.workouts.get(id))!.lastActivityAt).toBe(start.toISOString());
  });

  it('is not noted when nothing changed', async () => {
    const start = new Date(Date.now() - 5 * MIN);
    const id = await newWorkout(start);
    await edit(id, () => updateWorkout(id, {}));
    expect((await db.workouts.get(id))!.lastActivityAt).toBe(start.toISOString());
  });
});

describe('finishWorkout', () => {
  it('ends a going workout at once, its length to now, and later changes leave it', async () => {
    const start = new Date(Date.now() - 40 * MIN);
    const id = await newWorkout(start);
    await db.workouts.update(id, { lastActivityAt: new Date(Date.now() - 2 * MIN).toISOString() });
    await edit(id, () => finishWorkout(id));
    const w = (await db.workouts.get(id))!;
    expect(workoutState(w)).toBe('ended');
    expect(Date.now() - Date.parse(w.lastActivityAt)).toBeLessThan(MIN);
    expect(await workoutToResume()).toBeUndefined();

    const itemId = await addItem(id, 'Squat');
    const [set] = await db.sets.where('itemId').equals(itemId).toArray();
    await edit(id, () => updateSet(set.id, { reps: 5 }));
    expect((await db.workouts.get(id))!.lastActivityAt).toBe(w.lastActivityAt);
  });

  it('leaves a paused workout on its last change, so the timer never jumps on', async () => {
    const id = await newWorkout(new Date(Date.now() - 60 * MIN));
    const last = new Date(Date.now() - 20 * MIN).toISOString();
    await db.workouts.update(id, { lastActivityAt: last });
    await finishWorkout(id);
    const w = (await db.workouts.get(id))!;
    expect(workoutState(w)).toBe('ended');
    expect(w.lastActivityAt).toBe(last);
  });

  it('is taken back by undo, or by unfinishWorkout', async () => {
    const id = await newWorkout(new Date(Date.now() - 5 * MIN));
    await finishWorkout(id);
    await unfinishWorkout(id);
    const w = (await db.workouts.get(id))!;
    expect('endedAt' in w).toBe(false);
    expect(workoutState(w)).toBe('going');
  });

  it('leaves a planned workout or a template alone', async () => {
    const planned = await planWorkout('2099-01-01');
    await finishWorkout(planned);
    expect((await db.workouts.get(planned))!.endedAt).toBeUndefined();
    const template = await newSaved();
    await finishWorkout(template);
    expect((await db.workouts.get(template))!.endedAt).toBeUndefined();
  });
});

describe('resumeWorkout', () => {
  const start = new Date(2026, 10, 26, 18, 0);
  const read = async (id: string) => (await db.workouts.get(id))!;

  it('goes on with a session for half an hour after Finish, the break counted in', async () => {
    const id = await newWorkout(start);
    await finishWorkout(id, at(start, 5));
    expect(canResume(await read(id), at(start, 34).getTime())).toBe(true);
    expect(canResume(await read(id), at(start, 35).getTime())).toBe(false);
    await resumeWorkout(id, at(start, 35)); // too late: nothing changes
    expect(workoutState(await read(id), at(start, 35).getTime())).toBe('ended');
    await resumeWorkout(id, at(start, 30));
    const w = await read(id);
    expect('endedAt' in w).toBe(false);
    expect(workoutState(w, at(start, 30).getTime())).toBe('going');
    expect(workoutLength(w, at(start, 30).getTime())).toBe(30 * MIN);
  });

  it('is going again though its last change was over two hours ago', async () => {
    const id = await newWorkout(start);
    await finishWorkout(id, at(start, 110)); // paused: its end stays at the start
    await resumeWorkout(id, at(start, 130));
    expect(workoutState(await read(id), at(start, 130).getTime())).toBe('going');
  });

  it('is not for one going, ended by time or planned', async () => {
    const id = await newWorkout(start);
    expect(canResume(await read(id), at(start, 5).getTime())).toBe(false);
    expect(canResume(await read(id), at(start, 125).getTime())).toBe(false);
    expect(canResume(await read(await planWorkout('2026-11-27', start)), start.getTime())).toBe(false);
  });

  it('is taken back by undo, its end as it was', async () => {
    clearHistory();
    const id = await newWorkout(new Date(Date.now() - 40 * MIN));
    await finishWorkout(id, new Date(Date.now() - 10 * MIN));
    const before = await read(id);
    await edit(id, () => resumeWorkout(id));
    expect(workoutState(await read(id))).toBe('going');
    await undo();
    expect(await read(id)).toEqual(before);
  });
});

describe('setStart and setEnd', () => {
  const start = new Date(2026, 10, 26, 18, 5, 20);
  const iso = (d: number, h: number, m: number) => new Date(2026, 10, d, h, m).toISOString();
  const read = async (id: string) => (await db.workouts.get(id))!;
  /** A session from 18:05 to 19:00, ended by time: read the next day. */
  async function ended() {
    const id = await newWorkout(start);
    await db.workouts.update(id, { lastActivityAt: iso(26, 19, 0) });
    return id;
  }
  const nextDay = new Date(2026, 10, 27, 9, 0);

  it('change the start and the end of one that has ended, each on its own', async () => {
    const id = await ended();
    expect(await setStart(id, '17:45', nextDay)).toBeNull();
    expect(await read(id)).toMatchObject({ time: '17:45', createdAt: iso(26, 17, 45), lastActivityAt: iso(26, 19, 0) });
    expect(await setEnd(id, '19:15', nextDay)).toBeNull();
    const w = await read(id);
    expect(workoutLength(w, nextDay.getTime())).toBe(90 * MIN);
  });

  it('keep one ended with its end in the last two hours', async () => {
    const id = await ended();
    const now = new Date(2026, 10, 26, 21, 30);
    expect(await setEnd(id, '20:30', now)).toBeNull();
    expect(workoutState(await read(id), now.getTime())).toBe('ended');
    expect(await workoutToResume(now)).toBeUndefined();
  });

  it('keep when Finish was pressed', async () => {
    const id = await newWorkout(start);
    await finishWorkout(id, new Date(2026, 10, 26, 18, 14));
    const { endedAt } = await read(id);
    expect(await setEnd(id, '18:10', nextDay)).toBeNull();
    expect(await read(id)).toMatchObject({ endedAt, lastActivityAt: iso(26, 18, 10) });
  });

  it('take an end after midnight', async () => {
    const id = await newWorkout(new Date(2026, 10, 26, 23, 30));
    expect(await setEnd(id, '00:20', nextDay)).toBeNull();
    expect((await read(id)).lastActivityAt).toBe(iso(27, 0, 20));
  });

  it('refuse times that cannot be, and change nothing', async () => {
    const id = await ended();
    const before = await read(id);
    expect(await setStart(id, '19:00', nextDay)).toBe('The start must be before the end');
    expect(await setEnd(id, '17:00', nextDay)).toBe('The end must be after the start');
    expect(await setEnd(id, '22:00', new Date(2026, 10, 26, 21, 30))).toBe('The end must be before now');
    expect(await setStart(id, '22:00', new Date(2026, 10, 26, 21, 30))).toBe('The start must be before now');
    expect(await read(id)).toEqual(before);
  });

  it('move the start of one going, its timer with it, and not its end', async () => {
    const id = await newWorkout(start);
    const now = new Date(2026, 10, 26, 18, 10);
    expect(await setStart(id, '17:50', now)).toBeNull();
    const w = await read(id);
    expect('endedAt' in w).toBe(false);
    expect(workoutLength(w, now.getTime())).toBe(20 * MIN);
    expect(await setEnd(id, '18:00', now)).toBeNull();
    expect((await read(id)).lastActivityAt).toBe(w.lastActivityAt);
  });

  it('leave a paused one paused on its last change', async () => {
    const id = await newWorkout(new Date(Date.now() - 60 * MIN));
    const last = new Date(Date.now() - 30 * MIN).toISOString();
    await db.workouts.update(id, { lastActivityAt: last });
    const from = new Date(Date.now() - 75 * MIN);
    await db.workouts.update(id, { date: localDate(from) }); // run just after midnight
    await edit(id, () => setStart(id, localTime(from)));
    const w = await read(id);
    expect(w).toMatchObject({ time: localTime(from), lastActivityAt: last });
    expect(workoutState(w)).toBe('paused');
  });

  it('start one with no length without giving it one', async () => {
    const id = await newWorkout(start);
    await db.workouts.update(id, { time: null });
    expect(await setStart(id, '20:00', nextDay)).toBeNull();
    const w = await read(id);
    expect(w.time).toBe('20:00');
    expect(workoutLength(w, nextDay.getTime())).toBeNull();
  });

  it('are taken back by undo, one at a time', async () => {
    clearHistory();
    const id = await ended();
    const before = await read(id);
    await edit(id, () => setEnd(id, '19:30', nextDay));
    await edit(id, () => setEnd(id, '19:40', nextDay));
    await edit(id, () => setStart(id, '18:00', nextDay));
    await undo();
    expect(await read(id)).toMatchObject({ time: '18:05', createdAt: before.createdAt, lastActivityAt: iso(26, 19, 40) });
    await undo();
    expect((await read(id)).lastActivityAt).toBe(iso(26, 19, 30));
    await undo();
    const { updatedAt: _, ...rest } = await read(id);
    expect(before).toMatchObject(rest);
    expect('endedAt' in rest).toBe(false);
  });
});

describe('workoutToResume', () => {
  it('is the workout that has not ended', async () => {
    const now = new Date(2026, 10, 26, 20, 0);
    const id = await newWorkout(new Date(now.getTime() - 2 * HOUR));
    await db.workouts.update(id, { lastActivityAt: new Date(now.getTime() - 100 * MIN).toISOString() });
    expect((await workoutToResume(now))?.id).toBe(id);
  });

  it('is the one changed last when there are two', async () => {
    const now = new Date(2026, 10, 26, 20, 0);
    await newWorkout(new Date(now.getTime() - 30 * MIN));
    const later = await newWorkout(new Date(now.getTime() - 5 * MIN));
    expect((await workoutToResume(now))?.id).toBe(later);
  });

  it('is none two hours after the last change', async () => {
    const now = new Date(2026, 10, 26, 20, 0);
    await newWorkout(new Date(now.getTime() - 121 * MIN));
    expect(await workoutToResume(now)).toBeUndefined();
  });

  it('finds a workout started before midnight', async () => {
    const now = new Date(2026, 10, 27, 0, 20);
    const id = await newWorkout(new Date(2026, 10, 26, 23, 50));
    expect((await workoutToResume(now))?.id).toBe(id);
  });
});

describe('dropIfEmpty', () => {
  it('deletes a workout with nothing in it, its name as it started', async () => {
    const id = await newWorkout();
    expect(await dropIfEmpty(id)).toBe(true);
    expect(await db.workouts.get(id)).toBeUndefined();
  });

  it('keeps a workout with an exercise, a name or a note', async () => {
    const withExercise = await newWorkout();
    await addItem(withExercise, 'Squat');
    const withName = await newWorkout();
    await updateWorkout(withName, { name: 'Legs' });
    const withNote = await newWorkout();
    await updateWorkout(withNote, { notes: 'Tired' });
    for (const id of [withExercise, withName, withNote]) expect(await dropIfEmpty(id)).toBe(false);
    expect(await db.workouts.count()).toBe(3);
  });
});

describe('addItem', () => {
  it('adds the exercise at the end with one blank set', async () => {
    const id = await newWorkout();
    await addItem(id, '  Bench   press ');
    await addItem(id, 'Lat pulldown');
    const loaded = await loadWorkout(id);
    expect(loaded!.items.map(({ item }) => item.nameAsTyped)).toEqual(['Bench press', 'Lat pulldown']);
    expect(loaded!.items[0].item.exerciseId).toBe('custom_bench_press');
    expect(loaded!.items[0].sets).toHaveLength(1);
    expect(loaded!.items[0].sets[0]).toMatchObject({ weight: null, reps: null, done: false });
  });

  it('adds one with no name and no exercise yet, which a name then picks', async () => {
    const { renameItem } = await import('$lib/workouts/items');
    const id = await newWorkout();
    const itemId = await addItem(id);
    expect(await db.items.get(itemId)).toMatchObject({ nameAsTyped: '', exerciseId: '' });
    expect(await db.exercises.count()).toBe(0);
    await renameItem(itemId, 'Hip thrust');
    expect(await db.items.get(itemId)).toMatchObject({ nameAsTyped: 'Hip thrust', exerciseId: 'custom_hip_thrust' });
  });

  it('leaves exercises with no name out of the list', async () => {
    const id = await newWorkout();
    await addItem(id);
    await addItem(id, 'Squat');
    expect((await listWorkouts())[0].exerciseNames).toEqual(['Squat']);
  });
});

describe('deleting', () => {
  it('takes an exercise with its sets', async () => {
    const id = await newWorkout();
    const itemId = await addItem(id, 'Squat');
    await addSet(itemId);
    await deleteItem(itemId);
    expect(await db.items.count()).toBe(0);
    expect(await db.sets.count()).toBe(0);
  });

  it('takes a workout with its exercises and sets, and leaves the others', async () => {
    const gone = await newWorkout();
    await addItem(gone, 'Squat');
    const kept = await newWorkout();
    await addItem(kept, 'Deadlift');
    await deleteWorkout(gone);
    expect(await loadWorkout(gone)).toBeUndefined();
    expect(await db.items.count()).toBe(1);
    expect(await db.sets.count()).toBe(1);
  });
});

describe('links by day', () => {
  it("numbers a day's workouts earliest first, and finds each by its number", async () => {
    const late = await newWorkout(new Date(2026, 10, 26, 18, 0));
    const early = await newWorkout(new Date(2026, 10, 26, 7, 30));
    const other = await newWorkout(new Date(2026, 10, 27, 9, 0));
    expect(await placeInDay(early)).toEqual({ date: '2026-11-26', n: 1 });
    expect(await placeInDay(late)).toEqual({ date: '2026-11-26', n: 2 });
    expect(await placeInDay(other)).toEqual({ date: '2026-11-27', n: 1 });
    expect(await workoutOnDay('2026-11-26', 1)).toBe(early);
    expect(await workoutOnDay('2026-11-26', 2)).toBe(late);
    expect(await workoutOnDay('2026-11-26', 3)).toBeUndefined();
    expect(await workoutOnDay('2026-11-28', 1)).toBeUndefined();
  });

  it('puts two started the same minute in the order they were made', async () => {
    const at = new Date(2026, 10, 26, 7, 30);
    const first = await newWorkout(at);
    const second = await newWorkout(new Date(at.getTime() + 20_000));
    expect(await workoutOnDay('2026-11-26', 1)).toBe(first);
    expect(await workoutOnDay('2026-11-26', 2)).toBe(second);
  });
});

describe('listWorkouts', () => {
  it('lists newest first with exercise names in order', async () => {
    const older = await newWorkout(new Date(2026, 10, 20, 18, 0));
    await addItem(older, 'Squat');
    await addItem(older, 'Deadlift');
    const newer = await newWorkout(new Date(2026, 10, 24, 7, 0));
    const list = await listWorkouts();
    expect(list.map((w) => w.workout.id)).toEqual([newer, older]);
    expect(list[1].exerciseNames).toEqual(['Squat', 'Deadlift']);
  });
});

describe('renameItem', () => {
  it('changes the typed name and the exercise, and leaves other workouts', async () => {
    const { renameItem } = await import('$lib/workouts/items');
    const first = await newWorkout();
    const kept = await addItem(first, 'Sqat');
    const renamed = await addItem(await newWorkout(), 'Sqat');
    await renameItem(renamed, ' Back  squat ');
    expect(await db.items.get(renamed)).toMatchObject({ nameAsTyped: 'Back squat', exerciseId: 'custom_back_squat' });
    expect(await db.items.get(kept)).toMatchObject({ nameAsTyped: 'Sqat', exerciseId: 'custom_sqat' });
  });
});

describe('planned workouts', () => {
  it('is planned, then missed once its day has gone, and never resumed', async () => {
    const id = await planWorkout('2026-12-03', new Date(2026, 10, 29, 20, 0));
    const w = (await db.workouts.get(id))!;
    expect(workoutState(w, new Date(2026, 11, 2, 9, 0).getTime())).toBe('planned');
    expect(workoutState(w, new Date(2026, 11, 3, 23, 0).getTime())).toBe('planned');
    expect(workoutState(w, new Date(2026, 11, 4, 9, 0).getTime())).toBe('missed');
    expect(await workoutToResume(new Date(2026, 11, 3, 9, 0))).toBeUndefined();
  });

  it('stays planned when changed before its day, and starts at its first change on the day', async () => {
    const id = await planWorkout('2026-12-03', new Date(2026, 10, 29, 20, 0));
    await markActivity(id, new Date(2026, 11, 1, 10, 0));
    expect((await db.workouts.get(id))!.planned).toBe(true);
    const on = new Date(2026, 11, 3, 18, 30);
    await markActivity(id, on);
    expect(await db.workouts.get(id)).toMatchObject({ planned: false, time: '18:30', createdAt: on.toISOString(), lastActivityAt: on.toISOString() });
  });

  it('is done on its day, with no time running, when a missed one is filled in later', async () => {
    const id = await planWorkout('2026-12-03', new Date(2026, 10, 29, 20, 0));
    await markActivity(id, new Date(2026, 11, 5, 10, 0));
    const w = (await db.workouts.get(id))!;
    expect(w.planned).toBe(false);
    expect(workoutState(w, new Date(2026, 11, 5, 10, 0).getTime())).toBe('ended');
  });
});
