import { expect, test } from '@playwright/test';
import { addExercise, exercise, startWorkout } from './helpers.ts';

// Planning a workout on a later day from Plan - blank or a copy - and doing it on the day

test('plans a workout on a later day, then starts it on its day', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 10, 29, 20, 0) });
  await page.goto('/');
  await page.getByRole('link', { name: 'Plan' }).click();
  const form = page.getByRole('form', { name: 'Plan a workout' });
  await expect(form.getByLabel('Day')).toHaveValue('2026-11-30'); // tomorrow
  await form.getByLabel('Day').fill('2026-12-03');
  await form.getByRole('button', { name: 'Plan a workout' }).click();
  await expect(page).toHaveURL(/#\/2026-12-03$/);
  await expect(page.getByLabel('Workout time')).toHaveText('Planned');
  await addExercise(page, 'Squat');
  await exercise(page, 'Squat').getByLabel('Set 1 weight in kg').fill('100');
  await exercise(page, 'Squat').getByLabel('Set 1 reps').fill('5');
  await expect(page.getByLabel('Workout time')).toHaveText('Planned'); // planning doesn't start it

  // Around the app by its own links: WebKit can wait forever on a goto that only changes the #
  await page.getByRole('link', { name: 'simple gains' }).click();
  await page.getByRole('link', { name: 'Plan' }).click();
  await expect(page.getByRole('list', { name: 'Coming up' }).getByRole('link')).toContainText('Squat');
  await page.getByRole('link', { name: 'simple gains' }).click();
  await page.getByRole('button', { name: 'Next month' }).click();
  await expect(page.getByRole('button', { name: /^1 planned workout on Thursday,? December 3$/ })).toBeVisible();

  // A later day picked on the calendar lists it, and New workout still starts one today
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

test('plans a copy of an earlier workout', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 10, 29, 18, 0) });
  await startWorkout(page);
  await page.getByLabel('Workout name').fill('Upper A');
  await addExercise(page, 'Bench press');
  await exercise(page, 'Bench press').getByLabel('Set 1 weight in kg').fill('60');
  await exercise(page, 'Bench press').getByLabel('Set 1 reps').fill('8');
  await exercise(page, 'Bench press').getByRole('button', { name: 'Set 1 done' }).click();

  await page.getByRole('link', { name: 'simple gains' }).click();
  await page.getByRole('link', { name: 'Plan' }).click();
  const form = page.getByRole('form', { name: 'Plan a workout' });
  await form.getByRole('combobox').selectOption({ label: 'Upper A · Sun, Nov 29' });
  await form.getByRole('button', { name: 'Plan a workout' }).click();
  await expect(page).toHaveURL(/#\/2026-11-30$/);
  await expect(page.getByLabel('Workout name')).toHaveValue('Upper A');
  await expect(page.getByLabel('Workout time')).toHaveText('Planned');
  await expect(exercise(page, 'Bench press').getByLabel('Set 1 weight in kg')).toHaveValue('60');
  await expect(exercise(page, 'Bench press').getByRole('button', { name: 'Set 1 done' })).toHaveAttribute('aria-pressed', 'false');
});
