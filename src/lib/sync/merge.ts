import { newest } from './changes';

// One row as sync sees it: its fields, when each last changed, and when it was deleted. A
// deleted row keeps its times, with `row` null, so the delete reaches every device.
export interface Entry {
  id: string;
  row: Record<string, unknown> | null;
  at: Record<string, string>; // field → ISO time
  deletedAt: string | null;
}

/** JSON with object keys sorted, so equal data always gives the same string. */
export function stableStringify(value: unknown): string {
  return JSON.stringify(value, (_, v) =>
    v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, v[k]])) : v,
  );
}

const later = (a: string | null, b: string | null) => (a === null ? b : b === null ? a : a > b ? a : b);

/** Whether a row is there: a field changed after it was deleted brings it back. */
export const alive = (e: Entry) => e.row !== null && !(e.deletedAt !== null && newest(Object.values(e.at)) <= e.deletedAt);

/**
 * Two copies of one row as one. Last write wins for each field. The result is the same
 * whichever order they come in, and merging a copy with itself changes nothing.
 */
export function mergeEntry(a: Entry, b: Entry): Entry {
  const deletedAt = later(a.deletedAt, b.deletedAt);
  const live = [a, b].filter((e) => e.row !== null);
  let row: Record<string, unknown> | null = null;
  let at: Record<string, string> = {};

  if (live.length === 2) {
    row = {};
    const fields = new Set([...Object.keys(a.row!), ...Object.keys(b.row!), ...Object.keys(a.at), ...Object.keys(b.at)]);
    for (const field of [...fields].sort()) {
      const ta = a.at[field] ?? '';
      const tb = b.at[field] ?? '';
      const bWins = tb > ta || (tb === ta && (JSON.stringify(b.row![field]) ?? '') > (JSON.stringify(a.row![field]) ?? ''));
      const winner = bWins ? b : a;
      // A field the winner doesn't have was taken away
      if (field in winner.row!) row[field] = winner.row![field];
      if (ta || tb) at[field] = bWins ? tb : ta;
    }
  } else if (live.length === 1) {
    // The other copy was deleted: this one's fields, if any changed after the delete
    row = { ...live[0].row };
    at = { ...live[0].at };
  } else {
    for (const e of [a, b]) for (const [field, t] of Object.entries(e.at)) if (t > (at[field] ?? '')) at[field] = t;
  }

  const merged: Entry = { id: a.id, row, at, deletedAt };
  if (!alive(merged)) {
    // Gone: keep the newest time of each field, so a later edit elsewhere still wins over it
    merged.row = null;
    merged.at = {};
    for (const e of [a, b]) for (const [field, t] of Object.entries(e.at)) if (t > (merged.at[field] ?? '')) merged.at[field] = t;
  }
  return merged;
}
