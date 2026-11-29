import '../reset';
import { describe, expect, it } from 'vitest';
import { db } from '$lib/db';
import { lastTime } from '$lib/workouts/last-time';
import { addSamples, removeSamples } from '$lib/workouts/samples';
import { newWorkout } from '$lib/workouts/workouts';

const NOW = new Date(2026, 10, 30, 12, 0);

describe('sample workouts', () => {
  it('adds four done workouts once, that last time knows', async () => {
    await addSamples(NOW);
    expect((await db.workouts.toArray()).map((w) => w.date).sort()).toEqual(['2026-11-21', '2026-11-23', '2026-11-26', '2026-11-28']);
    expect(await lastTime('barbell_bench_press', 'none')).toMatchObject({ date: '2026-11-26' });
    await removeSamples();
    await addSamples(NOW);
    expect(await db.workouts.count()).toBe(0);
  });

  it('adds none where there are workouts already', async () => {
    await newWorkout(NOW);
    await addSamples(NOW);
    expect(await db.workouts.count()).toBe(1);
  });

  it('removes them with their exercises and sets', async () => {
    await addSamples(NOW);
    await removeSamples();
    expect([await db.workouts.count(), await db.items.count(), await db.sets.count()]).toEqual([0, 0, 0]);
  });
});
