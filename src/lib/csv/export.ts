import Papa from 'papaparse';
import { db } from '../db';
import type { Unit } from '../types';
import { distanceUnitOf } from '../exercises/region';
import { distanceShown, toShown } from '../units';
import { localDate } from '../workouts/dates';
import { byPosition } from '../workouts/order';
import { byNewest } from '../workouts/workouts';
import { formatNumber, formatTime } from '../workouts/sets';
import { COLUMNS } from './columns';

// Every workout as one CSV file, one row per set (see SPEC "Export").

/**
 * The CSV text, weights in `unit` and distances in its km or miles. Sets with neither a weight
 * and reps nor a time or distance, and unnamed exercises, are left out.
 */
export async function buildCsv(unit: Unit): Promise<string> {
  const rows: string[][] = [];
  await db.transaction('r', db.workouts, db.items, db.sets, async () => {
    // Oldest first. Not planned ones: they haven't been done
    const workouts = (await db.workouts.toArray()).filter((w) => !w.planned).sort((a, b) => byNewest(b, a));
    for (const w of workouts) {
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
          if (!lift && !cardio) return;
          rows.push([
            w.time ? `${w.date}T${w.time}` : w.date,
            w.name,
            item.nameAsTyped,
            item.exerciseId,
            String(i + 1),
            formatNumber(toShown(s.weight, unit)),
            unit,
            formatNumber(s.reps),
            String(s.isWarmup),
            firstOfItem ? item.notes : '',
            String(s.done),
            firstOfWorkout ? w.notes : '',
            formatTime(s.seconds),
            formatNumber(distanceShown(s.distance, distanceUnit)),
            s.distance == null ? '' : distanceUnit,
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
