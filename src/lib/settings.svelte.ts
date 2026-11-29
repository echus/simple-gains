import { db } from './db';
import { UNITS, type Unit } from './types';

// Device settings, kept in the settings table. Never exported or synced.

/** The unit for a new exercise's sets: metric (kg) or imperial (lb). Read at startup. */
export const units = $state({ value: 'kg' as Unit });

/** The unit for a new set when there is no earlier set to copy. */
export async function defaultUnit(): Promise<Unit> {
  const row = await db.settings.get('unit');
  return UNITS.includes(row?.value as Unit) ? (row!.value as Unit) : 'kg';
}

/** Reads the saved unit into `units`, for the app menu's switch. */
export async function loadUnits(): Promise<void> {
  units.value = await defaultUnit();
}

/**
 * Switches between metric and imperial: new exercises use the unit, and so do sets with no
 * weight yet. A set with a weight keeps its unit - relabelling its number would make it wrong.
 */
export async function setUnits(unit: Unit): Promise<void> {
  units.value = unit;
  await db.transaction('rw', db.settings, db.sets, async () => {
    await db.settings.put({ key: 'unit', value: unit });
    await db.sets.filter((s) => s.weight === null && s.unit !== unit).modify({ unit });
  });
}
