import type { Table as DexieTable } from 'dexie';
import { db } from '../db';
import type { Workout, WorkoutItem, WorkoutSet } from '../types';
import { markActivity } from './workouts';

// Undo and redo for the open workout, as in Dumb Tasks: each step remembers how the rows it
// touched looked before and after, and undo or redo writes back only the fields it changed. A
// change made since to another field of the same row stays.
//
// A step is found by reading the whole workout (its row, exercises and sets) before and after
// the change - a workout is a few dozen rows, and no action has to list what it touches.

type Table = 'workouts' | 'items' | 'sets';
type Row = Workout | WorkoutItem | WorkoutSet;

interface RowChange {
  table: Table;
  id: string;
  before: Row | undefined; // undefined: the row didn't exist yet
  after: Row | undefined; // undefined: the row was deleted
  fields: string[]; // the fields that differ, or every field for a row made or deleted
}

interface Step {
  changes: RowChange[];
  typing: string | null; // the field typed in: key presses in one visit to it add to one step
  visit: number; // which visit to a field it was typed in (see endTyping)
}

const LIMIT = 100;
const undoStack: Step[] = [];
const redoStack: Step[] = [];
// Counts visits to fields: each focus starts a new one, so the next key press starts a new
// step. A key press takes the visit it was typed in, not the one current when its write
// finishes - a quick move to the next field mustn't split what was typed before it
let visit = 0;
let applying = false; // undo or redo is letting go of the focused field

export const history = $state({ canUndo: false, canRedo: false });

// Change with every edit of a workout, so on their own they aren't a change to undo. Nor are the
// reps planned: what a set was planned with stays so, whatever is typed or undone
const IGNORED = new Set(['updatedAt', 'lastActivityAt', 'repsPlanned']);

// When the session was, not something done in it: a start put right isn't activity, so a paused
// session stays paused on its last change
const TIMES = new Set(['createdAt', 'time', 'endedAt']);
const isActivity = (c: RowChange) => c.table !== 'workouts' || c.fields.some((f) => !TIMES.has(f));

function refresh() {
  history.canUndo = undoStack.length > 0;
  history.canRedo = redoStack.length > 0;
}

/** Forgets every step: the history belongs to the workout on screen. */
export function clearHistory() {
  undoStack.length = 0;
  redoStack.length = 0;
  visit++;
  refresh();
}

/** Ends the typing step: call when a field gets focus, so each visit to a field is one step. */
export function endTyping() {
  visit++;
}

async function snapshot(workoutId: string): Promise<Map<string, { table: Table; row: Row }>> {
  const rows = new Map<string, { table: Table; row: Row }>();
  const workout = await db.workouts.get(workoutId);
  if (workout) rows.set(`workouts:${workout.id}`, { table: 'workouts', row: workout });
  const items = await db.items.where('workoutId').equals(workoutId).toArray();
  for (const row of items) rows.set(`items:${row.id}`, { table: 'items', row });
  const sets = await db.sets.where('itemId').anyOf(items.map((i) => i.id)).toArray();
  for (const row of sets) rows.set(`sets:${row.id}`, { table: 'sets', row });
  return rows;
}

function changedFields(before: Row | undefined, after: Row | undefined): string[] {
  if (!before || !after) return before === after ? [] : Object.keys((before ?? after)!);
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  // Once a session has ended, its last activity is its end, which only changes by hand
  const ended = 'endedAt' in before || 'endedAt' in after;
  return [...keys].filter(
    (k) => (!IGNORED.has(k) || (ended && k === 'lastActivityAt')) && JSON.stringify(before[k as keyof Row]) !== JSON.stringify(after[k as keyof Row]),
  );
}

function diff(
  before: Map<string, { table: Table; row: Row }>,
  after: Map<string, { table: Table; row: Row }>,
): RowChange[] {
  const changes: RowChange[] = [];
  for (const key of new Set([...before.keys(), ...after.keys()])) {
    const was = before.get(key);
    const now = after.get(key);
    const table = (was ?? now)!.table;
    const fields = changedFields(was?.row, now?.row);
    if (fields.length) changes.push({ table, id: (was ?? now)!.row.id, before: was?.row, after: now?.row, fields });
  }
  return changes;
}

