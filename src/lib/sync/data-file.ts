import Dexie from 'dexie';
import { db } from '../db';
import { changeKey, markFromSync, SYNCED, type Change, type SyncedTable } from './changes';
import { mergeEntry, stableStringify, type Entry } from './merge';

// The file each device syncs, and the backup made from Options: every row of the synced
// tables with the times of its changes, and the rows deleted. Not settings, which stay on the
// device (see SPEC "Sync").

export interface DataFile {
  app: 'simple-gains';
  schemaVersion: number;
  exportedAt: string;
  tables: Record<SyncedTable, Entry[]>;
}

// Each step upgrades a file by one version, so MIGRATIONS[0] takes version 1 to 2. Add one for
// any change to the shape of the file or its rows. An older app refuses a newer file until it
// updates, as it may not know what the new shape means
type Migration = (data: any) => void; // older shapes have no types
const MIGRATIONS: Migration[] = [
  // 1 → 2: templates, with no date, and rep ranges on sets. Nothing to change in an older
  // file - the step is there so an older app refuses a newer file
  () => {},
  // 2 → 3: inactive blocks, with no start. Nothing to change, as above
  () => {},
];
const SCHEMA_VERSION = MIGRATIONS.length + 1;

/** The file is from a newer version of the app, so this one can't merge it safely. */
export class NewerVersionError extends Error {
  constructor() {
    super('This file is from a newer version of Simple Gains. Reload the app to update it. Then try again.');
  }
}

// A deleted row is kept as a record this long, so the delete reaches every device. A device
// away for longer can bring the row back
export const KEEP_DAYS = 90;
const DAY = 86_400_000;

const PRIMARY_KEY: Record<SyncedTable, string> = {
  exercises: 'id',
  aliases: 'name',
  workouts: 'id',
  items: 'id',
  sets: 'id',
  blocks: 'id',
};

const tableOf = (name: SyncedTable) => db.table(name);
const byEntryId = (a: Entry, b: Entry) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** Everything that syncs, with the times of its changes. */
export async function exportData(now = new Date()): Promise<DataFile> {
  return db.transaction('r', [...SYNCED.map(tableOf), db.changes], async () => {
    const changes = new Map((await db.changes.toArray()).map((c) => [c.key, c]));
    const tables = {} as Record<SyncedTable, Entry[]>;
    for (const name of SYNCED) {
      const entries: Entry[] = [];
      const seen = new Set<string>();
      for (const row of (await tableOf(name).toArray()) as Record<string, unknown>[]) {
        const id = String(row[PRIMARY_KEY[name]]);
        const change = changes.get(changeKey(name, id));
        seen.add(id);
        entries.push({ id, row, at: change?.at ?? {}, deleted: false, deletedAt: change?.deletedAt ?? null });
      }
      // Deleted rows, with their last values
      for (const c of changes.values())
        if (c.table === name && !seen.has(c.id) && c.deleted) entries.push({ id: c.id, row: c.row ?? {}, at: c.at, deleted: true, deletedAt: c.deletedAt });
      tables[name] = entries.sort(byEntryId);
    }
    return { app: 'simple-gains', schemaVersion: SCHEMA_VERSION, exportedAt: now.toISOString(), tables };
  });
}

const isTime = (v: unknown) => typeof v === 'string' && Number.isFinite(Date.parse(v));
const isText = (v: unknown) => typeof v === 'string';
const isDate = (v: unknown) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
const isNumberOrNull = (v: unknown) => v === null || (typeof v === 'number' && Number.isFinite(v));

// Enough of each row's shape that the screens can show it. All or nothing: one bad row stored
// would break a screen on every load
const ROW_CHECKS: Record<SyncedTable, (r: any) => boolean> = {
  exercises: (r) => isText(r.id) && isText(r.displayName),
  aliases: (r) => isText(r.name) && isText(r.exerciseId),
  workouts: (r) => isText(r.id) && (r.saved === true ? r.date === '' : isDate(r.date)) && isText(r.name) && isTime(r.createdAt),
  items: (r) => isText(r.id) && isText(r.workoutId) && isText(r.exerciseId) && isText(r.nameAsTyped) && isText(r.position),
  sets: (r) => isText(r.id) && isText(r.itemId) && isText(r.position) && isNumberOrNull(r.weight) && isNumberOrNull(r.reps) && isNumberOrNull(r.repsMin ?? null) && isNumberOrNull(r.repsMax ?? null) && isNumberOrNull(r.repsPlanned ?? null) && isNumberOrNull(r.seconds ?? null) && isNumberOrNull(r.distance ?? null) && typeof r.done === 'boolean',
  blocks: (r) => isText(r.id) && isText(r.name) && (isDate(r.start) || r.start === '') && Number.isInteger(r.weeks) && Array.isArray(r.days),
};

function isEntry(name: SyncedTable, e: any): e is Entry {
  if (!e || typeof e !== 'object' || !isText(e.id) || e.id === '') return false;
  if (typeof e.deleted !== 'boolean' || !(e.deletedAt === null || isTime(e.deletedAt))) return false;
  if (!e.at || typeof e.at !== 'object' || !Object.values(e.at).every(isTime)) return false;
  if (!e.row || typeof e.row !== 'object') return false;
  // A deleted row is never shown, so only its id has to be right
  return e.deleted || (ROW_CHECKS[name](e.row) && String(e.row[PRIMARY_KEY[name]]) === e.id);
}

