import '../reset';
import { describe, expect, it } from 'vitest';
import { db } from '$lib/db';
import { loggedExercises } from '$lib/workouts/history';
import { addItem } from '$lib/workouts/items';
import { byPosition } from '$lib/workouts/order';
import { addSet, updateSet } from '$lib/workouts/sets';
import { newWorkout, planWorkout } from '$lib/workouts/workouts';

/** Adds an exercise to a workout with its sets as [weight, reps, done]. */
async function logged(workout: string, name: string, list: [number, number, boolean][]) {
  const item = await addItem(workout, name);
  for (let i = 1; i < list.length; i++) await addSet(item);
  const rows = (await db.sets.where('itemId').equals(item).toArray()).sort(byPosition);
  for (const [i, [weight, reps, done]] of list.entries()) await updateSet(rows[i].id, { weight, reps, done });
}

describe('loggedExercises', () => {
  it('lists each exercise once, the latest done first, with its sessions and best set', async () => {
    const early = await newWorkout(new Date(2026, 10, 20, 18, 0));
    await logged(early, 'Squat', [[100, 5, true]]);
    await logged(early, 'Bench press', [[60, 8, true]]);
    const late = await newWorkout(new Date(2026, 10, 23, 18, 0));
    await logged(late, 'squat', [[90, 8, true], [120, 1, false]]); // not done: not the best
    await logged(late, 'Squat', [[80, 5, true]]); // in the same workout twice: one session
    await logged(await planWorkout('2026-12-01'), 'Deadlift', [[140, 5, false]]); // still to come: left out
    await addItem(late); // not named yet: left out

    const list = await loggedExercises();
    expect(list.map((e) => [e.name, e.sessions, e.last, e.best && `${e.best.reps} × ${e.best.weight}`])).toEqual([
      ['Squat', 2, '2026-11-23', '5 × 100'], // the higher estimated max of 100 × 5 and 90 × 8
      ['Bench press', 1, '2026-11-20', '8 × 60'],
    ]);
    // Each session's best weight, oldest first, for the trend on Progress
    expect(list[0].bests).toEqual([
      { date: '2026-11-20', weight: 100 },
      { date: '2026-11-23', weight: 90 },
    ]);
  });
});
