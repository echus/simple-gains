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
import { listSaved, newSaved } from '$lib/workouts/saved';
import { archiveBlock, archiveSaved } from '$lib/workouts/blocks';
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
    expect(outcome).toMatchObject({ workoutsAdded: 1, workoutsJoined: 0, setsAdded: 2, duplicates: 0 });
    const [w] = await db.workouts.toArray();
    expect(w.lastActivityAt).toBe(w.createdAt);
    expect((await db.items.toArray())[0].exerciseId).toBe('barbell_back_squat');
  });

  it('adds nothing the second time the same file is imported', async () => {
    const csv = 'date,workout,exercise,weight,reps\n2026-11-20T18:05,Upper,Bench press,60,8\n2026-11-20T18:05,Upper,Bench press,60,8\n';
    await importText(csv);
    expect(await importText(csv)).toMatchObject({ workoutsAdded: 0, workoutsJoined: 1, setsAdded: 0, duplicates: 2 });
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

describe('session lengths', () => {
  const HEAD = 'date,workout,exercise,weight,reps,created_at,ended_at';

  it('exports a length as ended_at and imports it back, a session with none blank', async () => {
    const id = await newWorkout(new Date(2026, 10, 20, 18, 5));
    await addItem(id, 'Squat');
    const [set] = await db.sets.toArray();
    await updateSet(set.id, { weight: 100, reps: 5, done: true });
    const end = new Date(2026, 10, 20, 19, 0).toISOString();
    await db.workouts.update(id, { lastActivityAt: end });
    await importText('date,workout,exercise,weight,reps\n2026-11-21,Legs,Squat,100,5\n');

    const csv = await buildCsv('kg');
    const endedAt = csv.split('\n').slice(1, 3).map((r) => r.split(',').at(-1));
    expect(endedAt).toEqual([end, '']);
    await Promise.all([db.workouts.clear(), db.items.clear(), db.sets.clear()]);
    await importText(csv);
    const back = (await db.workouts.toArray()).sort((a, b) => (a.date < b.date ? -1 : 1));
    expect(back.map((w) => w.lastActivityAt)).toEqual([end, back[1].createdAt]);
  });

  it('fills in the length of a session already here that has none, and only once', async () => {
    await importText(`${HEAD}\n2026-11-20T18:05,Upper,Bench press,60,8,,\n`);
    const withEnd = `${HEAD}\n2026-11-20T18:05,Upper,Bench press,60,8,,2026-11-20T19:00\n`;
    expect(await importText(withEnd)).toMatchObject({ workoutsJoined: 1, setsAdded: 0, lengthsAdded: 1 });
    const [w] = await db.workouts.toArray();
    expect(Date.parse(w.lastActivityAt) - Date.parse(w.createdAt)).toBe(55 * 60_000);
    expect(await importText(withEnd)).toMatchObject({ lengthsAdded: 0 });
  });

  it('refuses a bad ended_at, and leaves out one before the start', async () => {
    const parsed = parseCsv(`${HEAD}\n2026-11-20T18:05,Upper,Squat,100,5,,soon\n`);
    expect(parsed.ok && parsed.errors).toEqual([{ line: 2, reason: 'Bad ended_at' }]);
    await importText(`${HEAD}\n2026-11-20T18:05,Upper,Squat,100,5,,2026-11-20T17:00\n`);
    const [w] = await db.workouts.toArray();
    expect(w.lastActivityAt).toBe(w.createdAt);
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
    const made = new Date(2026, 10, 20, 18, 5).toISOString();
    expect(csv.split('\n').slice(1)).toEqual([
      `2026-11-20T18:05,Friday session,Treadmill,treadmill,1,,kg,,false,,true,,1:00,0.25,km,,,,,,,${made},,`,
      `2026-11-20T18:05,Friday session,Treadmill,treadmill,2,,kg,,true,,true,,1:30,,,,,,,,,${made},,`,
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
    expect((await buildCsv('kg')).split('\n')[1]).toMatch(/,10:00,400,m,{7}[^,]+,,$/);
    expect((await buildCsv('lb')).split('\n')[1]).toMatch(/,10:00,437.45,yd,{7}[^,]+,,$/);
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

describe('templates and blocks', () => {
  const PLAN = [
    'row_type,date,workout,exercise,set,weight,reps,reps_max,is_warmup,notes,workout_notes,block,block_start,block_weeks,weekday',
    'template,,Upper A,Bench press,1,40,6,,true,slow down,Heavy day,,,,',
    'template,,Upper A,Bench press,2,,8,10,false,,,,,,',
    'template,,Upper A,Row,1,,12,,false,,,,,,',
    'template,,Lower A,Squat,1,,5,,false,,,,,,',
    'block,,Upper A,,,,,,,,,Strength,2026-11-30,4,Mon',
    'block,,Lower A,,,,,,,,,Strength,2026-11-30,4,thursday',
  ].join('\n');

  /** Every template as [name, notes, [exercise, notes, [weight, reps, min, max, warm-up, done]]]. */
  async function templates() {
    const out = [];
    for (const w of (await db.workouts.filter((w) => !!w.saved).toArray()).sort((a, b) => a.name.localeCompare(b.name))) {
      const items = (await db.items.where('workoutId').equals(w.id).toArray()).sort(byPosition);
      const rows = [];
      for (const i of items) {
        const sets = (await db.sets.where('itemId').equals(i.id).toArray()).sort(byPosition);
        rows.push([i.nameAsTyped, i.notes, sets.map((s) => [s.weight, s.reps, s.repsMin ?? null, s.repsMax ?? null, s.isWarmup, s.done])]);
      }
      out.push([w.name, w.notes, rows]);
    }
    return out;
  }

  /** Every block as [name, start, weeks, [weekday, template name]]. */
  async function blocks() {
    const names = new Map((await db.workouts.toArray()).map((w) => [w.id, w.name]));
    return (await db.blocks.toArray()).map((b) => [b.name, b.start, b.weeks, b.days.map((d) => [d.weekday, names.get(d.from)])]);
  }

  it('reads template sets with a range or blank weight, and block days by weekday', () => {
    const p = ok(parseCsv(PLAN));
    expect(p.errors).toEqual([]);
    expect(p.workouts.map((w) => [w.date, w.name, w.template])).toEqual([
      ['', 'Upper A', true],
      ['', 'Lower A', true],
    ]);
    expect(p.workouts[0].items[0].sets.map((s) => [s.weight, s.reps, s.repsMin, s.repsMax, s.isWarmup, s.done])).toEqual([
      [40, 6, undefined, undefined, true, false],
      [null, null, 8, 10, false, false],
    ]);
    expect(p.blocks).toEqual([
      {
        line: 6,
        name: 'Strength',
        start: '2026-11-30',
        weeks: 4,
        days: [
          { line: 6, weekday: 1, template: 'Upper A' },
          { line: 7, weekday: 4, template: 'Lower A' },
        ],
      },
    ]);
  });

  it('lists bad plan rows, and a logged row still needs its date', () => {
    const p = ok(
      parseCsv(
        [
          'row_type,date,workout,exercise,weight,reps,reps_max,block,block_start,block_weeks,weekday',
          ',,Upper A,Squat,100,5,,,,,',
          'template,,,Squat,,5,,,,,',
          'template,,Upper A,Squat,,10,8,,,,',
          'plan,,Upper A,Squat,,5,,,,,',
          'block,,Upper A,,,,,Strength,next week,4,Mon',
          'block,,Upper A,,,,,Strength,2026-11-30,60,Mon',
          'block,,Upper A,,,,,Strength,2026-11-30,4,Funday',
          'block,,,,,,,Rest,2026-11-30,2,',
        ].join('\n'),
      ),
    );
    expect(p.errors).toEqual([
      { line: 2, reason: 'Bad date' },
      { line: 3, reason: 'No template name' },
      { line: 4, reason: 'Bad reps_max' },
      { line: 5, reason: 'Row type "plan"' },
      { line: 6, reason: 'Bad block start' },
      { line: 7, reason: 'Bad block weeks' },
      { line: 8, reason: 'Bad weekday' },
    ]);
    // A block with no days: all rest
    expect(p.blocks).toMatchObject([{ name: 'Rest', days: [] }]);
  });

  it('imports templates and a block, which plans its workouts, and adds nothing the second time', async () => {
    const parsed = ok(parseCsv(PLAN));
    const outcome = await commitImport(await planImport(parsed.workouts, parsed.errors, parsed.blocks), new Map());
    expect(outcome).toMatchObject({ setsAdded: 0, templatesAdded: 2, templatesExisting: 0, blocksAdded: 1, blocksExisting: 0 });
    expect(await templates()).toEqual([
      ['Lower A', '', [['Squat', '', [[null, 5, null, null, false, false]]]]],
      [
        'Upper A',
        'Heavy day',
        [
          [
            'Bench press',
            'slow down',
            [
              [40, 6, null, null, true, false],
              [null, null, 8, 10, false, false],
            ],
          ],
          ['Row', '', [[null, 12, null, null, false, false]]],
        ],
      ],
    ]);
    expect(await blocks()).toEqual([
      [
        'Strength',
        '2026-11-30',
        4,
        [
          [1, 'Upper A'],
          [4, 'Lower A'],
        ],
      ],
    ]);
    const again = ok(parseCsv(PLAN));
    expect(await commitImport(await planImport(again.workouts, again.errors, again.blocks), new Map())).toMatchObject({
      templatesAdded: 0,
      templatesExisting: 2,
      blocksAdded: 0,
      blocksExisting: 1,
    });
    expect(await db.blocks.count()).toBe(1);
    expect(await db.workouts.filter((w) => !!w.saved).count()).toBe(2);
  });

  it('leaves out a block day whose template is nowhere, and writes nothing in a preview', async () => {
    const parsed = ok(parseCsv([PLAN.split('\n')[0], 'block,,Push,,,,,,,,,Strength,2026-11-30,4,Mon', 'block,,,,,,,,,,,Strength,2026-11-30,4,'].join('\n')));
    const plan = await planImport(parsed.workouts, parsed.errors, parsed.blocks);
    expect(plan.errors).toEqual([{ line: 2, reason: 'No template "Push"' }]);
    expect(plan.blocks).toMatchObject([{ name: 'Strength', days: [] }]);
    expect(await previewImport(plan, new Map())).toMatchObject({ blocksAdded: 1 });
    expect(await db.blocks.count()).toBe(0);
  });

  it('exports templates and blocks and imports them into an empty database the same', async () => {
    const parsed = ok(parseCsv(PLAN));
    await commitImport(await planImport(parsed.workouts, parsed.errors, parsed.blocks), new Map());
    const before = [await templates(), await blocks()];
    const csv = await buildCsv('kg');
    expect(csv.split('\n').filter((r) => r.includes(',block,') || r.startsWith('2026') || r.includes('template')).length).toBeGreaterThan(0);
    await Promise.all([db.workouts.clear(), db.items.clear(), db.sets.clear(), db.blocks.clear(), db.exercises.clear(), db.aliases.clear()]);
    const back = ok(parseCsv(csv));
    expect(back.errors).toEqual([]);
    await commitImport(await planImport(back.workouts, back.errors, back.blocks), new Map());
    expect([await templates(), await blocks()]).toEqual(before);
  });

  it('keeps archived templates and blocks archived through a file', async () => {
    const parsed = ok(parseCsv(PLAN));
    await commitImport(await planImport(parsed.workouts, parsed.errors, parsed.blocks), new Map());
    const lower = (await db.workouts.toArray()).find((w) => w.saved && w.name === 'Lower A')!;
    await archiveSaved(lower.id, true);
    await archiveBlock((await db.blocks.toArray())[0].id, true);
    const csv = await buildCsv('kg');
    await Promise.all([db.workouts.clear(), db.items.clear(), db.sets.clear(), db.blocks.clear(), db.exercises.clear(), db.aliases.clear()]);
    const back = ok(parseCsv(csv));
    expect(back.errors).toEqual([]);
    await commitImport(await planImport(back.workouts, back.errors, back.blocks), new Map());
    const saved = (await db.workouts.filter((w) => !!w.saved).toArray()).map((w) => [w.name, !!w.archived]).sort();
    expect(saved).toEqual([
      ['Lower A', true],
      ['Upper A', false],
    ]);
    expect(await db.blocks.toArray()).toMatchObject([{ name: 'Strength', start: '', archived: true }]);
  });

  it('reads a block with no start as inactive, and exports it the same', async () => {
    const parsed = ok(parseCsv([PLAN.split('\n').slice(0, 5).join('\n'), 'block,,Upper A,,,,,,,,,Someday,,3,Tue'].join('\n')));
    expect(parsed.errors).toEqual([]);
    expect(parsed.blocks).toMatchObject([{ name: 'Someday', start: '', weeks: 3 }]);
    expect(await commitImport(await planImport(parsed.workouts, parsed.errors, parsed.blocks), new Map())).toMatchObject({ blocksAdded: 1 });
    expect(await blocks()).toEqual([['Someday', '', 3, [[2, 'Upper A']]]]);
    expect(await db.workouts.filter((w) => !!w.blockId).count()).toBe(0);
    expect((await buildCsv('kg')).split('\n').at(-1)).toMatch(/^,Upper A,,,,,,,,,,,,,,block,,Someday,,3,Tue,\d{4}-.+Z,,$/);
  });

  it('keeps when templates and blocks were made, lists them newest first, and moves an existing one earlier', async () => {
    const csv = [
      'row_type,date,workout,exercise,weight,reps,block,block_weeks,weekday,created_at',
      'template,,Old,Squat,,5,,,,2025-12-05T09:05',
      'template,,New,Squat,,5,,,,2026-09-14T12:36',
      'block,,Old,,,,First,4,Mon,2025-12-05',
      'block,,New,,,,Second,4,Mon,',
    ].join('\n');
    const parsed = ok(parseCsv(csv));
    expect(parsed.errors).toEqual([]);
    await commitImport(await planImport(parsed.workouts, parsed.errors, parsed.blocks), new Map());
    const made = async () => Object.fromEntries([...(await db.workouts.toArray()), ...(await db.blocks.toArray())].map((r) => [r.name, r.createdAt]));
    expect(await made()).toMatchObject({ Old: new Date(2025, 11, 5, 9, 5).toISOString(), New: new Date(2026, 8, 14, 12, 36).toISOString(), First: new Date(2025, 11, 5, 12, 0).toISOString() });
    expect((await listSaved()).map((s) => s.workout.name)).toEqual(['New', 'Old']);

    // Exported and imported into an empty database: the same times, to the millisecond
    const before = await made();
    const out = await buildCsv('kg');
    await Promise.all([db.workouts.clear(), db.items.clear(), db.sets.clear(), db.blocks.clear()]);
    const back = ok(parseCsv(out));
    await commitImport(await planImport(back.workouts, back.errors, back.blocks), new Map());
    expect(await made()).toEqual(before);

    // Already here: an earlier date in the file moves it, a later one doesn't
    const again = ok(parseCsv(['row_type,date,workout,exercise,weight,reps,created_at', 'template,,New,Squat,,5,2026-01-01', 'template,,Old,Squat,,5,2026-01-01'].join('\n')));
    await commitImport(await planImport(again.workouts, again.errors), new Map());
    expect(await made()).toMatchObject({ New: new Date(2026, 0, 1, 12, 0).toISOString(), Old: before.Old });
  });

  it('refuses a bad created_at, and a logged workout made when the file says', async () => {
    const p = ok(parseCsv('date,exercise,weight,reps,created_at\n2026-11-20T18:05,Squat,100,5,yesterday\n2026-11-20T18:05,Squat,100,5,2026-11-20T07:05:09.123Z\n'));
    expect(p.errors).toEqual([{ line: 2, reason: 'Bad created_at' }]);
    await commitImport(await planImport(p.workouts, p.errors), new Map());
    expect((await db.workouts.toArray())[0]).toMatchObject({ createdAt: '2026-11-20T07:05:09.123Z', lastActivityAt: '2026-11-20T07:05:09.123Z' });
  });

  it('numbers a template name used twice, so both come back', async () => {
    for (const _ of [1, 2]) {
      const id = await newSaved();
      await updateWorkout(id, { name: 'Push' });
      await addItem(id, 'Squat');
    }
    const names = ok(parseCsv(await buildCsv('kg'))).workouts.map((w) => w.name);
    expect(names).toEqual(['Push', 'Push (2)']);
  });
});
