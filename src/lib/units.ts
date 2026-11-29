import type { Unit } from './types';

// Weights are kept in kg. The Metric/Imperial switch (settings) is how they're shown and typed.

export const KG_PER_LB = 0.45359237;

/** A weight in kg as shown in `unit`: kg to 0.01, lb to 0.1 - a weight typed in lb reads back as typed. */
export function toShown(kg: number | null, unit: Unit): number | null {
  if (kg === null) return null;
  return unit === 'kg' ? Math.round(kg * 100) / 100 : Math.round((kg / KG_PER_LB) * 10) / 10;
}

/** A weight typed in `unit`, in kg to keep. */
export function fromShown(value: number | null, unit: Unit): number | null {
  return value === null || unit === 'kg' ? value : value * KG_PER_LB;
}
