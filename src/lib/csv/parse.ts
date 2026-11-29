import Papa from 'papaparse';
import { KG_PER_LB, METRES_PER_MILE } from '../units';
import { parseTime } from '../workouts/sets';
import { COLUMNS, parseBool, parseDate, parseNumber, REQUIRED, type Column } from './columns';

// Reading a CSV file into workouts, before anything is matched or written (see plan.ts). See
// SPEC "Grouping" for how rows become workouts, items and sets.

export interface ParsedSet {
  line: number; // in the file, the header being 1
  setNumber: number | null; // as in the file
  weight: number | null; // kg. Null for cardio
  reps: number | null;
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
  date: string;
  time: string | null;
  name: string;
  notes: string;
  items: ParsedItem[];
}

export interface RowError {
  line: number;
  reason: string;
}

export type Parsed =
  | { ok: true; workouts: ParsedWorkout[]; errors: RowError[]; rows: number }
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

  rows.forEach((row, i) => {
    const line = i + 2;
    const when = parseDate(cell(row, 'date'));
    if (!when) return errors.push({ line, reason: 'Bad date' });
    const name = cell(row, 'exercise');
    if (!name) return errors.push({ line, reason: 'No exercise' });
    // Cardio has a time or a distance, and its weight and reps are blank
    const timeText = cell(row, 'time');
    const distanceText = cell(row, 'distance');
    const cardio = !cell(row, 'weight') && !cell(row, 'reps') && !!(timeText || distanceText);
    const weight = cardio ? null : parseNumber(cell(row, 'weight'));
    if (weight === undefined) return errors.push({ line, reason: 'Bad weight' });
    const reps = cardio ? null : parseNumber(cell(row, 'reps'));
    if (reps === undefined || (reps !== null && (reps < 0 || !Number.isInteger(reps)))) return errors.push({ line, reason: 'Bad reps' });
    const seconds = parseTime(timeText);
    if (seconds === undefined) return errors.push({ line, reason: 'Bad time' });
    const distance = distanceText ? parseNumber(distanceText) : null;
    if (distance === undefined || (distance !== null && distance < 0)) return errors.push({ line, reason: 'Bad distance' });
    const distanceUnit = (cell(row, 'distance_unit') || 'km').toLowerCase();
    if (distanceUnit !== 'km' && distanceUnit !== 'mi') return errors.push({ line, reason: `Distance unit "${cell(row, 'distance_unit')}"` });
    const unit = (cell(row, 'unit') || 'kg').toLowerCase();
    if (unit !== 'kg' && unit !== 'lb' && unit !== 'lbs') return errors.push({ line, reason: `Unit "${cell(row, 'unit')}"` });
    const isWarmup = parseBool(cell(row, 'is_warmup'), false);
    const done = parseBool(cell(row, 'done'), true);
    if (isWarmup === undefined || done === undefined) return errors.push({ line, reason: 'Bad true or false' });
    const setText = cell(row, 'set');
    const setNumber = setText ? parseNumber(setText) : null;
    if (setNumber === undefined) return errors.push({ line, reason: 'Bad set number' });

    // Same date (with its time) and name: one workout
    const workoutName = cell(row, 'workout');
    const key = `${when.date} ${when.time ?? ''}\u0000${workoutName}`;
    let workout = workouts.get(key);
    if (!workout) {
      workout = { ...when, name: workoutName, notes: '', items: [], workoutNotes: [], itemNotes: new Map() };
      workouts.set(key, workout);
    }
    workout.workoutNotes.push(cell(row, 'workout_notes'));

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
    const metres = distance === null ? null : distance * (distanceUnit === 'km' ? 1000 : METRES_PER_MILE);
    item.sets.push({ line, setNumber, weight: kg, reps, ...(cardio && { seconds, distance: metres }), isWarmup, done });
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
  return { ok: true, workouts: out, errors, rows: rows.length };
}
