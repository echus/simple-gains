// One row as sync sees it: its fields and when each last changed, and whether it is deleted.
// A deleted row keeps its last values and times, so the delete reaches every device and a
// merge never needs values it doesn't have.
export interface Entry {
  id: string;
  row: Record<string, unknown>;
  at: Record<string, string>; // field → ISO time
  deleted: boolean;
  deletedAt: string | null; // when `deleted` last changed
}

/** JSON with object keys sorted, so equal data always gives the same string. */
export function stableStringify(value: unknown): string {
  return JSON.stringify(value, (_, v) =>
    v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, v[k]])) : v,
  );
}

const asText = (v: unknown) => JSON.stringify(v) ?? '';

/**
 * Two copies of one row as one: last write wins for each field, and for `deleted` as if it were
 * one more field. As every part is decided on its own, the result is the same whatever order
 * copies come in or how they're grouped, and merging a copy with itself changes nothing.
 */
export function mergeEntry(a: Entry, b: Entry): Entry {
  const row: Record<string, unknown> = {};
  const at: Record<string, string> = {};
  const fields = new Set([...Object.keys(a.row), ...Object.keys(b.row), ...Object.keys(a.at), ...Object.keys(b.at)]);
  for (const field of [...fields].sort()) {
    const ta = a.at[field] ?? '';
    const tb = b.at[field] ?? '';
    const winner = tb > ta || (tb === ta && asText(b.row[field]) > asText(a.row[field])) ? b : a;
    // A field the winner doesn't have was taken away
    if (field in winner.row) row[field] = winner.row[field];
    const t = winner === b ? tb : ta;
    if (t) at[field] = t;
  }
  // The later of delete and add-back. At the same time, deleted wins
  const da = a.deletedAt ?? '';
  const db = b.deletedAt ?? '';
  const gone = db > da ? b : da > db ? a : a.deleted ? a : b;
  return { id: a.id, row, at, deleted: gone.deleted, deletedAt: gone.deletedAt };
}