/**
 * Runs a change to a workout and records it as one undo step. `typing` names the field being
 * typed in (e.g. "sets:<id>:weight"): key presses in it join the step before, until endTyping.
 * The action runs inside a database transaction, so it may only wait on the database.
 */
export function edit<T>(workoutId: string, action: () => Promise<T>, typing: string | null = null): Promise<T> {
  const typedIn = visit;
  editsAsked++;
  return inTurn(async () => {
    // All in one transaction, so a change made meanwhile in another tab isn't taken for this one
    const { result, changes } = await db.transaction(
      'rw',
      [db.workouts, db.items, db.sets, db.exercises, db.aliases],
      async () => {
        const before = await snapshot(workoutId);
        const result = await action();
        const changes = diff(before, await snapshot(workoutId));
        if (changes.some(isActivity)) await markActivity(workoutId); // the workout's last activity, while it hasn't ended
        return { result, changes };
      },
    );
    if (changes.length) push({ changes, typing, visit: typedIn });
    return result;
  });
}

// Edits, undo and redo run one after another: an undo pressed while a key press is still being
// written waits for it, so it undoes that key press, and the two stacks stay true to the data
let turn: Promise<unknown> = Promise.resolve();
function inTurn<T>(fn: () => Promise<T>): Promise<T> {
  const next = turn.then(fn, fn);
  turn = next.catch(() => {});
  return next;
}

// Edits asked for so far, counted as they're asked - not once written, which may be after the
// screen has gone
let editsAsked = 0;
export const editCount = () => editsAsked;

/** Runs once the edits on their way are written - as a screen is left, say. */
export const afterEdits = <T>(fn: () => Promise<T>): Promise<T> => inTurn(fn);

function push(step: Step) {
  const top = undoStack.at(-1);
  if (step.typing && top?.typing === step.typing && top.visit === step.visit && !redoStack.length) {
    joinInto(top, step);
    if (!top.changes.length) undoStack.pop(); // typed back to how it was
  } else {
    undoStack.push(step);
    if (undoStack.length > LIMIT) undoStack.shift();
  }
  redoStack.length = 0;
  refresh();
}

/** Adds a later step's changes to an earlier one: the earlier before, the later after. */
function joinInto(top: Step, step: Step) {
  for (const c of step.changes) {
    const same = top.changes.find((t) => t.table === c.table && t.id === c.id);
    if (!same) top.changes.push(c);
    else {
      same.after = c.after;
      same.fields = changedFields(same.before, same.after);
    }
  }
  top.changes = top.changes.filter((c) => c.fields.length);
}

async function apply(changes: RowChange[], to: 'before' | 'after') {
  await db.transaction('rw', db.workouts, db.items, db.sets, async () => {
    for (const c of changes) {
      const table = db[c.table] as unknown as DexieTable<Row, string>;
      const target = c[to];
      const current = await table.get(c.id);
      if (!target) await table.delete(c.id);
      else if (!current) await table.put(target);
      else await table.update(c.id, Object.fromEntries(c.fields.map((f) => [f, target[f as keyof Row]])));
    }
  });
}

/**
 * A field with focus shows what was typed: let it go, so it shows the undone value. A field
 * that saves when it's left (the exercise name) checks isLeavingForUndo and drops its edit.
 */
function leaveField() {
  if (typeof document === 'undefined' || !(document.activeElement instanceof HTMLElement)) return;
  applying = true;
  try {
    document.activeElement.blur();
  } finally {
    applying = false;
  }
}

/** True while undo or redo takes focus from a field: its unsaved edit goes, not saved. */
export function isLeavingForUndo(): boolean {
  return applying;
}

export const undo = () => step(undoStack, redoStack, 'before');
export const redo = () => step(redoStack, undoStack, 'after');

/** Takes the top step off one stack, writes it back, and puts it on the other. */
function step(from: Step[], to: Step[], side: 'before' | 'after'): Promise<void> {
  leaveField();
  return inTurn(async () => {
    const step = from.pop();
    if (!step) return;
    visit++;
    try {
      await apply(step.changes, side);
      to.push(step);
    } catch (e) {
      from.push(step); // nothing was written: the step stays where it was
      console.error(e);
    } finally {
      refresh();
    }
  });
}
