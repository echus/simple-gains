import Papa from 'papaparse';
import { db } from '../db';
import type { Unit, Workout } from '../types';
import { distanceUnitOf } from '../exercises/region';
import { distanceShown, toShown } from '../units';
import { adoptSources } from '../workouts/blocks';
import { localDate } from '../workouts/dates';
import { byPosition } from '../workouts/order';
import { byNewest } from '../workouts/workouts';
import { clockTime, formatNumber } from '../workouts/sets';
import { COLUMNS, WEEKDAYS, type Column } from './columns';

// Every workout, template and block as one CSV file, one row per set, and one per block day
// (see SPEC "Export").

type Row = Partial<Record<Column, string>>;

/**
 * The CSV text, weights in `unit` and distances in its km or miles. Unnamed exercises are left
 * out, and so are a logged workout's sets with neither a weight and reps nor a time or
 * distance. A template keeps every set, as it is the plan.
 */
export async function buildCsv(unit: Unit): Promise<string> {
  // Blocks from before templates repeat a logged workout: made templates first, as opening Plan does
  await adoptSources();
  const rows: Row[] = [];
  await db.transaction('r', db.workouts, db.items, db.sets, db.blocks, async () => {
    const all = await db.workouts.toArray();

    /** One workout's or template's rows. */
    async function rowsOf(w: Workout, template: boolean, name: string) {
      const items = (await db.items.where('workoutId').equals(w.id).toArray()).sort(byPosition);
      let firstOfWorkout = true;
      for (const item of items) {
        if (!item.nameAsTyped) continue;
        const sets = (await db.sets.where('itemId').equals(item.id).toArray()).sort(byPosition);
        let firstOfItem = true;
        const distanceUnit = distanceUnitOf(item.exerciseId, unit);
        sets.forEach((s, i) => {
          const lift = s.weight !== null && s.reps !== null;
          const cardio = s.seconds != null || s.distance != null;
          if (!template && !lift && !cardio) return;
          const range = s.reps == null && s.repsMin != null;
          rows.push({
            date: template ? '' : w.time ? `${w.date}T${w.time}` : w.date,
            workout: name,
            exercise: item.nameAsTyped,
            canonical_id: item.exerciseId,
            set: String(i + 1),
            weight: formatNumber(toShown(s.weight, unit)),
            unit,
            reps: formatNumber(range ? s.repsMin! : s.reps),
            is_warmup: String(s.isWarmup),
            notes: firstOfItem ? item.notes : '',
            done: template ? '' : String(s.done),
            workout_notes: firstOfWorkout ? w.notes : '',
            time: clockTime(s.seconds),
            distance: formatNumber(distanceShown(s.distance, distanceUnit)),
            distance_unit: s.distance == null ? '' : distanceUnit,
            created_at: w.createdAt,
            // Only with a length: one that ended at its start has none to keep
            ended_at: !template && w.lastActivityAt > w.createdAt ? w.lastActivityAt : '',
            ...(template && { row_type: 'template' }),
            ...(template && w.archived && { archived: 'true' }),
            ...(range && { reps_max: formatNumber(s.repsMax!) }),
          });
          firstOfItem = false;
          firstOfWorkout = false;
        });
      }
    }

    // Oldest first. Not planned ones: they haven't been done, and a block plans its own again
    for (const w of all.filter((w) => !w.planned).sort((a, b) => byNewest(b, a))) await rowsOf(w, false, w.name);

    // Templates by name. A name is one template in the file, so a name used twice gets a number
    const names = new Map<string, string>();
    const used = new Set<string>();
    for (const w of all.filter((w) => w.saved).sort((a, b) => (a.name || 'Template').localeCompare(b.name || 'Template') || (a.createdAt < b.createdAt ? -1 : 1))) {
      const base = w.name.trim() || 'Template';
      let name = base;
      for (let n = 2; used.has(name); n++) name = `${base} (${n})`;
      used.add(name);
      names.set(w.id, name);
      await rowsOf(w, true, name);
    }

    // Blocks by start: a row for each day, or one with no day for a block of rest
    for (const b of (await db.blocks.toArray()).sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0))) {
      const block = { row_type: 'block', block: b.name, block_start: b.start, block_weeks: String(b.weeks), created_at: b.createdAt, ...(b.archived && { archived: 'true' }) };
      const days = b.days.filter((d) => names.has(d.from));
      if (!days.length) rows.push(block);
      for (const d of days) rows.push({ ...block, weekday: WEEKDAYS[d.weekday - 1], workout: names.get(d.from)! });
    }
  });
  return Papa.unparse({ fields: [...COLUMNS], data: rows.map((r) => COLUMNS.map((c) => r[c] ?? '')) }, { newline: '\n' });
}

/**
 * Hands the file over: the share sheet where the browser can share a file - a download in an
 * installed iOS app is unreliable - and a plain download elsewhere.
 */
export async function handOver(file: File): Promise<void> {
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return;
    } catch (e) {
      if ((e as Error).name === 'AbortError') return; // closed the sheet
    }
  }
  const url = URL.createObjectURL(file);
  const a = Object.assign(document.createElement('a'), { href: url, download: file.name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Every workout as a CSV file. */
export async function exportCsv(unit: Unit): Promise<void> {
  const name = `simple-gains-${localDate(new Date())}.csv`;
  await handOver(new File([await buildCsv(unit)], name, { type: 'text/csv' }));
}
