import type { Exercise, Unit } from '../types';
import { distanceUnit, type DistanceUnit } from '../units';
import { builtInById } from './built-in';
import { builtInCatalog, matchIn, type Catalog } from './match';

// The part of the body an exercise works most, or cardio, for grouping the list of exercises. A
// built-in exercise has it from its movement, or for a lift of one muscle from that muscle. A
// custom one has neither, so it borrows the part from the built-in lifts its name is closest to
// - only when they all agree. Nothing is stored.
//
// Only a built-in exercise is cardio: cardio is logged with time and distance, not weight and
// reps, so a custom exercise - always a lift - is never guessed to be one.

export const REGIONS = ['upper', 'lower', 'core', 'cardio'] as const;
export type Region = (typeof REGIONS)[number];

const LOWER_MUSCLES = new Set(['quadriceps', 'hamstrings', 'glutes', 'calves', 'adductors', 'abductors']);
const CORE_MUSCLES = new Set(['abdominals', 'obliques']);

/** From what the exercise is: its movement, or its main muscle. Null for a custom exercise. */
export function regionOf(exercise: Exercise): Region | null {
  switch (exercise.movement) {
    case 'squat':
    case 'hinge':
    case 'lunge':
      return 'lower';
    case 'horizontal push':
    case 'vertical push':
    case 'horizontal pull':
    case 'vertical pull':
      return 'upper';
    case 'core':
      return 'core';
    case 'cardio':
      return 'cardio';
  }
  // A lift of one muscle, a carry, or nothing known
  const muscle = exercise.primaryMuscles[0];
  if (!muscle) return null;
  return LOWER_MUSCLES.has(muscle) ? 'lower' : CORE_MUSCLES.has(muscle) ? 'core' : 'upper';
}

const CLOSE = 0.6; // the closest built-in exercises count from this score (see match.ts)

let builtIn: Catalog | undefined;

/** True for an exercise logged with time and distance: the built-in cardio ones. */
export const isCardio = (exerciseId: string) => builtInById.get(exerciseId)?.movement === 'cardio';

/** The unit an exercise's distance is shown in: metres or yards for a swim, else km or miles. */
export const distanceUnitOf = (exerciseId: string, unit: Unit): DistanceUnit => distanceUnit(unit, exerciseId === 'swimming');

/** From the built-in lifts closest to a name, if they agree. Null when nothing is close. */
function closest(name: string): Region | null {
  builtIn ??= builtInCatalog();
  const candidates = matchIn(name, builtIn).candidates.filter((c) => c.exercise.movement !== 'cardio');
  const top = candidates[0]?.score ?? 0;
  if (top < CLOSE) return null;
  const regions = new Set(candidates.filter((c) => c.score === top).map((c) => regionOf(c.exercise)));
  return regions.size === 1 ? [...regions][0] : null;
}

/**
 * The part for a custom exercise's name: from the built-in exercises closest to it ("shoulder
 * press": Overhead and Dumbbell shoulder press). With none close, from its words one by one, if
 * they agree - "assisted pullups" has no close name, but "pullups" is Pull-up.
 */
export function guessRegion(name: string): Region | null {
  const whole = closest(name);
  if (whole) return whole;
  const words = new Set(name.split(/\s+/).map(closest).filter((r) => r !== null));
  return words.size === 1 ? [...words][0] : null;
}
