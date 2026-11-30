import type { Unit } from './types';

// Weights are kept in kg and distances in metres. The Metric/Imperial switch (settings) is how
// they're shown and typed: kg and km, or lb and miles - for a swim, metres or yards.

export const KG_PER_LB = 0.45359237;
export const METRES_PER_MILE = 1609.344;

export type DistanceUnit = 'km' | 'mi' | 'm' | 'yd';
export const METRES_IN: Record<DistanceUnit, number> = { km: 1000, mi: METRES_PER_MILE, m: 1, yd: 0.9144 };

/** The unit a distance is shown in: km or miles, or for a short one (a swim) metres or yards. */
export const distanceUnit = (unit: Unit, short = false): DistanceUnit => (short ? (unit === 'kg' ? 'm' : 'yd') : unit === 'kg' ? 'km' : 'mi');

/** A weight in kg as shown in `unit`: kg to 0.01, lb to 0.1 - a weight typed in lb reads back as typed. */
export function toShown(kg: number | null, unit: Unit): number | null {
  if (kg === null) return null;
  return unit === 'kg' ? Math.round(kg * 100) / 100 : Math.round((kg / KG_PER_LB) * 10) / 10;
}

/** A weight typed in `unit`, in kg to keep. */
export function fromShown(value: number | null, unit: Unit): number | null {
  return value === null || unit === 'kg' ? value : value * KG_PER_LB;
}

/** A distance in metres as shown in `unit`, to 0.01. */
export function distanceShown(metres: number | null | undefined, unit: DistanceUnit): number | null {
  if (metres == null) return null;
  return Math.round((metres / METRES_IN[unit]) * 100) / 100;
}

/** A distance typed in `unit`, in metres to keep. */
export function distanceStored(value: number | null, unit: DistanceUnit): number | null {
  return value === null ? null : value * METRES_IN[unit];
}
