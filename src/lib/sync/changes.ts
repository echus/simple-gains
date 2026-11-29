import type { DBCore, DBCoreMutateRequest, DBCoreTable, DBCoreTransaction, Middleware } from 'dexie';

// What sync needs to know about each row: when each field last changed, and whether and when
// it was deleted. Kept in the `changes` table, one record for each row of the synced tables, and
// written by a Dexie middleware on every write - so no other code has to know about sync, and a
// write can't be missed. The synced tables keep their own shape and hard deletes, and an undo,
// which writes rows back, counts as a new edit (see SPEC "Sync").

/** The tables that sync. `settings` stays on this device. */
export const SYNCED = ['exercises', 'aliases', 'workouts', 'items', 'sets', 'blocks'] as const;
export type SyncedTable = (typeof SYNCED)[number];

export interface Change {
  key: string; // `${table}/${id}`
  table: SyncedTable;
  id: string;
  at: Record<string, string>; // field → when it last changed, ISO time
  // Merged as one more field: a delete, or the row added back after one, is a change like an edit
  deleted: boolean;
  deletedAt: string | null; // when `deleted` last changed
  row?: Record<string, unknown>; // a deleted row's last values, so a merge still has them
}

const CHANGES = 'changes';
export const changeKey = (table: string, id: string) => `${table}/${id}`;

const isSynced = (table: string): table is SyncedTable => (SYNCED as readonly string[]).includes(table);

// Transactions that write what sync read from other devices: their changes already have their
// times, so they're written as they are. Marked by the transaction, not a flag, so an edit made
// in another transaction while a sync runs still gets its own time
const fromSync = new WeakSet<object>();

/** Marks the running transaction as one that writes synced changes as they are. */
export function markFromSync(trans: { idbtrans: object }) {
  fromSync.add(trans.idbtrans);
}

/** The newest of the times. '' for none. */
export const newest = (times: Iterable<string>) => [...times].reduce((a, b) => (b > a ? b : a), '');

/**
 * A time for a change now, just after `previous`: a device whose clock is behind still
 * writes a time later than the one it replaces, so its edit wins.
 */
export function stampAfter(previous: string, now = new Date()): string {
  const at = now.toISOString();
  if (at > previous) return at;
  return new Date(Date.parse(previous) + 1).toISOString();
}

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

/** The change record after a row went from `old` to `value` (undefined: added or deleted). */
function nextChange(table: SyncedTable, id: string, had: Change | undefined, old: object | undefined, value: object | undefined, now: Date): Change {
  const change: Change = had ? { ...had, at: { ...had.at } } : { key: changeKey(table, id), table, id, at: {}, deleted: false, deletedAt: null };
  const after = (t: string | undefined) => stampAfter(newest([t ?? '', change.deletedAt ?? '']), now);
  if (!value) {
    if (!old) return change;
    change.deleted = true;
    change.deletedAt = stampAfter(newest([...Object.values(change.at), change.deletedAt ?? '']), now);
    change.row = old as Record<string, unknown>;
    return change;
  }
  if (change.deleted) {
    // Added back, by undo or a plan made again: back from now on
    change.deleted = false;
    change.deletedAt = after(undefined);
    delete change.row;
  }
  // Every field that differs, both ways: one taken away changes too. A row added is all new
  const o = (old ?? {}) as Record<string, unknown>;
  const v = value as Record<string, unknown>;
  for (const field of new Set([...Object.keys(o), ...Object.keys(v)])) if (!old || !same(o[field], v[field])) change.at[field] = after(change.at[field]);
  return change;
}

let listener: () => void = () => {};
/** Called after each write to a synced table, for sync to push it soon (see sync.svelte.ts). */
export function onLocalChange(fn: () => void) {
  listener = fn;
}

function tracked(table: DBCoreTable, changesTable: () => DBCoreTable, name: SyncedTable): DBCoreTable {
  const keyOf = (value: unknown) => table.schema.primaryKey.extractKey!(value);
  const record = async (trans: DBCoreTransaction, rows: { id: string; old?: object; value?: object }[]) => {
    if (!rows.length) return;
    const changes = changesTable();
    const keys = rows.map((r) => changeKey(name, r.id));
    const had = (await changes.getMany({ trans, keys })) as (Change | undefined)[];
    const now = new Date();
    const values = rows.map((r, i) => nextChange(name, r.id, had[i], r.old, r.value, now));
    await changes.mutate({ trans, type: 'put', values });
  };
  return {
    ...table,
    async mutate(req: DBCoreMutateRequest) {
      const trans = req.trans as DBCoreTransaction & IDBTransaction;
      // Upgrades and sync's own writes keep the records as they are
      const skip = trans.mode === 'versionchange' || fromSync.has(trans) || !trans.objectStoreNames?.contains(CHANGES);
      if (skip) return table.mutate(req);

      let rows: { id: string; old?: object; value?: object }[] = [];
      if (req.type === 'add' || req.type === 'put') {
        const keys = req.keys ?? req.values.map(keyOf);
        const old = (await table.getMany({ trans, keys })) as (object | undefined)[];
        rows = keys.map((id, i) => ({ id: String(id), old: old[i], value: req.values[i] }));
      } else if (req.type === 'delete') {
        const old = (await table.getMany({ trans, keys: req.keys })) as (object | undefined)[];
        rows = req.keys.map((id, i) => ({ id: String(id), old: old[i] })).filter((r) => r.old);
      } else if (req.type === 'deleteRange') {
        const found = await table.query({ trans, query: { index: table.schema.primaryKey, range: req.range }, values: true });
        rows = found.result.map((old) => ({ id: String(keyOf(old)), old: old as object }));
      }
      const result = await table.mutate(req);
      // An add that failed (a key already there) changed nothing
      const failed = new Set(Object.keys(result.failures ?? {}).map(Number));
      await record(trans, rows.filter((_, i) => !failed.has(i)));
      if (rows.length) trans.addEventListener?.('complete', () => listener());
      return result;
    },
  };
}

/** The middleware: records changes to the synced tables, in the same transaction as the write. */
export const changeTracking: Middleware<DBCore> = {
  stack: 'dbcore',
  name: 'changeTracking',
  create(down) {
    return {
      ...down,
      // A write to a synced table also writes its change record, so every transaction that
      // can write one gets the changes table too
      transaction(stores, mode, options) {
        const widen = mode === 'readwrite' && stores.some(isSynced) && !stores.includes(CHANGES) && down.schema.tables.some((t) => t.name === CHANGES);
        return down.transaction(widen ? [...stores, CHANGES] : stores, mode, options);
      },
      table(name) {
        const table = down.table(name);
        return isSynced(name) ? tracked(table, () => down.table(CHANGES), name) : table;
      },
    };
  },
};
