import Papa from 'papaparse';
import { KG_PER_LB, METRES_IN, type DistanceUnit } from '../units';
import { parseTime } from '../workouts/sets';
import { COLUMNS, parseBool, parseCreatedAt, parseDate, parseNumber, parseWeekday, REQUIRED, ROW_TYPES, type Column, type RowType } from './columns';

// Reading a CSV file into workouts, templates and blocks, before anything is matched or written
// (see plan.ts). See SPEC "Grouping" for how rows become workouts, items and sets.

export interface ParsedSet {
  line: number; // in the file, the header being 1
  setNumber: number | null; // as in the file
  weight: number | null; // kg. Null for cardio, and in a template when blank
  reps: number | null;
  repsMin?: number; // a template's range to aim for - reps is null with it
  repsMax?: number;
  seconds?: number | null; // cardio only
  distance?: number | null; // metres
  isWarmup: boolean;
  done: boolean;
}

export interface ParsedItem {
  name: string;
  canonicalId: string; // '' when the file has none
  notes: string;
  sets: ParsedSet[];
}

export interface ParsedWorkout {
  date: string; // '' for a template
  time: string | null;
  name: string;
  notes: string;
  items: ParsedItem[];
  template?: boolean;
  archived?: boolean; // a template put away
  createdAt?: string; // ISO, from the file - else a workout's is its start, and a template's the import
  endedAt?: string; // ISO, from the file: a logged workout's last change
}

export interface ParsedBlock {
  line: number; // its first row
  name: string;
  start: string; // YYYY-MM-DD as in the file - saving moves it to its Monday. '' for an inactive block
  weeks: number;
  days: { line: number; weekday: number; template: string }[]; // the template by name
  createdAt?: string; // ISO, from the file
  archived?: boolean;
}

export interface RowError {
  line: number;
  reason: string;
}

export type Parsed =
  | { ok: true; workouts: ParsedWorkout[]; blocks: ParsedBlock[]; errors: RowError[]; rows: number }
  | { ok: false; message: string };

/** Notes from several rows, joined in row order with repeats dropped. */
function joinNotes(notes: string[]): string {
  return [...new Set(notes.map((n) => n.trim()).filter(Boolean))].join('\n');
}

