import { describe, expect, it } from 'vitest';
import { fromShown, toShown } from '$lib/units';

describe('weights kept in kg', () => {
  it('show in kg to 0.01 and in lb to 0.1', () => {
    expect(toShown(61.25, 'kg')).toBe(61.25);
    expect(toShown(60, 'lb')).toBe(132.3);
    expect(toShown(-20, 'lb')).toBe(-44.1);
    expect(toShown(null, 'lb')).toBeNull();
  });

  it('read back as typed in lb', () => {
    for (const lb of [135, 45, 2.5, 137.5, -30]) expect(toShown(fromShown(lb, 'lb'), 'lb')).toBe(lb);
    expect(fromShown(62.5, 'kg')).toBe(62.5);
    expect(fromShown(null, 'lb')).toBeNull();
  });
});
