import type { Unit } from './types';

// Weights are kept in kg and distances in metres. The Metric/Imperial switch (settings) is how
// they're shown and typed: kg and km, or lb and miles.

export const KG_PER_LB = 0.45359237;
export const METRES_PER_MILE = 1609.344;

export type DistanceUnit = 'km' | 'mi';
export const distanceUnit = (unit: Unit): DistanceUnit => (unit === 'kg' ? 'km' : 'mi');

/** A weight in kg as shown in `unit`: kg to 0.01, lb to 0.1 - a weight typed in lb reads back as typed. */
export function toShown(kg: number | null, unit: Unit): number | null {
  if (kg === null) return null;
  return unit === 'kg' ? Math.round(kg * 100) / 100 : Math.round((kg / KG_PER_LB) * 10) / 10;
}

/** A weight typed in `unit`, in kg to keep. */
export function fromShown(value: number | null, unit: Unit): number | null {
  return value === null || unit === 'kg' ? value : value * KG_PER_LB;
}

/** A distance in metres as shown: km or miles, to 0.01. */
export function distanceShown(metres: number | null | undefined, unit: Unit): number | null {
  if (metres == null) return null;
  return Math.round((metres / (unit === 'kg' ? 1000 : METRES_PER_MILE)) * 100) / 100;
}

/** A distance typed in km or miles, in metres to keep. */
export function distanceStored(value: number | null, unit: Unit): number | null {
  return value === null ? null : value * (unit === 'kg' ? 1000 : METRES_PER_MILE);
}
