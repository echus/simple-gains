import '../reset';
import { describe, expect, it } from 'vitest';
import { db } from '$lib/db';
import { commitImport, previewImport } from '$lib/csv/commit';
import { buildCsv } from '$lib/csv/export';
import { parseCsv, type Parsed } from '$lib/csv/parse';
import { planImport } from '$lib/csv/plan';
import { addItem } from '$lib/workouts/items';
import { byPosition } from '$lib/workouts/order';
import { addSet, updateSet } from '$lib/workouts/sets';
import { newWorkout, planWorkout, updateWorkout } from '$lib/workouts/workouts';

const ok = (p: Parsed) => {
  if (!p.ok) throw new Error(p.message);
  return p;
};

async function importText(text: string, picks = new Map<string, string>()) {
  const parsed = ok(parseCsv(text));
  return commitImport(await planImport(parsed.workouts, parsed.errors), picks);
}

/** Every workout as [date, time, name, notes, [exercise, exerciseId, notes, [weight, reps, warm-up, done]]]. */
async function everything() {
  const out = [];
  for (const w of (await db.workouts.toArray()).sort((a, b) => (a.date + a.time < b.date + b.time ? -1 : 1))) {
    const items = (await db.items.where('workoutId').equals(w.id).toArray()).sort(byPosition);
    const rows = [];
    for (const i of items) {
      const sets = (await db.sets.where('itemId').equals(i.id).toArray()).sort(byPosition);
      rows.push([i.nameAsTyped, i.exerciseId, i.notes, sets.map((s) => [s.weight, s.reps, s.isWarmup, s.done])]);
    }
    out.push([w.date, w.time, w.name, w.notes, rows]);
  }
  return out;
}

describe('parseCsv', () => {
  it('refuses a file without a required column, naming it', () => {
    const p = parseCsv('date,exercise,weight\n2026-11-20,Squat,60\n');
    expect(p).toEqual({ ok: false, message: 'The file has no "reps" column.' });
  });

  it('takes columns in any case and order, a semicolon and a decimal comma', () => {
    const p = ok(parseCsv('Reps;EXERCISE;Weight;Date\n8;Squat;62,5;2026-11-20T18:05\n'));
    expect(p.workouts).toMatchObject([{ date: '2026-11-20', time: '18:05', items: [{ name: 'Squat', sets: [{ weight: 62.5, reps: 8 }] }] }]);
  });

  it('skips bad rows, listing each with its line', () => {
    const p = ok(parseCsv('date,exercise,weight,reps,unit\n2026-13-01,Squat,60,8,kg\n2026-11-20,Squat,heavy,8,kg\n2026-11-20,Squat,60,8,stone\n2026-11-20,Squat,60,8,kg\n'));
    expect(p.errors).toEqual([
      { line: 2, reason: 'Bad date' },
      { line: 3, reason: 'Bad weight' },
      { line: 4, reason: 'Unit "stone"' },
    ]);
    expect(p.workouts[0].items[0].sets).toHaveLength(1);
  });

  it('converts lb to kg', () => {
    const p = ok(parseCsv('date,exercise,weight,reps,unit\n2026-11-20,Squat,135,5,lb\n'));
    expect(p.workouts[0].items[0].sets[0].weight).toBeCloseTo(61.235, 3);
  });

  it('groups rows into workouts and items, a falling set number starting the exercise again', () => {
    const csv = [
      'date,workout,exercise,set,weight,reps,notes,workout_notes',
      '2026-11-20T18:05,Upper A,Bench press,1,60,8,,Felt strong',
      '2026-11-20T18:05,Upper A,Bench press,2,62.5,6,pause,',
      '2026-11-20T18:05,Upper A,Row,1,50,10,,Felt strong',
      '2026-11-20T18:05,Upper A,Bench press,1,40,12,back-off,',
      '2026-11-21,,Squat,,100,5,,',
    ].join('\n');
    const p = ok(parseCsv(csv));
    expect(p.workouts).toHaveLength(2);
    const [upper] = p.workouts;
    expect(upper.notes).toBe('Felt strong');
    expect(upper.items.map((i) => [i.name, i.notes, i.sets.map((s) => s.weight)])).toEqual([
      ['Bench press', 'pause', [60, 62.5]],
      ['Row', '', [50]],
      ['Bench press', 'back-off', [40]],
    ]);
  });
});

