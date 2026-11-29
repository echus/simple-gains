import { expect, test } from '@playwright/test';
import { addExercise, exercise } from './helpers.ts';

// Planning a workout on a later day, and doing it on the day

test('plans a workout on a later day, then starts it on its day', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 10, 29, 20, 0) });
  await page.goto('/');
  await page.getByRole('button', { name: 'Next month' }).click();
  await page.getByRole('button', { name: /^Nothing on Thursday,? December 3$/ }).click();
  await page.getByRole('button', { name: 'Plan a workout on Thu, Dec 3' }).click();
  await expect(page).toHaveURL(/#\/2026-12-03$/);
  await expect(page.getByLabel('Workout time')).toHaveText('Planned');
  await addExercise(page, 'Squat');
  await exercise(page, 'Squat').getByLabel('Set 1 weight in kg').fill('100');
  await exercise(page, 'Squat').getByLabel('Set 1 reps').fill('5');
  await expect(page.getByLabel('Workout time')).toHaveText('Planned'); // planning doesn't start it

  // Around the app by its own links: WebKit can wait forever on a goto that only changes the #
  // The calendar stays on December while the app is open
  await page.getByRole('link', { name: 'simple gains' }).click();
  await page.getByRole('button', { name: 'Show every workout in December' }).click();
  await expect(page.getByRole('button', { name: /^1 planned workout on Thursday,? December 3$/ })).toBeVisible();
  await expect(page.getByRole('list', { name: 'Workouts' })).toContainText('Planned');

  // On the day, its first change starts it
  await page.clock.setSystemTime(new Date(2026, 11, 3, 18, 0));
  await page.reload();
  await page.getByRole('list', { name: 'Workouts' }).getByRole('link').click();
  await expect(page).toHaveURL(/#\/2026-12-03$/);
  await expect(page.getByLabel('Workout time')).toHaveText('Planned');
  await page.getByRole('button', { name: 'Set 1 done' }).click();
  await expect(page.getByLabel('Workout time')).toHaveText(/^\d+:\d{2}$/);
});
