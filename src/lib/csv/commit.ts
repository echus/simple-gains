import { generateKeyBetween } from 'fractional-indexing';
import { ulid } from 'ulid';
import { isSample } from '../workouts/samples';
import { db } from '../db';
import { saveAlias } from '../exercises/aliases';
import { exerciseForName } from '../exercises/custom';
import { normalise } from '../exercises/normalise';
import type { Workout, WorkoutItem, WorkoutSet } from '../types';
import { saveBlock } from '../workouts/blocks';
import { defaultName, mondayOf } from '../workouts/dates';
import { byPosition } from '../workouts/order';
import type { ParsedWorkout } from './parse';
import type { ImportPlan, NameEntry } from './plan';

// Writing an import: aliases, custom exercises, workouts, items and sets, templates and blocks,
// all in one transaction - a failure part way writes nothing. A workout already here (same
// date, name and time) is joined, and its sets already here are skipped. A template or block
// already here (same name, and same start for a block) is left as it is. So a file imported
// twice adds nothing the second time (see SPEC "Duplicates").

/** The answers to the names asked about, by key: an exercise id, or 'own'. */
export type Picks = Map<string, string>;

export interface Outcome {
  workoutsAdded: number;
  workoutsJoined: number;
  setsAdded: number;
  duplicates: number; // sets already here, skipped
  templatesAdded: number;
  templatesExisting: number; // a template of the same name already here, left as it is
  blocksAdded: number;
  blocksExisting: number;
  lengthsAdded: number; // sessions already here with no length, given the file's end
}

class DryRun extends Error {
  constructor(readonly outcome: Outcome) {
    super('dry run');
  }
}

// Blocks too: saving one plans its workouts, and a preview must roll those back with the rest
const TABLES = [db.exercises, db.aliases, db.workouts, db.items, db.sets, db.blocks];

/** What `commitImport` would do, without writing anything: for the summary before Import. */
export async function previewImport(plan: ImportPlan, picks: Picks): Promise<Outcome> {
  try {
    await db.transaction('rw', TABLES, async () => {
      throw new DryRun(await write(plan, picks));
    });
  } catch (e) {
    if (e instanceof DryRun) return e.outcome;
    throw e;
  }
  throw new Error('unreachable');
}

export async function commitImport(plan: ImportPlan, picks: Picks): Promise<Outcome> {
  // An async callback that awaits: Dexie loses track of a promise handed straight back
  return db.transaction('rw', TABLES, async () => await write(plan, picks));
}

/** The exercise for a name, made or aliased as its plan says. */
async function exerciseFor(entry: NameEntry, picks: Picks): Promise<string> {
  const p = entry.plan;
  if (p.kind === 'exercise') {
    if (p.alias) await saveAlias(entry.name, p.exerciseId);
    return p.exerciseId;
  }
  if (p.kind === 'custom-id') {
    if (!(await db.exercises.get(p.exerciseId)))
      await db.exercises.add({
        id: p.exerciseId,
        displayName: entry.name,
        movement: null,
        equipment: null,
        grip: null,
        angle: null,
        primaryMuscles: [],
        assisted: false,
        isCustom: true,
      });
    return p.exerciseId;
  }
  if (p.kind === 'ask') {
    // Picked, or its own: saved as the name's alias, so it's not asked again
    const pick = picks.get(entry.key);
    const id = pick && pick !== 'own' ? pick : (await exerciseForName(entry.name)).id;
    await saveAlias(entry.name, id);
    return id;
  }
  return (await exerciseForName(entry.name)).id;
}

/** A template from the file, with its exercises and sets, none done. Returns its id. */
async function writeTemplate(pw: ParsedWorkout, idFor: Map<string, string>, created: Date): Promise<string> {
  const at = created.toISOString();
  const id = ulid(created.getTime());
  await db.workouts.add({ id, date: '', time: null, name: pw.name, notes: pw.notes, createdAt: at, updatedAt: at, lastActivityAt: at, planned: true, saved: true, ...(pw.archived && { archived: true }) });
  let itemPosition: string | null = null;
  for (const pi of pw.items) {
    itemPosition = generateKeyBetween(itemPosition, null);
    const itemId = ulid();
    await db.items.add({ id: itemId, workoutId: id, exerciseId: idFor.get(normalise(pi.name))!, nameAsTyped: pi.name, position: itemPosition, notes: pi.notes });
    let setPosition: string | null = null;
    for (const ps of pi.sets) {
      setPosition = generateKeyBetween(setPosition, null);
      await db.sets.add({
        id: ulid(),
        itemId,
        position: setPosition,
        weight: ps.weight,
        reps: ps.reps,
        ...(ps.repsMin !== undefined && { repsMin: ps.repsMin, repsMax: ps.repsMax }),
        ...(ps.seconds !== undefined && { seconds: ps.seconds, distance: ps.distance }),
        isWarmup: ps.isWarmup,
        done: false,
      });
    }
  }
  return id;
}

