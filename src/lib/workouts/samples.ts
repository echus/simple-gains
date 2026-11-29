import { generateKeyBetween } from 'fractional-indexing';
import { db } from '../db';
import type { Workout, WorkoutItem, WorkoutSet } from '../types';
import { addDays } from './blocks';
import { localDate } from './dates';
import { deleteWorkout } from './workouts';

// A few workouts shown on a first visit, so the list, last time and history show what the app
// does. They go once the user starts a workout of their own, connects sync or imports a file -
// or from the note over the list. Fixed ids, so the copies two new devices add merge into one.

const PREFIX = 'sample-';

// Two weeks of an upper and lower split, a little heavier the second week. kg, 3 sets each
const PLAN: { daysAgo: number; name: string; lifts: [exerciseId: string, name: string, reps: number, kg: number][] }[] = [
  { daysAgo: 9, name: 'Upper', lifts: [['barbell_bench_press', 'Bench press', 8, 60], ['barbell_row', 'Barbell row', 8, 50], ['overhead_press', 'Overhead press', 8, 35]] },
  { daysAgo: 7, name: 'Lower', lifts: [['barbell_back_squat', 'Squat', 5, 80], ['romanian_deadlift', 'Romanian deadlift', 8, 70]] },
  { daysAgo: 4, name: 'Upper', lifts: [['barbell_bench_press', 'Bench press', 8, 62.5], ['barbell_row', 'Barbell row', 8, 52.5], ['overhead_press', 'Overhead press', 8, 37.5]] },
  { daysAgo: 2, name: 'Lower', lifts: [['barbell_back_squat', 'Squat', 5, 85], ['romanian_deadlift', 'Romanian deadlift', 8, 72.5]] },
];

export const isSample = (w: Pick<Workout, 'id'>) => w.id.startsWith(PREFIX);

/** Once per device, on a first visit: no workouts and sync not connected. */
export async function addSamples(now = new Date()): Promise<void> {
  await db.transaction('rw', [db.workouts, db.items, db.sets, db.settings], async () => {
    if (await db.settings.get('samples')) return;
    await db.settings.put({ key: 'samples', value: '1' });
    const syncing = (await db.settings.bulkGet(['drive', 'webdav'])).some(Boolean);
    if ((await db.workouts.count()) > 0 || syncing) return;

    const today = localDate(now);
    for (const [w, plan] of PLAN.entries()) {
      const date = addDays(today, -plan.daysAgo);
      const start = new Date(`${date}T18:00`);
      const workout: Workout = {
        id: `${PREFIX}${w + 1}`,
        date,
        time: '18:00',
        name: plan.name,
        notes: '',
        createdAt: start.toISOString(),
        updatedAt: start.toISOString(),
        lastActivityAt: new Date(start.getTime() + 50 * 60_000).toISOString(),
      };
      const items: WorkoutItem[] = [];
      const sets: WorkoutSet[] = [];
      let itemPosition: string | null = null;
      for (const [i, [exerciseId, name, reps, weight]] of plan.lifts.entries()) {
        itemPosition = generateKeyBetween(itemPosition, null);
        const item = { id: `${workout.id}-${i + 1}`, workoutId: workout.id, exerciseId, nameAsTyped: name, position: itemPosition, notes: '' };
        items.push(item);
        let setPosition: string | null = null;
        for (let s = 1; s <= 3; s++) {
          setPosition = generateKeyBetween(setPosition, null);
          sets.push({ id: `${item.id}-${s}`, itemId: item.id, position: setPosition, weight, reps, isWarmup: false, done: true });
        }
      }
      await db.workouts.add(workout);
      await db.items.bulkAdd(items);
      await db.sets.bulkAdd(sets);
    }
  });
}

/** Deletes the sample workouts, as a normal delete, so it syncs. */
export async function removeSamples(): Promise<void> {
  const samples = await db.workouts.where('id').startsWith(PREFIX).primaryKeys();
  for (const id of samples) await deleteWorkout(id);
}
