import { combine, exportData, importData, KEEP_DAYS, NewerVersionError, parseDataFile, type DataFile } from './data-file';
import { stableStringify } from './merge';

// Sync is the same for both backends. Each device has a file of its own holding everything it
// knows, and writes only that one, so two devices can never overwrite each other's changes. A
// sync reads the files other devices changed, merges them into local data, and rewrites this
// device's file if that left it out of date. Taking in another device's change rewrites this
// device's file too, so every file soon holds every change, and any one of them can go (see
// removeStale) without losing anything. As Dumb Tasks.

export interface SyncBackend {
  /** The other devices' files changed since `cursor`, or all of them when it's null, and the cursor for next time. */
  pull(cursor: string | null): Promise<{ files: RemoteFile[]; cursor: string }>;
  /** Writes this device's file. */
  push(json: string): Promise<void>;
  /**
   * Deletes other devices' files that haven't changed for `maxAge` ms: devices no longer
   * used, whose changes every other file already has. Returns the names of the files it found
   * stale, and whether this device's file is there. Best effort: a file it can't delete stays
   * until the next try, and only a SignedOutError stops the sync.
   */
  removeStale(maxAge: number): Promise<{ stale: string[]; hasOwnFile: boolean }>;
}

/** The backend no longer accepts this device's sign-in: the user needs to sign in again. */
export class SignedOutError extends Error {}

export interface RemoteFile {
  name: string;
  json: string;
  modifiedAt: number; // ms, by the backend's clock
}

/** Kept between syncs, so each only reads and writes what changed. */
export interface SyncState {
  cursor: string | null; // where the last pull got up to
  pushedKey: string | null; // a hash of what this device's file holds
}

/** A short hash of what a data file holds, ignoring when it was written. */
async function contentKey(data: DataFile): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(stableStringify(data.tables)));
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Where a sync starts reading. One after more than KEEP_DAYS away reads everything again,
 * rather than trust a cursor that old.
 */
export function startFrom(lastSyncedAt: string | null, cursor: string | null, now = new Date()): string | null {
  if (lastSyncedAt === null || now.getTime() - Date.parse(lastSyncedAt) > KEEP_DAYS * 86_400_000) return null;
  return cursor;
}

/** Files a sync had to leave out. Everything else still synced. */
export interface Skipped {
  newer: number; // from a newer version of the app, which this one can't merge safely
  unreadable: number; // damaged, or not a data file at all
}

/**
 * One full sync. `tidy` also clears out other devices' stale files, alongside the pull rather
 * than before it, and leaves them out of what it takes in.
 */
export async function syncWith(backend: SyncBackend, state: SyncState, { tidy = false } = {}): Promise<SyncState & { pushed: boolean; skipped: Skipped }> {
  const [tidied, { files, cursor: pulled }] = await Promise.all([tidy ? backend.removeStale(KEEP_DAYS * 86_400_000) : null, backend.pull(state.cursor)]);
  // Swept away as stale while this device was away, or removed by hand: write it again
  const pushedKey = tidied && !tidied.hasOwnFile ? null : state.pushedKey;
  const stale = new Set(tidied?.stale);
  const skipped: Skipped = { newer: 0, unreadable: 0 };
  const data: DataFile[] = [];
  for (const file of files.filter((f) => !stale.has(f.name))) {
    try {
      data.push(parseDataFile(file.json));
    } catch (e) {
      if (e instanceof NewerVersionError) skipped.newer++;
      else skipped.unreadable++;
    }
  }
  if (data.length) await importData(combine(data));
  // Not past a newer version's file, so it's read again once this app has updated
  const cursor = skipped.newer ? state.cursor : pulled;

  const local = await exportData();
  const key = await contentKey(local);
  if (key === pushedKey) return { cursor, pushedKey, pushed: false, skipped };
  await backend.push(JSON.stringify(local));
  return { cursor, pushedKey: key, pushed: true, skipped };
}
