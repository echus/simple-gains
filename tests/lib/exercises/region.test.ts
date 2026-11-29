import { describe, expect, it } from 'vitest';
import { BUILT_IN, builtInById } from '$lib/exercises/built-in';
import { guessRegion, regionOf } from '$lib/exercises/region';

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
  ])('%s is %s', (name, region) => {
    expect(guessRegion(name)).toBe(region);
  });
});
