import { db } from '../db';
import { normalise } from '../exercises/normalise';
import { loadCatalog, resolveIn } from '../exercises/match';
import type { Exercise } from '../types';
import type { ParsedBlock, ParsedWorkout, RowError } from './parse';

// What an import will do, before anything is written: each exercise name's exercise, and the
// names the user is asked about (see SPEC "Import" and "Review"). Matching is the same as typing
// a name in a workout - silent, asking only when a name may be a more exact exercise already
// logged.

/** How one name in the file is placed. */
export type NamePlan =
  | { kind: 'exercise'; exerciseId: string; alias: boolean } // known; alias: save the name as its alias
  | { kind: 'custom-id'; exerciseId: string } // a custom id from another device: made with that id
  | { kind: 'own' } // an exercise of its own
  | { kind: 'ask'; options: Exercise[] }; // the user picks one of these, or its own

export interface NameEntry {
  key: string; // normalised
  name: string; // as first written in the file
  rows: number;
  plan: NamePlan;
}

export interface ImportPlan {
  workouts: ParsedWorkout[]; // templates too
  blocks: ParsedBlock[]; // each day's template is in the file or already here
  errors: RowError[];
  names: NameEntry[];
}

export async function planImport(workouts: ParsedWorkout[], errors: RowError[], blocks: ParsedBlock[] = []): Promise<ImportPlan> {
  // A block's day names a template in the file or one already here. Any other day is left out
  const templates = new Set(workouts.filter((w) => w.template).map((w) => w.name));
  for (const w of await db.workouts.filter((w) => !!w.saved).toArray()) templates.add(w.name);
  const dayErrors: RowError[] = [];
  blocks = blocks.map((b) => ({
    ...b,
    days: b.days.filter((d) => templates.has(d.template) || !dayErrors.push({ line: d.line, reason: `No template "${d.template}"` })),
  }));
  errors = [...errors, ...dayErrors].sort((a, b) => a.line - b.line);

  const catalog = await loadCatalog();
  const logged = new Set((await db.items.toArray()).map((i) => i.exerciseId).filter(Boolean));
  const names = new Map<string, NameEntry & { ids: string[] }>();
  for (const w of workouts)
    for (const item of w.items) {
      const key = normalise(item.name);
      const entry = names.get(key) ?? { key, name: item.name, rows: 0, plan: { kind: 'own' }, ids: [] };
      entry.rows += item.sets.length;
      if (item.canonicalId) entry.ids.push(item.canonicalId);
      names.set(key, entry);
    }

  for (const entry of names.values()) {
    // A canonical id from the file: the last row's wins
    const id = entry.ids.findLast((i) => catalog.exercises.has(i) || i.startsWith('custom_'));
    if (id && catalog.exercises.has(id)) entry.plan = { kind: 'exercise', exerciseId: id, alias: true };
    else if (id) entry.plan = { kind: 'custom-id', exerciseId: id };
    else {
      const r = resolveIn(entry.name, catalog, logged);
      entry.plan = r.kind === 'exercise' ? { kind: 'exercise', exerciseId: r.exerciseId, alias: false } : r;
    }
  }
  return { workouts, blocks, errors, names: [...names.values()].map(({ ids: _, ...e }) => e) };
}
