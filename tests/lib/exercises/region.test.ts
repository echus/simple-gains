import { describe, expect, it } from 'vitest';
import { BUILT_IN, builtInById } from '$lib/exercises/built-in';
import { distanceUnitOf, guessRegion, isCardio, regionOf } from '$lib/exercises/region';

describe('regionOf', () => {
  it('places every built-in exercise', () => {
    expect(BUILT_IN.filter((e) => !regionOf(e)).map((e) => e.id)).toEqual([]);
  });

  it.each([
    ['romanian_deadlift', 'lower'],
    ['leg_curl', 'lower'], // a lift of one muscle, by the muscle
    ['hip_abduction', 'lower'],
    ['lateral_raise', 'upper'],
    ['farmers_walk', 'upper'],
    ['suitcase_carry', 'core'],
    ['plank', 'core'],
    ['rowing_machine', 'cardio'],
  ])('%s is %s', (id, region) => {
    expect(regionOf(builtInById.get(id)!)).toBe(region);
  });
});

describe('guessRegion', () => {
  it.each([
    ['shoulder press', 'upper'], // close to Overhead, Machine and Dumbbell shoulder press
    ['leg raise', 'core'],
    ['calf raises', 'lower'],
    ['assisted pullups', 'upper'], // from "pullups" alone
    ['press', null], // Leg press and Bench press alike
    ['nordic curl', null], // nothing close
    ['woodchop', null],
    ['landmine row', 'upper'], // a lift, though "row" starts "rowing"
    ['row', 'upper'],
    ['pickleball', null], // nothing close, and a custom exercise is never cardio
  ])('%s is %s', (name, region) => {
    expect(guessRegion(name)).toBe(region);
  });
});

describe('distanceUnitOf', () => {
  it('is metres or yards for a swim, km or miles for other cardio', () => {
    expect([distanceUnitOf('swimming', 'kg'), distanceUnitOf('swimming', 'lb'), distanceUnitOf('running', 'kg'), distanceUnitOf('running', 'lb')]).toEqual(['m', 'yd', 'km', 'mi']);
  });
});

describe('isCardio', () => {
  it('is the built-in cardio only', () => {
    expect(['treadmill', 'running', 'barbell_row', 'custom_spin_class', ''].map(isCardio)).toEqual([true, true, false, false, false]);
  });
});
