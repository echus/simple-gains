import { generateKeyBetween } from 'fractional-indexing';

/**
 * Sorts by fractional index. Plain `<` on purpose: the keys compare by character code, and
 * localeCompare would order them by the user's language. Ties (two devices that moved rows
 * to the same spot) fall back to the id.
 */
export function byPosition<T extends { id: string; position: string }>(a: T, b: T): number {
  return a.position < b.position ? -1 : a.position > b.position ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** A position after every row given. */
export function positionAtEnd(rows: { position: string }[]): string {
  const last = rows.reduce<string | null>((max, r) => (max === null || r.position > max ? r.position : max), null);
  return generateKeyBetween(last, null);
}

/**
 * A position for a row moved to just before the row `beforeId`, or to the end with null.
 * `rows` are the row's list, the row itself among them.
 */
export function positionBefore(rows: { id: string; position: string }[], id: string, beforeId: string | null): string {
  const others = rows.filter((r) => r.id !== id).sort(byPosition);
  const i = beforeId === null ? -1 : others.findIndex((r) => r.id === beforeId);
  const at = i < 0 ? others.length : i;
  const above = others[at - 1]?.position ?? null;
  let below: string | null = others[at]?.position ?? null;
  // Two rows on the same spot (moved there on two devices): this one goes just after them
  if (above !== null && below !== null && above >= below) below = null;
  return generateKeyBetween(above, below);
}
