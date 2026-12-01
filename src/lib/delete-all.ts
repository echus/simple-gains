import { db } from './db';
import { clearHistory } from './workouts/undo.svelte';

// Starting again: every workout, template, block, custom exercise and alias goes, in one
// transaction. Each delete is recorded as any delete is, so sync takes it to the other devices.
// Settings stay - units, theme and the sync connection are the device's, not the log's.

export async function deleteAllData(): Promise<void> {
  const tables = [db.sets, db.items, db.workouts, db.blocks, db.aliases, db.exercises];
  await db.transaction('rw', tables, async () => {
    for (const table of tables) await table.clear();
  });
  clearHistory(); // nothing left to undo into
}
