import { generateKeyBetween } from 'fractional-indexing';
import { ulid } from 'ulid';
import { db } from '../db';
import type { Block, Workout } from '../types';
import { addDays, localDate, mondayOf } from './dates';
import { byPosition } from './order';
import { byNewest } from './workouts';

// Planned copies of earlier workouts: one on its own (planRepeat), or a block's - a named run of
// weeks, the same each week, a workout on some weekdays repeated from an earlier one. A block
// plans its workouts from today to its end; changing it plans them again, and planned workouts
// already started (or done) stay as they are. See SPEC "Planned workouts" and "Blocks".

/** The block's last day: the Sunday of its last week. */
export const blockEnd = (block: Pick<Block, 'start' | 'weeks'>) => addDays(block.start, block.weeks * 7 - 1);

/** Which week of the block a date is in, from 1 - or null outside it. */
export function blockWeek(block: Pick<Block, 'start' | 'weeks'>, date: string): number | null {
  if (date < block.start || date > blockEnd(block)) return null;
  return Math.floor(Math.round((Date.parse(`${date}T12:00`) - Date.parse(`${block.start}T12:00`)) / 86_400_000) / 7) + 1;
}

/** The workouts to repeat: the latest of each name, newest first. Planned ones aren't. */
export async function workoutsToRepeat(): Promise<Workout[]> {
  const all = (await db.workouts.toArray()).filter((w) => !w.planned).sort(byNewest);
  const seen = new Set<string>();
  return all.filter((w) => !seen.has(w.name) && seen.add(w.name));
}

/** Deletes planned workouts with their exercises and sets. */
async function dropWorkouts(ids: string[]): Promise<void> {
  const items = await db.items.where('workoutId').anyOf(ids).toArray();
  await db.sets.where('itemId').anyOf(items.map((i) => i.id)).delete();
  await db.items.bulkDelete(items.map((i) => i.id));
  await db.workouts.bulkDelete(ids);
}

/**
 * A planned copy's id: from the block, the day and the workout it repeats. Two devices that
 * plan the same day the same way make the same rows, which sync makes one. A day changed to
 * another workout gets a new id, so it can't overwrite one another device has started
 */
const planId = (blockId: string, date: string, fromId: string) => `${blockId}-${date}-${fromId}`;

/**
 * Plans a copy of an earlier workout on a day: its name, its exercises with their notes, and its
 * sets with their weight, reps and warm-ups, none done. Not its own note - that was about its day.
 */
async function planCopy(from: Workout, date: string, id: string, blockId: string | undefined, now: Date): Promise<void> {
  const at = now.toISOString();
  const workout: Workout = {
    id,
    date,
    time: null,
    name: from.name,
    notes: '',
    createdAt: at,
    updatedAt: at,
    lastActivityAt: at,
    planned: true,
    ...(blockId && { blockId }),
  };
  await db.workouts.add(workout);
  let n = 0;
  for (const item of (await db.items.where('workoutId').equals(from.id).toArray()).sort(byPosition)) {
    if (!item.nameAsTyped) continue;
    const id = `${workout.id}-${++n}`;
    await db.items.add({ ...item, id, workoutId: workout.id });
    let position: string | null = null;
    let m = 0;
    for (const set of (await db.sets.where('itemId').equals(item.id).toArray()).sort(byPosition)) {
      position = generateKeyBetween(position, null);
      await db.sets.add({ ...set, id: `${id}-${++m}`, itemId: id, position, done: false });
    }
  }
}

/**
 * Brings a block's planned workouts from `from` on in line with it (none: deleted). Only what
 * changed is written: a planned workout the block still wants stays as it is, as another
 * device may have started it meanwhile. Workouts started or done are never touched, and a day
 * that has one gets no plan.
 */
async function replan(blockId: string, block: Block | null, from: string, now: Date): Promise<void> {
  const own = (await db.workouts.toArray()).filter((w) => w.blockId === blockId);
  const doneDays = new Set(own.filter((w) => !w.planned).map((w) => w.date));
  const wanted = new Map<string, { date: string; source: Workout }>();
  if (block) {
    const sources = new Map((await db.workouts.bulkGet(block.days.map((d) => d.from))).filter((w) => !!w).map((w) => [w.id, w]));
    for (let week = 0; week < block.weeks; week++)
      for (const day of block.days) {
        const date = addDays(block.start, week * 7 + day.weekday - 1);
        const source = sources.get(day.from);
        if (date >= from && source && !doneDays.has(date)) wanted.set(planId(blockId, date, source.id), { date, source });
      }
  }
  await dropWorkouts(own.filter((w) => w.planned && w.date >= from && !wanted.has(w.id)).map((w) => w.id));
  const have = new Set(own.map((w) => w.id));
  for (const [id, { date, source }] of wanted) if (!have.has(id)) await planCopy(source, date, id, blockId, now);
}

/** Plans a copy of an earlier workout on a day, on its own. Returns the new workout's id. */
export async function planRepeat(fromId: string, date: string, now = new Date()): Promise<string> {
  return db.transaction('rw', [db.workouts, db.items, db.sets], async () => {
    const from = await db.workouts.get(fromId);
    if (!from) throw new Error(`No workout ${fromId}`);
    const id = ulid(now.getTime());
    await planCopy(from, date, id, undefined, now);
    return id;
  });
}

/** Saves a new or changed block, and plans its workouts again from today. */
export async function saveBlock(fields: Omit<Block, 'id' | 'createdAt'> & { id?: string }, now = new Date()): Promise<string> {
  return db.transaction('rw', [db.blocks, db.workouts, db.items, db.sets], async () => {
    const block: Block = {
      id: fields.id ?? ulid(),
      name: fields.name.trim() || 'Block',
      start: mondayOf(fields.start),
      weeks: Math.max(1, Math.min(52, Math.round(fields.weeks))),
      days: [...fields.days].sort((a, b) => a.weekday - b.weekday),
      createdAt: (fields.id && (await db.blocks.get(fields.id))?.createdAt) || now.toISOString(),
    };
    await db.blocks.put(block);
    await replan(block.id, block, localDate(now), now); // from today
    return block.id;
  });
}

/** Deletes a block and its workouts still only planned. Workouts started or done stay. */
export async function deleteBlock(id: string, now = new Date()): Promise<void> {
  await db.transaction('rw', [db.blocks, db.workouts, db.items, db.sets], async () => {
    await replan(id, null, '', now); // missed ones too
    await db.blocks.delete(id);
  });
}
