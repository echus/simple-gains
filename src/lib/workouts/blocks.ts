import { generateKeyBetween } from 'fractional-indexing';
import { ulid } from 'ulid';
import { db } from '../db';
import type { Block, Workout } from '../types';
import { localDate } from './dates';
import { byPosition } from './order';

// Training blocks: a named run of weeks, the same each week - a workout on some weekdays,
// repeated from an earlier one. A block plans its workouts from today to its end; changing it
// plans them again, and planned workouts already started (or done) stay as they are. See SPEC
// "Blocks".

const DAY = 24 * 60 * 60 * 1000;

/** A date some days on: "2026-12-07" + 3 → "2026-12-10". */
export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T12:00`);
  d.setDate(d.getDate() + days);
  return localDate(d);
}

/** The Monday of a date's week. */
export function mondayOf(date: string): string {
  const weekday = (new Date(`${date}T12:00`).getDay() + 6) % 7; // 0 Monday
  return addDays(date, -weekday);
}

/** The block's last day: the Sunday of its last week. */
export const blockEnd = (block: Pick<Block, 'start' | 'weeks'>) => addDays(block.start, block.weeks * 7 - 1);

/** Which week of the block a date is in, from 1 - or null outside it. */
export function blockWeek(block: Pick<Block, 'start' | 'weeks'>, date: string): number | null {
  if (date < block.start || date > blockEnd(block)) return null;
  return Math.floor(Math.round((Date.parse(`${date}T12:00`) - Date.parse(`${block.start}T12:00`)) / DAY) / 7) + 1;
}

/** The workouts a block repeats: the latest of each name, newest first. Planned ones aren't. */
export async function workoutsToRepeat(): Promise<Workout[]> {
  const all = (await db.workouts.toArray()).filter((w) => !w.planned);
  all.sort((a, b) => (`${a.date} ${a.time ?? ''}` < `${b.date} ${b.time ?? ''}` ? 1 : -1));
  const seen = new Set<string>();
  return all.filter((w) => !seen.has(w.name) && seen.add(w.name));
}

/** Deletes a block's workouts that are still only planned: from `from` on. */
async function dropPlanned(blockId: string, from: string): Promise<void> {
  const planned = (await db.workouts.toArray()).filter((w) => w.blockId === blockId && w.planned && w.date >= from);
  const items = await db.items.where('workoutId').anyOf(planned.map((w) => w.id)).toArray();
  await db.sets.where('itemId').anyOf(items.map((i) => i.id)).delete();
  await db.items.bulkDelete(items.map((i) => i.id));
  await db.workouts.bulkDelete(planned.map((w) => w.id));
}

/**
 * Plans a copy of an earlier workout on a day, for a block: its name, its exercises with their
 * notes, and its sets with their weight, reps and warm-ups, none done. Not its own note - that
 * was about its day. Its ids come from the block and the day, so two devices that save the
 * same block plan the same rows, which sync makes one
 */
async function planCopy(from: Workout, date: string, blockId: string, now: Date): Promise<void> {
  const at = now.toISOString();
  const workout: Workout = {
    id: `${blockId}-${date}`,
    date,
    time: null,
    name: from.name,
    notes: '',
    createdAt: at,
    updatedAt: at,
    lastActivityAt: at,
    planned: true,
    blockId,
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

/** Plans a block's workouts from today to its end, where none of the block's is yet. */
async function planBlock(block: Block, now: Date): Promise<void> {
  const today = localDate(now);
  const sources = new Map((await db.workouts.bulkGet(block.days.map((d) => d.from))).filter((w) => !!w).map((w) => [w.id, w]));
  const taken = new Set((await db.workouts.toArray()).filter((w) => w.blockId === block.id).map((w) => w.date));
  for (let week = 0; week < block.weeks; week++)
    for (const day of block.days) {
      const date = addDays(block.start, week * 7 + day.weekday - 1);
      const from = sources.get(day.from);
      if (date >= today && from && !taken.has(date)) await planCopy(from, date, block.id, now);
    }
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
    await dropPlanned(block.id, localDate(now));
    await planBlock(block, now);
    return block.id;
  });
}

/** Deletes a block and its workouts still only planned. Workouts started or done stay. */
export async function deleteBlock(id: string): Promise<void> {
  await db.transaction('rw', [db.blocks, db.workouts, db.items, db.sets], async () => {
    await dropPlanned(id, '0000-00-00');
    await db.blocks.delete(id);
  });
}
