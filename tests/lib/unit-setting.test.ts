import './reset';
import { describe, expect, it } from 'vitest';
import { loadUnits, savedUnit, setUnits, units } from '$lib/unit-setting.svelte';

describe('setUnits', () => {
  it('is kept and read back at startup, kg until picked', async () => {
    expect(await savedUnit()).toBe('kg');
    await setUnits('lb');
    expect(await savedUnit()).toBe('lb');
    units.value = 'kg';
    await loadUnits();
    expect(units.value).toBe('lb');
  });
});