describe('import', () => {
  it('needs only the required columns, its workouts ended', async () => {
    const outcome = await importText('date,exercise,weight,reps\n2026-11-20,Squat,100,5\n2026-11-20,Squat,100,5\n');
    expect(outcome).toEqual({ workoutsAdded: 1, workoutsJoined: 0, setsAdded: 2, duplicates: 0 });
    const [w] = await db.workouts.toArray();
    expect(w.lastActivityAt).toBe(w.createdAt);
    expect((await db.items.toArray())[0].exerciseId).toBe('barbell_back_squat');
  });

  it('adds nothing the second time the same file is imported', async () => {
    const csv = 'date,workout,exercise,weight,reps\n2026-11-20T18:05,Upper,Bench press,60,8\n2026-11-20T18:05,Upper,Bench press,60,8\n';
    await importText(csv);
    expect(await importText(csv)).toEqual({ workoutsAdded: 0, workoutsJoined: 1, setsAdded: 0, duplicates: 2 });
    expect(await db.sets.count()).toBe(2);
  });

  it('never joins a planned workout, and leaves planned ones out of the export', async () => {
    const id = await planWorkout('2026-12-01');
    await updateWorkout(id, { name: 'Upper' });
    await addItem(id, 'Bench press');
    expect(await buildCsv('kg')).not.toContain('2026-12-01');
    const outcome = await importText('date,workout,exercise,weight,reps\n2026-12-01,Upper,Bench press,60,8\n');
    expect(outcome).toMatchObject({ workoutsAdded: 1, workoutsJoined: 0, setsAdded: 1 });
  });

  it('writes nothing in a preview', async () => {
    const parsed = ok(parseCsv('date,exercise,weight,reps\n2026-11-20,Squat,100,5\n'));
    const outcome = await previewImport(await planImport(parsed.workouts, parsed.errors), new Map());
    expect(outcome.setsAdded).toBe(1);
    expect(await db.workouts.count()).toBe(0);
    expect(await db.exercises.count()).toBe(0);
  });

  it('uses a canonical id from the file, and makes a custom one it lacks', async () => {
    await importText('date,exercise,canonical_id,weight,reps\n2026-11-20,Benchie,barbell_bench_press,60,8\n2026-11-20,Zercher,custom_zercher_squat,80,5\n');
    const items = await db.items.toArray();
    expect(items.map((i) => i.exerciseId).sort()).toEqual(['barbell_bench_press', 'custom_zercher_squat']);
    expect(await db.aliases.get('benchie')).toMatchObject({ exerciseId: 'barbell_bench_press' });
  });

  it('asks about a name like a logged exercise, its own unless picked', async () => {
    await importText('date,exercise,weight,reps\n2026-11-19,Dumbbell shoulder press,20,10\n');
    const parsed = ok(parseCsv('date,exercise,weight,reps\n2026-11-20,shoulder press,22,10\n'));
    const plan = await planImport(parsed.workouts, parsed.errors);
    expect(plan.names[0].plan).toMatchObject({ kind: 'ask' });
    await commitImport(plan, new Map([['shoulder press', 'dumbbell_shoulder_press']]));
    expect(await db.aliases.get('shoulder press')).toMatchObject({ exerciseId: 'dumbbell_shoulder_press' });
  });
});

