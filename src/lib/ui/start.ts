import { planFromSaved } from '../workouts/blocks';
import { isSample, removeSamples } from '../workouts/samples';
import { listWorkouts, newWorkout, placeInDay } from '../workouts/workouts';
import { go, workoutPath } from './routes.svelte';

// Starting a session today and opening it: empty, or from a workout - a planned copy of it,
// which starts on its first change (see planFromSaved). The sample sessions go once one of the
// user's own starts

/** Opens a session by its id, at its day's link. */
export async function openSession(id: string) {
  const place = (await placeInDay(id))!;
  go(workoutPath(place.date, place.n));
}

/** Starts a session today - from the workout `savedId`, or empty - and opens it. */
export async function startSession(savedId?: string) {
  if ((await listWorkouts()).some((w) => isSample(w.workout))) await removeSamples();
  await openSession(savedId ? await planFromSaved(savedId) : await newWorkout());
}
