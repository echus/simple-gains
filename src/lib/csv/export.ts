import Papa from 'papaparse';
import { db } from '../db';
import type { Unit, Workout } from '../types';
import { toShown } from '../units';
import { localDate } from '../workouts/dates';
import { byPosition } from '../workouts/order';
import { formatNumber } from '../workouts/sets';
import { COLUMNS } from './columns';

// Every workout as one CSV file, one row per set (see SPEC "Export").

/** Oldest first: by date, then time, then when it was made. */
const byOldest = (a: Workout, b: Workout) => {
  const ka = `${a.date} ${a.time ?? ''} ${a.createdAt}`;
  const kb = `${b.date} ${b.time ?? ''} ${b.createdAt}`;
  return ka < kb ? -1 : ka > kb ? 1 : 0;
};

/** The CSV text, weights in `unit`. Sets without a weight and reps, and unnamed exercises, are left out. */
export async function buildCsv(unit: Unit): Promise<string> {
  const rows: string[][] = [];
  await db.transaction('r', db.workouts, db.items, db.sets, async () => {
    const workouts = (await db.workouts.toArray()).sort(byOldest);
    for (const w of workouts) {
      const items = (await db.items.where('workoutId').equals(w.id).toArray()).sort(byPosition);
      let firstOfWorkout = true;
      for (const item of items) {
        if (!item.nameAsTyped) continue;
        const sets = (await db.sets.where('itemId').equals(item.id).toArray()).sort(byPosition);
        let firstOfItem = true;
        sets.forEach((s, i) => {
          if (s.weight === null || s.reps === null) return;
          rows.push([
            w.time ? `${w.date}T${w.time}` : w.date,
            w.name,
            item.nameAsTyped,
            item.exerciseId,
            String(i + 1),
            formatNumber(toShown(s.weight, unit)),
            unit,
            String(s.reps),
            String(s.isWarmup),
            firstOfItem ? item.notes : '',
            String(s.done),
            firstOfWorkout ? w.notes : '',
          ]);
          firstOfItem = false;
          firstOfWorkout = false;
        });
      }
    }
  });
  return Papa.unparse({ fields: [...COLUMNS], data: rows }, { newline: '\n' });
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