describe('round trip', () => {
  it('exports and imports into an empty database the same', async () => {
    const id = await newWorkout(new Date(2026, 10, 20, 18, 5));
    await updateWorkout(id, { notes: 'Felt strong' });
    const item = await addItem(id, 'Bench press');
    await db.items.update(item, { notes: 'pause at the bottom' });
    await addSet(item);
    const [a, b] = (await db.sets.where('itemId').equals(item).toArray()).sort(byPosition);
    await updateSet(a.id, { weight: 40, reps: 10, isWarmup: true, done: true });
    await updateSet(b.id, { weight: 61.235, reps: 5, done: false });
    const other = await addItem(id, 'Zercher squat');
    const [z] = await db.sets.where('itemId').equals(other).toArray();
    await updateSet(z.id, { weight: 80, reps: 5, done: true });

    const before = await everything();
    const csv = await buildCsv('kg');
    await Promise.all([db.workouts.clear(), db.items.clear(), db.sets.clear(), db.exercises.clear(), db.aliases.clear()]);
    await importText(csv);
    expect(await everything()).toEqual(
      before.map((w) => w.map((x, i) => (i === 4 ? (x as unknown[][]).map((it) => it.map((y, j) => (j === 3 ? (y as number[][]).map(([wt, ...r]) => [Math.round((wt as number) * 100) / 100, ...r]) : y))) : x))),
    );
  });
});

describe('cardio', () => {
  it('exports time and distance and imports them back, an easy part too', async () => {
    const id = await newWorkout(new Date(2026, 10, 20, 18, 5));
    const item = await addItem(id);
    await db.items.update(item, { nameAsTyped: 'Treadmill', exerciseId: 'treadmill' });
    await addSet(item);
    const [hard, easy] = (await db.sets.where('itemId').equals(item).toArray()).sort(byPosition);
    await updateSet(hard.id, { seconds: 60, distance: 250, done: true });
    await updateSet(easy.id, { seconds: 90, isWarmup: true, done: true });

    const csv = await buildCsv('kg');
    expect(csv.split('\n').slice(1)).toEqual([
      '2026-11-20T18:05,Friday workout,Treadmill,treadmill,1,,kg,,false,,true,,1:00,0.25,km',
      '2026-11-20T18:05,Friday workout,Treadmill,treadmill,2,,kg,,true,,true,,1:30,,',
    ]);
    await Promise.all([db.workouts.clear(), db.items.clear(), db.sets.clear()]);
    await importText(csv);
    const sets = (await db.sets.toArray()).sort(byPosition);
    expect(sets.map((s) => [s.weight, s.reps, s.seconds, s.distance, s.isWarmup])).toEqual([
      [null, null, 60, 250, false],
      [null, null, 90, null, true],
    ]);
  });

  it('exports a swim in metres, or yards when imperial is picked, and reads both back', async () => {
    const id = await newWorkout(new Date(2026, 10, 20, 18, 5));
    const item = await addItem(id);
    await db.items.update(item, { nameAsTyped: 'Swimming', exerciseId: 'swimming' });
    const [set] = await db.sets.where('itemId').equals(item).toArray();
    await updateSet(set.id, { seconds: 600, distance: 400, done: true });
    expect((await buildCsv('kg')).split('\n')[1]).toMatch(/,10:00,400,m$/);
    expect((await buildCsv('lb')).split('\n')[1]).toMatch(/,10:00,437.45,yd$/);
    const parsed = ok(parseCsv(['date,exercise,weight,reps,time,distance,distance_unit', '2026-11-20,Swimming,,,10:00,400,m', '2026-11-20,Swimming,,,10:00,400,yd'].join('\n')));
    expect(parsed.workouts[0].items[0].sets.map((s) => s.distance)).toEqual([400, 365.76]);
  });

  it('reads miles, and refuses a bad time or distance', () => {
    const parsed = ok(
      parseCsv(
        ['date,exercise,weight,reps,time,distance,distance_unit', '2026-11-20,Running,,,25:00,3.1,mi', '2026-11-20,Running,,,25 mins ago,,', '2026-11-20,Running,,,,-2,'].join('\n'),
      ),
    );
    expect(parsed.workouts[0].items[0].sets.map((s) => [s.seconds, Math.round(s.distance!)])).toEqual([[1500, 4989]]);
    expect(parsed.errors).toEqual([
      { line: 3, reason: 'Bad time' },
      { line: 4, reason: 'Bad distance' },
    ]);
  });
});
