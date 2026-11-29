import { db } from '../db';
import { normalise } from './normalise';

/**
 * Saves a typed name as an alias of an exercise, so next time it's an exact match. One alias
 * points to one exercise: a later pick of another moves it. Past workouts keep theirs. Call
 * inside a transaction with the aliases table.
 */
export async function saveAlias(name: string, exerciseId: string): Promise<void> {
  const key = normalise(name);
  if (key) await db.aliases.put({ name: key, exerciseId });
}
