import type { Unit } from '../types';
import { distanceUnit, type DistanceUnit } from '../units';
import { builtInById } from './built-in';

// Cardio: logged with time and distance, not weight and reps. Only a built-in exercise is
// cardio - a custom exercise is always a lift.

/** True for an exercise logged with time and distance: the built-in cardio ones. */
export const isCardio = (exerciseId: string) => builtInById.get(exerciseId)?.movement === 'cardio';

/** The unit an exercise's distance is shown in: metres or yards for a swim, else km or miles. */
export const distanceUnitOf = (exerciseId: string, unit: Unit): DistanceUnit => distanceUnit(unit, exerciseId === 'swimming');
