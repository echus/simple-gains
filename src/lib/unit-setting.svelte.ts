import { db } from './db';
import { UNITS, type Unit } from './types';

// Device settings, kept in the settings table. Never exported or synced.

/**
 * How weights are shown and typed everywhere: metric (kg) or imperial (lb). They're kept in kg
 * whatever it is (see units.ts). Read at startup.
 */
export const units = $state({ value: 'kg' as Unit });

/** The saved unit: kg until one is picked. */
export async function savedUnit(): Promise<Unit> {
  const row = await db.settings.get('unit');
  return UNITS.includes(row?.value as Unit) ? (row!.value as Unit) : 'kg';
}

/** Reads the saved unit into `units`, for the app menu's switch. */
export async function loadUnits(): Promise<void> {
  units.value = await savedUnit();
}

/** Switches between metric and imperial: every weight shows in the other at once. */
export async function setUnits(unit: Unit): Promise<void> {
  units.value = unit;
  await db.settings.put({ key: 'unit', value: unit });
}
