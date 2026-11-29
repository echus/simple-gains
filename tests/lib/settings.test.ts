import './reset';
import { describe, expect, it } from 'vitest';
import { db } from '$lib/db';
import { defaultUnit, loadUnits, setUnits, units } from '$lib/settings.svelte';
import { addItem } from '$lib/workouts/items';
import { updateSet } from '$lib/workouts/sets';
import { newWorkout } from '$lib/workouts/workouts';

describe('setUnits', () => {
  it('is kept, and new exercises use it', async () => {
    await setUnits('lb');
    expect(await defaultUnit()).toBe('lb');
    units.value = 'kg';
    await loadUnits();
    expect(units.value).toBe('lb');
    const itemId = await addItem(await newWorkout(), 'Squat');
    expect((await db.sets.where('itemId').equals(itemId).first())!.unit).toBe('lb');
  });

  it('switches sets with no weight yet, and leaves ones with a weight', async () => {
    const id = await newWorkout();
    const filled = await addItem(id, 'Squat');
    const blank = await addItem(id, 'Leg curl');
    const [set] = await db.sets.where('itemId').equals(filled).toArray();
    await updateSet(set.id, { weight: 100 });
    await setUnits('lb');
    expect((await db.sets.where('itemId').equals(filled).first())!.unit).toBe('kg');
    expect((await db.sets.where('itemId').equals(blank).first())!.unit).toBe('lb');
  });
});
