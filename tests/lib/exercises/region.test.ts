import { describe, expect, it } from 'vitest';
import { BUILT_IN, builtInById } from '$lib/exercises/built-in';
import { distanceUnitOf, isCardio } from '$lib/exercises/region';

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
