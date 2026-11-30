import { expect, test } from '@playwright/test';
import { addExercise, exercise, startWorkout } from './helpers.ts';

// A planned workout: coming up on Plan, listed on its day, and started on the day

test('lists a block\'s workouts as coming up, and starts one on its day', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 10, 29, 18, 0) }); // a Sunday
  await startWorkout(page);
  await page.getByLabel('Workout name').fill('Upper A');
  await addExercise(page, 'Squat');
  await exercise(page, 'Squat').getByLabel('Set 1 weight in kg').fill('100');
  await exercise(page, 'Squat').getByLabel('Set 1 reps').fill('5');

  await page.getByRole('link', { name: 'simple gains' }).click();
  await page.getByRole('link', { name: 'Plan' }).click();
  await page.getByRole('link', { name: 'New block' }).click();
  await page.getByLabel('Weeks').fill('1');
  await page.getByRole('combobox', { name: 'Thursday' }).selectOption({ label: 'Upper A · Sun, Nov 29' });
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('list', { name: 'Coming up' }).getByRole('link')).toContainText('Squat');

  // A later day picked on the calendar lists it, and New workout still starts one today
  await page.getByRole('link', { name: 'simple gains' }).click();
  await page.getByRole('button', { name: 'Next month' }).click();
  await page.getByRole('button', { name: /^1 planned workout on Thursday,? December 3$/ }).click();
  await expect(page.getByRole('list', { name: 'Workouts' })).toContainText('Planned');
  await expect(page.getByRole('button', { name: 'New workout' })).toBeVisible();

  // On the day, its first change starts it
  await page.clock.setSystemTime(new Date(2026, 11, 3, 18, 0));
  await page.reload();
  await page.getByRole('list', { name: 'Workouts' }).getByRole('link').click();
  await expect(page).toHaveURL(/#\/2026-12-03$/);
  await expect(page.getByLabel('Workout time')).toHaveText('Planned');
  await page.getByRole('button', { name: 'Set 1 done' }).click();
  await expect(page.getByLabel('Workout time')).toHaveText(/^\d+:\d{2}$/);
});
