import { generateKeyBetween } from 'fractional-indexing';
import { ulid } from 'ulid';
import { db } from '../db';
import type { Block, Workout } from '../types';
import { addDays, defaultName, localDate, mondayOf } from './dates';
import { byPosition } from './order';

// Training blocks: a named run of weeks, the same each week - a template on some weekdays
// (see saved.ts). A block plans its workouts from today to its end; changing it plans them
// again, and planned workouts already started (or done) stay as they are. See SPEC "Blocks".

/** The block's last day: the Sunday of its last week. Only for a block with a start. */
export const blockEnd = (block: Pick<Block, 'start' | 'weeks'>) => addDays(block.start, block.weeks * 7 - 1);

/** Which week of the block a date is in, from 1 - or null outside it. */
export function blockWeek(block: Pick<Block, 'start' | 'weeks'>, date: string): number | null {
  if (!block.start || date < block.start || date > blockEnd(block)) return null;
  return Math.floor(Math.round((Date.parse(`${date}T12:00`) - Date.parse(`${block.start}T12:00`)) / 86_400_000) / 7) + 1;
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
 * Writes a copy of a workout's exercises and sets into another workout, in place: its exercises
 * with their notes, and its sets with their weight, reps (or range) and warm-ups, none done.
 * A set left with no reps takes the ones it was planned with.
 * Rows take ids from the copy and their place, so writing it again changes only what changed,
 * and what is no longer there goes.
 */
async function writeCopy(from: Workout, to: string): Promise<void> {
  const keepItems = new Set<string>();
  const keepSets = new Set<string>();
  let n = 0;
  for (const item of (await db.items.where('workoutId').equals(from.id).toArray()).sort(byPosition)) {
    if (!item.nameAsTyped) continue;
    const id = `${to}-${++n}`;
    keepItems.add(id);
    await db.items.put({ ...item, id, workoutId: to });
    let position: string | null = null;
    let m = 0;
    for (const { doneAt: _, repsPlanned, ...set } of (await db.sets.where('itemId').equals(item.id).toArray()).sort(byPosition)) {
      position = generateKeyBetween(position, null);
      const setId = `${id}-${++m}`;
      keepSets.add(setId);
      await db.sets.put({ ...set, reps: set.reps ?? repsPlanned ?? null, id: setId, itemId: id, position, done: false });
    }
  }
  const items = await db.items.where('workoutId').equals(to).toArray();
  const sets = await db.sets.where('itemId').anyOf(items.map((i) => i.id)).toArray();
  await db.sets.bulkDelete(sets.filter((s) => !keepSets.has(s.id)).map((s) => s.id));
  await db.items.bulkDelete(items.filter((i) => !keepItems.has(i.id)).map((i) => i.id));
}

/** Plans a copy of a template on a day, for a block. Not its note. */
async function planCopy(from: Workout, date: string, blockId: string, now: Date): Promise<void> {
  const at = now.toISOString();
  const workout: Workout = {
    id: planId(blockId, date, from.id),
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
  await writeCopy(from, workout.id);
}

/**
 * Plans a copy of a template for today, by hand rather than by a block. Returns its id. It
 * starts on its first change, as a block's copy does. Its name is the template's, or the day's
 */
export async function planFromSaved(savedId: string, now = new Date()): Promise<string> {
  return db.transaction('rw', [db.workouts, db.items, db.sets], async () => {
    const from = await db.workouts.get(savedId);
    if (!from?.saved) throw new Error(`No template ${savedId}`);
    const at = now.toISOString();
    const date = localDate(now);
    const workout: Workout = {
      id: ulid(now.getTime()),
      date,
      time: null,
      name: from.name.trim() || defaultName(date),
      notes: '',
      createdAt: at,
      updatedAt: at,
      lastActivityAt: at,
      planned: true,
      fromId: from.id,
    };
    await db.workouts.add(workout);
    await writeCopy(from, workout.id);
    return workout.id;
  });
}

/**
 * A session kept as a template, to start again: its name, exercises and sets, none done. The
 * session then counts as started from it. Returns the template's id.
 */
export async function saveAsSaved(sessionId: string, now = new Date()): Promise<string> {
  return db.transaction('rw', [db.workouts, db.items, db.sets], async () => {
    const session = await db.workouts.get(sessionId);
    if (!session || session.saved) throw new Error(`No session ${sessionId}`);
    const at = now.toISOString();
    const id = ulid(now.getTime());
    await db.workouts.add({ id, date: '', time: null, name: session.name, notes: '', createdAt: at, updatedAt: at, lastActivityAt: at, planned: true, saved: true });
    await writeCopy(session, id);
    await db.workouts.update(sessionId, { fromId: id });
    return id;
  });
}

/**
 * The template a session was started from takes the session's exercises and sets as its own, as
 * an edit in its editor would - its copies not started yet follow it.
 */
export async function updateSavedFrom(sessionId: string, savedId: string, now = new Date()): Promise<void> {
  await db.transaction('rw', [db.workouts, db.items, db.sets], async () => {
    const session = await db.workouts.get(sessionId);
    if (!session || !(await db.workouts.get(savedId))?.saved) return;
    await writeCopy(session, savedId);
    // A set aimed at a range keeps the range, not the reps done that day
    const items = await db.items.where('workoutId').equals(savedId).primaryKeys();
    for (const set of await db.sets.where('itemId').anyOf(items).toArray())
      if (set.repsMin != null && set.reps != null) await db.sets.update(set.id, { reps: null });
    await db.workouts.update(savedId, { updatedAt: now.toISOString() });
  });
  await refreshCopies(savedId, now);
}

/**
 * A template changed: its copies that blocks planned and that haven't started yet, from
 * today on, take its name, exercises and sets again. Started or done ones stay as they are.
 */
export async function refreshCopies(savedId: string, now = new Date()): Promise<void> {
  await db.transaction('rw', [db.workouts, db.items, db.sets], async () => {
    const saved = await db.workouts.get(savedId);
    if (!saved?.saved) return;
    const today = localDate(now);
    // A copy's id ends with the workout it repeats (see planId)
    const copies = await db.workouts.filter((w) => !!w.blockId && !!w.planned && w.date >= today && w.id.endsWith(`-${savedId}`)).toArray();
    for (const copy of copies) {
      if (copy.name !== saved.name) await db.workouts.update(copy.id, { name: saved.name });
      await writeCopy(saved, copy.id);
    }
  });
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
  // An inactive block (no start) wants nothing, so its planned workouts to come go
  if (block?.start) {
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
  for (const [id, { date, source }] of wanted) if (!have.has(id)) await planCopy(source, date, blockId, now);
}

/** A block that made way for another one: ended early (its new end), or made inactive. */
export interface MadeWay {
  name: string;
  end?: string;
}

/**
 * One block is active at a time. Each other block not over by today makes way for `block`: one
 * begun before it that runs into its weeks ends the Sunday before it starts, any other one to
 * come goes inactive. Each plans again from today. A block over already makes nothing move.
 */
async function makeWay(block: Block, now: Date): Promise<MadeWay[]> {
  const today = localDate(now);
  if (!block.start || blockEnd(block) < today) return [];
  const moved: MadeWay[] = [];
  for (const other of await db.blocks.toArray()) {
    if (other.id === block.id || other.archived || !other.start) continue;
    const end = blockEnd(other);
    if (end < today || (other.start < block.start && end < block.start)) continue;
    const next =
      other.start < block.start
        ? { ...other, weeks: Math.round((Date.parse(`${block.start}T12:00`) - Date.parse(`${other.start}T12:00`)) / (7 * 86_400_000)) }
        : { ...other, start: '' };
    await db.blocks.put(next);
    await replan(other.id, next, today, now);
    moved.push({ name: other.name, ...(next.start && { end: blockEnd(next) }) });
  }
  return moved;
}

/**
 * Saves a new or changed block, and plans its workouts again from today. Another block it
 * overlaps makes way (see makeWay). `createdAt` only from an import.
 */
export async function saveBlock(
  fields: Omit<Block, 'id' | 'createdAt'> & { id?: string; createdAt?: string },
  now = new Date(),
): Promise<{ id: string; moved: MadeWay[] }> {
  return db.transaction('rw', [db.blocks, db.workouts, db.items, db.sets], async () => {
    const block: Block = {
      id: fields.id ?? ulid(),
      name: fields.name.trim() || 'Block',
      start: fields.start ? mondayOf(fields.start) : '',
      weeks: Math.max(1, Math.min(52, Math.round(fields.weeks))),
      days: [...fields.days].sort((a, b) => a.weekday - b.weekday),
      createdAt: (fields.id && (await db.blocks.get(fields.id))?.createdAt) || fields.createdAt || now.toISOString(),
      ...(fields.archived && { archived: true }),
    };
    await db.blocks.put(block);
    await replan(block.id, block, localDate(now), now); // from today
    const moved = await makeWay(block, now);
    return { id: block.id, moved };
  });
}

/** Puts blocks back as they were - an undo - and plans each again from today. */
export async function putBlocksBack(blocks: Block[], now = new Date()): Promise<void> {
  await db.transaction('rw', [db.blocks, db.workouts, db.items, db.sets], async () => {
    for (const block of blocks) {
      await db.blocks.put(block);
      await replan(block.id, block, localDate(now), now);
    }
  });
}

/**
 * Blocks from before templates repeat a logged workout. Each such workout becomes a saved
 * one and the block repeats that, its planned workouts planned again. The template's id
 * comes from the logged one, so two devices that do this make the same rows.
 */
export async function adoptSources(now = new Date()): Promise<void> {
  await db.transaction('rw', [db.blocks, db.workouts, db.items, db.sets], async () => {
    for (const block of await db.blocks.toArray()) {
      let changed = false;
      const days: Block['days'] = [];
      for (const day of block.days) {
        const source = await db.workouts.get(day.from);
        if (!source || source.saved) {
          days.push(day);
          continue;
        }
        const id = `s${source.id}`;
        if (!(await db.workouts.get(id))) {
          const at = now.toISOString();
          await db.workouts.add({ id, date: '', time: null, name: source.name, notes: '', createdAt: at, updatedAt: at, lastActivityAt: at, planned: true, saved: true });
          await writeCopy(source, id);
        }
        days.push({ ...day, from: id });
        changed = true;
      }
      if (!changed) continue;
      const adopted = { ...block, days };
      await db.blocks.put(adopted);
      await replan(block.id, adopted, localDate(now), now);
    }
  });
}

/**
 * Deletes a template left with no name, note or exercise - as a new workout left empty goes.
 * Returns whether it did. As deleteSaved, so no block is left repeating nothing.
 */
export async function dropSavedIfEmpty(id: string, now = new Date()): Promise<boolean> {
  const workout = await db.workouts.get(id);
  if (!workout?.saved || workout.name.trim() || workout.notes.trim()) return false;
  if ((await db.items.where('workoutId').equals(id).count()) > 0) return false;
  await deleteSaved(id, now);
  return true;
}

/** Takes a template off every block that repeats it: they rest on its days, its copies to come gone. */
async function unschedule(id: string, now: Date): Promise<void> {
  for (const block of await db.blocks.toArray()) {
    if (!block.days.some((d) => d.from === id)) continue;
    const kept = { ...block, days: block.days.filter((d) => d.from !== id) };
    await db.blocks.put(kept);
    await replan(block.id, kept, localDate(now), now);
  }
}

/** Deletes a template. The blocks that repeat it rest on its days, their copies to come gone. */
export async function deleteSaved(id: string, now = new Date()): Promise<void> {
  await db.transaction('rw', [db.blocks, db.workouts, db.items, db.sets], async () => {
    await unschedule(id, now);
    await dropWorkouts([id]);
  });
}

/**
 * Puts a template away, or brings it back. Put away, it leaves the blocks that repeat it, as a
 * deleted one does. Returns those blocks as they were, so an undo can put it back on them -
 * brought back from Archived later, it's on no block until put on one again.
 */
export async function archiveSaved(id: string, archived: boolean, now = new Date(), restore: Block[] = []): Promise<Block[]> {
  return db.transaction('rw', [db.blocks, db.workouts, db.items, db.sets], async () => {
    const before = archived ? (await db.blocks.toArray()).filter((b) => b.days.some((d) => d.from === id)) : [];
    if (archived) await unschedule(id, now);
    await db.workouts.update(id, { archived, updatedAt: now.toISOString() });
    for (const block of restore) {
      await db.blocks.put(block);
      await replan(block.id, block, localDate(now), now);
    }
    return before;
  });
}

/**
 * Puts a block away, or brings it back. Put away, it plans nothing, as an inactive one - brought
 * back with `start` (an undo), it plans again from it, else it has no dates.
 */
export async function archiveBlock(id: string, archived: boolean, now = new Date(), start = ''): Promise<void> {
  await db.transaction('rw', [db.blocks, db.workouts, db.items, db.sets], async () => {
    const block = await db.blocks.get(id);
    if (!block) return;
    const next = { ...block, archived, start: archived ? '' : start };
    await db.blocks.put(next);
    if (archived || start) await replan(id, next, localDate(now), now);
    if (!archived) await makeWay(next, now);
  });
}

/** Deletes a block and its workouts still only planned. Workouts started or done stay. */
export async function deleteBlock(id: string, now = new Date()): Promise<void> {
  await db.transaction('rw', [db.blocks, db.workouts, db.items, db.sets], async () => {
    await replan(id, null, '', now); // missed ones too
    await db.blocks.delete(id);
  });
}