/** Reads a backup or synced file, upgraded to this version's shape. */
export function parseDataFile(json: string): DataFile {
  let data: any;
  try {
    data = JSON.parse(json);
  } catch {
    throw new Error('This file is not a Simple Gains backup.');
  }
  const version = data?.schemaVersion ?? 0;
  if (!data || data.app !== 'simple-gains' || !Number.isInteger(version) || version < 1 || !data.tables) {
    throw new Error('This file is not a Simple Gains backup.');
  }
  if (version > SCHEMA_VERSION) throw new NewerVersionError();
  for (let v = version; v < SCHEMA_VERSION; v++) MIGRATIONS[v - 1](data);
  const tables = {} as Record<SyncedTable, Entry[]>;
  for (const name of SYNCED) {
    const entries = data.tables[name] ?? [];
    if (!Array.isArray(entries) || !entries.every((e) => isEntry(name, e))) throw new Error('This backup is damaged. Nothing changed.');
    tables[name] = entries;
  }
  return { app: 'simple-gains', schemaVersion: SCHEMA_VERSION, exportedAt: isTime(data.exportedAt) ? data.exportedAt : new Date(0).toISOString(), tables };
}

/** Several files as one, merged as taking in each in turn would. */
export function combine(files: DataFile[]): DataFile {
  const tables = {} as Record<SyncedTable, Entry[]>;
  for (const name of SYNCED) {
    const byId = new Map<string, Entry>();
    for (const file of files)
      for (const e of file.tables[name]) {
        const had = byId.get(e.id);
        byId.set(e.id, had ? mergeEntry(had, e) : e);
      }
    tables[name] = [...byId.values()].sort(byEntryId);
  }
  return { ...files[0], tables };
}

export interface Taken {
  added: number; // rows new here
  changed: number; // rows here that took in a change
  removed: number; // rows here deleted elsewhere
}

/**
 * Merges a file into this device's data the same way sync does: the newest change of each
 * field wins, and of deleting and adding back. A backup is taken in the same way, so it never
 * undoes anything changed since it was made.
 */
export async function importData(file: DataFile, now = new Date()): Promise<Taken> {
  const taken: Taken = { added: 0, changed: 0, removed: 0 };
  await db.transaction('rw', [...SYNCED.map(tableOf), db.changes], async () => {
    markFromSync(Dexie.currentTransaction as never);
    const changes = new Map((await db.changes.toArray()).map((c) => [c.key, c]));
    for (const name of SYNCED) {
      const table = tableOf(name);
      const rows = new Map(((await table.toArray()) as Record<string, unknown>[]).map((r) => [String(r[PRIMARY_KEY[name]]), r]));
      const putRows: Record<string, unknown>[] = [];
      const deleteIds: string[] = [];
      const putChanges: Change[] = [];
      for (const incoming of file.tables[name]) {
        const change = changes.get(changeKey(name, incoming.id));
        const row = rows.get(incoming.id);
        if (!row && !change) {
          // New here: taken as it is
          if (!incoming.deleted) putRows.push(incoming.row), taken.added++;
          putChanges.push(record(name, incoming));
          continue;
        }
        const local: Entry = row
          ? { id: incoming.id, row, at: change?.at ?? {}, deleted: false, deletedAt: change?.deletedAt ?? null }
          : { id: incoming.id, row: change!.row ?? {}, at: change!.at, deleted: change!.deleted, deletedAt: change!.deletedAt };
        const merged = mergeEntry(local, incoming);
        if (stableStringify(merged) === stableStringify(local)) continue;
        if (!merged.deleted) {
          putRows.push(merged.row);
          if (row) taken.changed++;
          else taken.added++;
        } else if (row) {
          deleteIds.push(incoming.id);
          taken.removed++;
        }
        putChanges.push(record(name, merged));
      }
      await table.bulkPut(putRows);
      await table.bulkDelete(deleteIds);
      await db.changes.bulkPut(putChanges);
    }
    await dropOldRecords(now);
  });
  await dropOrphans();
  return taken;
}

/** The change record for a row as merged. */
function record(table: SyncedTable, e: Entry): Change {
  const change: Change = { key: changeKey(table, e.id), table, id: e.id, at: e.at, deleted: e.deleted, deletedAt: e.deletedAt };
  if (e.deleted) change.row = e.row;
  return change;
}

/**
 * Deletes exercises in a workout another device deleted, and sets of an exercise deleted -
 * one device can add a set while another deletes its workout. A normal delete, so it syncs.
 */
async function dropOrphans() {
  await db.transaction('rw', [db.workouts, db.items, db.sets], async () => {
    const workouts = new Set(await db.workouts.toCollection().primaryKeys());
    const orphanItems = (await db.items.toArray()).filter((i) => !workouts.has(i.workoutId)).map((i) => i.id);
    await db.items.bulkDelete(orphanItems);
    const items = new Set(await db.items.toCollection().primaryKeys());
    const orphanSets = (await db.sets.toArray()).filter((s) => !items.has(s.itemId)).map((s) => s.id);
    await db.sets.bulkDelete(orphanSets);
  });
}

/** Deletes the records of rows deleted more than KEEP_DAYS ago: by then every device has it. */
async function dropOldRecords(now: Date) {
  const cutoff = new Date(now.getTime() - KEEP_DAYS * DAY).toISOString();
  await db.changes.filter((c) => c.deleted && c.deletedAt! < cutoff).delete();
}

/** A backup: the same file sync writes, to keep or take to another device. */
export async function backupFile(now = new Date()): Promise<File> {
  const name = `simple-gains-backup-${now.toISOString().slice(0, 10)}.json`;
  return new File([JSON.stringify(await exportData(now))], name, { type: 'application/json' });
}
