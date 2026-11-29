import type { Parsed } from './parse';
import type { ImportPlan } from './plan';

// The file being imported, read and planned, for the import screen to review. Gone once it's
// imported or put away.

export type Pending = { fileName: string; parsed: Extract<Parsed, { ok: false }> } | { fileName: string; plan: ImportPlan; rows: number };

export const pending = $state<{ value: Pending | null }>({ value: null });