async function write(plan: ImportPlan, picks: Picks): Promise<Outcome> {
  const outcome: Outcome = { workoutsAdded: 0, workoutsJoined: 0, setsAdded: 0, duplicates: 0, templatesAdded: 0, templatesExisting: 0, blocksAdded: 0, blocksExisting: 0, lengthsAdded: 0 };
  const idFor = new Map<string, string>();
  for (const entry of plan.names) idFor.set(entry.key, await exerciseFor(entry, picks));

  // Templates by name: those already here are kept as they are, the oldest of a name first -
  // but take the file's creation date when it is earlier. With none in the file, they are made
  // a millisecond apart in the file's order, so they list in it
  const now = new Date();
  const templateId = new Map<string, string>();
  const saved = (await db.workouts.filter((w) => !!w.saved).toArray()).sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
  for (const w of saved) if (!templateId.has(w.name)) templateId.set(w.name, w.id);
  let order = 0;
  for (const pw of plan.workouts.filter((w) => w.template)) {
    const here = saved.find((w) => w.id === templateId.get(pw.name));
    if (here) {
      if (pw.createdAt && pw.createdAt < here.createdAt) await db.workouts.update(here.id, { createdAt: pw.createdAt });
      outcome.templatesExisting++;
    } else {
      templateId.set(pw.name, await writeTemplate(pw, idFor, pw.createdAt ? new Date(pw.createdAt) : new Date(now.getTime() + order++)));
      outcome.templatesAdded++;
    }
  }

  // Blocks by name and start: those already here are kept as they are
  const blocks = await db.blocks.toArray();
  for (const pb of plan.blocks) {
    const start = pb.start ? mondayOf(pb.start) : ''; // none: inactive
    const here = blocks.find((b) => b.name === pb.name && b.start === start);
    if (here) {
      if (pb.createdAt && pb.createdAt < here.createdAt) await db.blocks.update(here.id, { createdAt: pb.createdAt });
      outcome.blocksExisting++;
      continue;
    }
    // Saving plans its workouts from today, as a block saved in the app does
    const createdAt = pb.createdAt ?? new Date(now.getTime() + order++).toISOString();
    await saveBlock({ name: pb.name, start: pb.archived ? '' : start, weeks: pb.weeks, days: pb.days.map((d) => ({ weekday: d.weekday, from: templateId.get(d.template)! })), createdAt, archived: pb.archived }, now);
    outcome.blocksAdded++;
  }

  for (const pw of plan.workouts) {
    if (pw.template) continue;
    const name = pw.name || defaultName(pw.date);
    // Same date and name, and time when both have one: the same workout. Never a planned or
    // sample one - neither is a workout the user did
    const sameDay = (await db.workouts.where('date').equals(pw.date).toArray()).filter((w) => !w.planned && !isSample(w));
    let workout = sameDay.find((w) => w.name === name && (!w.time || !pw.time || w.time === pw.time));
    if (workout) {
      outcome.workoutsJoined++;
      // One with no length takes the file's end, so a file with ends fills in lengths
      if (pw.endedAt && workout.lastActivityAt <= workout.createdAt && pw.endedAt > workout.createdAt) {
        await db.workouts.update(workout.id, { lastActivityAt: pw.endedAt });
        outcome.lengthsAdded++;
      }
    } else {
      // Made when the file says, else at its start
      const start = pw.createdAt ? new Date(pw.createdAt) : new Date(`${pw.date}T${pw.time ?? '12:00'}`);
      const at = start.toISOString();
      // Its last change is the file's end, else its start - no length. Either way it has ended
      // unless the end is in the last two hours, so the app doesn't open into it
      const end = pw.endedAt && pw.endedAt > at ? pw.endedAt : at;
      workout = { id: ulid(start.getTime()), date: pw.date, time: pw.time, name, notes: pw.notes, createdAt: at, updatedAt: at, lastActivityAt: end };
      await db.workouts.add(workout as Workout);
      outcome.workoutsAdded++;
    }

    const items = (await db.items.where('workoutId').equals(workout.id).toArray()).sort(byPosition);
    const used = new Set<string>();
    let lastItem = items.at(-1)?.position ?? null;
    for (const pi of pw.items) {
      const exerciseId = idFor.get(normalise(pi.name))!;
      // The n-th time an exercise is in the file's workout meets its n-th time here
      let item: WorkoutItem | undefined = items.find((i) => i.exerciseId === exerciseId && !used.has(i.id));
      let sets: WorkoutSet[] = [];
      if (item) {
        used.add(item.id);
        sets = (await db.sets.where('itemId').equals(item.id).toArray()).sort(byPosition);
      } else {
        lastItem = generateKeyBetween(lastItem, null);
        item = { id: ulid(), workoutId: workout.id, exerciseId, nameAsTyped: pi.name, position: lastItem, notes: pi.notes };
        await db.items.add(item);
      }
      let lastSet = sets.at(-1)?.position ?? null;
      for (const [i, ps] of pi.sets.entries()) {
        const number = ps.setNumber ?? i + 1;
        if (number <= sets.length) {
          outcome.duplicates++;
          continue;
        }
        lastSet = generateKeyBetween(lastSet, null);
        await db.sets.add({
          id: ulid(),
          itemId: item.id,
          position: lastSet,
          weight: ps.weight,
          reps: ps.reps,
          ...(ps.seconds !== undefined && { seconds: ps.seconds, distance: ps.distance }),
          isWarmup: ps.isWarmup,
          done: ps.done,
        });
        outcome.setsAdded++;
      }
    }
  }
  return outcome;
}
