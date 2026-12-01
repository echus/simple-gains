import './reset';
import { expect, it } from 'vitest';
import { db } from '$lib/db';
import { deleteAllData } from '$lib/delete-all';
import { saveAlias } from '$lib/exercises/aliases';
import { saveBlock } from '$lib/workouts/blocks';
import { addItem } from '$lib/workouts/items';
import { newSaved } from '$lib/workouts/saved';
import { newWorkout, updateWorkout } from '$lib/workouts/workouts';

it('deletes every workout, template, block, custom exercise and alias, keeping settings, and records each delete for sync', async () => {
  const workout = await newWorkout(new Date(2026, 10, 20, 18, 5));
  await addItem(workout, 'Zercher squat'); // a custom exercise
  await saveAlias('Benchie', 'barbell_bench_press');
  const template = await newSaved();
  await updateWorkout(template, { name: 'Upper A' });
  await addItem(template, 'Bench press');
  await saveBlock({ name: 'Strength', start: '', weeks: 4, days: [{ weekday: 1, from: template }] });
  await db.settings.put({ key: 'unit', value: 'lb' });
  expect(await db.exercises.count()).toBeGreaterThan(0);

  await deleteAllData();

  for (const table of [db.workouts, db.items, db.sets, db.blocks, db.exercises, db.aliases]) expect(await table.count()).toBe(0);
  expect(await db.settings.get('unit')).toEqual({ key: 'unit', value: 'lb' });
  const deleted = (await db.changes.toArray()).filter((c) => c.deleted).map((c) => c.table);
  expect(new Set(deleted)).toEqual(new Set(['workouts', 'items', 'sets', 'blocks', 'exercises', 'aliases']));
});