export function parseCsv(text: string): Parsed {
  const result = Papa.parse<string[]>(text.replace(/^﻿/, ''), { skipEmptyLines: 'greedy', delimitersToGuess: [',', ';', '\t'] });
  const [header, ...rows] = result.data;
  if (!header) return { ok: false, message: 'The file is empty.' };

  // Column names without case; unknown ones ignored
  const at = new Map<Column, number>();
  header.forEach((h, i) => {
    const name = h.trim().toLowerCase() as Column;
    if (COLUMNS.includes(name) && !at.has(name)) at.set(name, i);
  });
  const missing = REQUIRED.filter((c) => !at.has(c));
  if (missing.length) {
    const names = missing.map((c) => `"${c}"`).join(', ');
    return { ok: false, message: `The file has no ${names} column${missing.length > 1 ? 's' : ''}.` };
  }
  const cell = (row: string[], c: Column) => (at.has(c) ? (row[at.get(c)!] ?? '') : '').trim();

  const errors: RowError[] = [];
  const workouts = new Map<string, ParsedWorkout & { workoutNotes: string[]; itemNotes: Map<ParsedItem, string[]> }>();
  const lastSet = new Map<ParsedItem, number>(); // the last set number seen for an item
  const blocks = new Map<string, ParsedBlock>();

  /** A block's row: one of its days, or a block with no days when weekday and workout are blank. */
  function blockRow(row: string[], line: number): RowError | undefined {
    const name = cell(row, 'block');
    if (!name) return { line, reason: 'No block name' };
    // No start: an inactive block
    const start = cell(row, 'block_start') ? parseDate(cell(row, 'block_start')) : { date: '', time: null };
    if (!start || start.time) return { line, reason: 'Bad block start' };
    const weeks = parseNumber(cell(row, 'block_weeks'));
    if (weeks === undefined || !Number.isInteger(weeks) || weeks < 1 || weeks > 52) return { line, reason: 'Bad block weeks' };
    const createdAt = parseCreatedAt(cell(row, 'created_at'));
    if (createdAt === undefined) return { line, reason: 'Bad created_at' };
    const template = cell(row, 'workout');
    const weekday = cell(row, 'weekday') || template ? parseWeekday(cell(row, 'weekday')) : null;
    if (weekday === undefined) return { line, reason: 'Bad weekday' };
    if (weekday !== null && !template) return { line, reason: 'No template' };
    const key = `${name}\u0000${start.date}`;
    const block = blocks.get(key) ?? { line, name, start: start.date, weeks, days: [] };
    blocks.set(key, block);
    if (createdAt && !block.createdAt) block.createdAt = createdAt;
    if (parseBool(cell(row, 'archived'), false)) block.archived = true;
    if (weekday !== null) block.days.push({ line, weekday, template });
  }

  rows.forEach((row, i) => {
    const line = i + 2;
    const typeText = cell(row, 'row_type').toLowerCase() || 'workout';
    if (!ROW_TYPES.includes(typeText as RowType)) return errors.push({ line, reason: `Row type "${cell(row, 'row_type')}"` });
    if (typeText === 'block') {
      const error = blockRow(row, line);
      return error && errors.push(error);
    }
    // A template's set: no day, and its weight and reps may be blank or a range
    const template = typeText === 'template';
    const when = template ? { date: '', time: null } : parseDate(cell(row, 'date'));
    if (!when) return errors.push({ line, reason: 'Bad date' });
    if (template && !cell(row, 'workout')) return errors.push({ line, reason: 'No template name' });
    const name = cell(row, 'exercise');
    if (!name) return errors.push({ line, reason: 'No exercise' });
    // Cardio has a time or a distance, and its weight and reps are blank
    const timeText = cell(row, 'time');
    const distanceText = cell(row, 'distance');
    const cardio = !cell(row, 'weight') && !cell(row, 'reps') && !!(timeText || distanceText);
    const weight = cardio || (template && !cell(row, 'weight')) ? null : parseNumber(cell(row, 'weight'));
    if (weight === undefined) return errors.push({ line, reason: 'Bad weight' });
    const reps = cardio || (template && !cell(row, 'reps')) ? null : parseNumber(cell(row, 'reps'));
    if (reps === undefined || (reps !== null && (reps < 0 || !Number.isInteger(reps)))) return errors.push({ line, reason: 'Bad reps' });
    // A range, in a template only: reps is its bottom
    const repsMax = template && cell(row, 'reps_max') ? parseNumber(cell(row, 'reps_max')) : null;
    if (repsMax === undefined || (repsMax !== null && (reps === null || !Number.isInteger(repsMax) || repsMax <= reps))) return errors.push({ line, reason: 'Bad reps_max' });
    const seconds = parseTime(timeText);
    if (seconds === undefined) return errors.push({ line, reason: 'Bad time' });
    const distance = distanceText ? parseNumber(distanceText) : null;
    if (distance === undefined || (distance !== null && distance < 0)) return errors.push({ line, reason: 'Bad distance' });
    const distanceUnit = (cell(row, 'distance_unit') || 'km').toLowerCase() as DistanceUnit;
    if (!Object.hasOwn(METRES_IN, distanceUnit)) return errors.push({ line, reason: `Distance unit "${cell(row, 'distance_unit')}"` });
    const unit = (cell(row, 'unit') || 'kg').toLowerCase();
    if (unit !== 'kg' && unit !== 'lb' && unit !== 'lbs') return errors.push({ line, reason: `Unit "${cell(row, 'unit')}"` });
    const isWarmup = parseBool(cell(row, 'is_warmup'), false);
    const done = parseBool(cell(row, 'done'), true);
    if (isWarmup === undefined || done === undefined) return errors.push({ line, reason: 'Bad true or false' });
    const createdAt = parseCreatedAt(cell(row, 'created_at'));
    if (createdAt === undefined) return errors.push({ line, reason: 'Bad created_at' });
    const endedAt = template ? null : parseCreatedAt(cell(row, 'ended_at'));
    if (endedAt === undefined) return errors.push({ line, reason: 'Bad ended_at' });
    const setText = cell(row, 'set');
    const setNumber = setText ? parseNumber(setText) : null;
    if (setNumber === undefined) return errors.push({ line, reason: 'Bad set number' });

    // Same date (with its time) and name: one workout. Same name: one template
    const workoutName = cell(row, 'workout');
    const key = template ? `template\u0000${workoutName}` : `${when.date} ${when.time ?? ''}\u0000${workoutName}`;
    let workout = workouts.get(key);
    if (!workout) {
      workout = { ...when, name: workoutName, notes: '', items: [], ...(template && { template }), workoutNotes: [], itemNotes: new Map() };
      workouts.set(key, workout);
    }
    workout.workoutNotes.push(cell(row, 'workout_notes'));
    if (createdAt && !workout.createdAt) workout.createdAt = createdAt;
    if (endedAt && !workout.endedAt) workout.endedAt = endedAt;
    if (template && parseBool(cell(row, 'archived'), false)) workout.archived = true;

    // Same exercise in a workout: one item, unless its set number doesn't rise - then the
    // exercise was in the workout twice
    const canonicalId = cell(row, 'canonical_id');
    let item = workout.items.findLast((it) => it.name.toLowerCase() === name.toLowerCase());
    if (item && setNumber !== null && (lastSet.get(item) ?? -Infinity) >= setNumber) item = undefined;
    if (!item) {
      item = { name, canonicalId, notes: '', sets: [] };
      workout.items.push(item);
      workout.itemNotes.set(item, []);
    }
    if (setNumber !== null) lastSet.set(item, setNumber);
    workout.itemNotes.get(item)!.push(cell(row, 'notes'));
    const kg = weight === null || unit === 'kg' ? weight : weight * KG_PER_LB;
    const metres = distance === null ? null : distance * METRES_IN[distanceUnit];
    const range = repsMax !== null && reps !== null && { reps: null, repsMin: reps, repsMax };
    item.sets.push({ line, setNumber, weight: kg, reps, ...range, ...(cardio && { seconds, distance: metres }), isWarmup, done: done && !template });
  });

  const out = [...workouts.values()].map(({ workoutNotes, itemNotes, ...w }) => ({
    ...w,
    notes: joinNotes(workoutNotes),
    items: w.items.map((it) => ({
      ...it,
      notes: joinNotes(itemNotes.get(it)!),
      // By set number, row order for blanks (a stable sort keeps it)
      sets: [...it.sets].sort((a, b) => (a.setNumber ?? Infinity) - (b.setNumber ?? Infinity)),
    })),
  }));
  return { ok: true, workouts: out, blocks: [...blocks.values()], errors: errors.sort((a, b) => a.line - b.line), rows: rows.length };
}
