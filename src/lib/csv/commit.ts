import { generateKeyBetween } from 'fractional-indexing';
import { ulid } from 'ulid';
import { isSample } from '../workouts/samples';
import { db } from '../db';
import { saveAlias } from '../exercises/aliases';
import { exerciseForName } from '../exercises/custom';
import { normalise } from '../exercises/normalise';
import type { Workout, WorkoutItem, WorkoutSet } from '../types';
import { defaultName } from '../workouts/dates';
import { byPosition } from '../workouts/order';
import type { ImportPlan, NameEntry } from './plan';

// Writing an import: aliases, custom exercises, workouts, items and sets, all in one transaction
// - a failure part way writes nothing. A workout already here (same date, name and time) is
// joined, and its sets already here are skipped, so a file imported twice adds nothing the
// second time (see SPEC "Duplicates").

/** The answers to the names asked about, by key: an exercise id, or 'own'. */
export type Picks = Map<string, string>;

export interface Outcome {
  workoutsAdded: number;
  workoutsJoined: number;
  setsAdded: number;
  duplicates: number; // sets already here, skipped
}

class DryRun extends Error {
  constructor(readonly outcome: Outcome) {
    super('dry run');
  }
}

const TABLES = [db.exercises, db.aliases, db.workouts, db.items, db.sets];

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

async function write(plan: ImportPlan, picks: Picks): Promise<Outcome> {
  const outcome: Outcome = { workoutsAdded: 0, workoutsJoined: 0, setsAdded: 0, duplicates: 0 };
  const idFor = new Map<string, string>();
  for (const entry of plan.names) idFor.set(entry.key, await exerciseFor(entry, picks));

  for (const pw of plan.workouts) {
    const name = pw.name || defaultName(pw.date);
    // Same date and name, and time when both have one: the same workout. Never a planned or
    // sample one - neither is a workout the user did
    const sameDay = (await db.workouts.where('date').equals(pw.date).toArray()).filter((w) => !w.planned && !isSample(w));
    let workout = sameDay.find((w) => w.name === name && (!w.time || !pw.time || w.time === pw.time));
    if (workout) outcome.workoutsJoined++;
    else {
      const start = new Date(`${pw.date}T${pw.time ?? '12:00'}`);
      const at = start.toISOString();
      // Ended: its last change is its start, so the app never opens into it
      workout = { id: ulid(start.getTime()), date: pw.date, time: pw.time, name, notes: pw.notes, createdAt: at, updatedAt: at, lastActivityAt: at };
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
