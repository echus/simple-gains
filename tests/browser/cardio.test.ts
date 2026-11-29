import { expect, test } from '@playwright/test';
import { addExercise, exercise, startWorkout } from './helpers.ts';

// Cardio: time and distance in place of weight and reps, easy parts, intervals added a round at a
// time, and its own tab on the list of exercises

test('logs intervals by time, easy parts between, added a round at a time', async ({ page }) => {
  await startWorkout(page);
  await addExercise(page, 'Treadmill');
  const card = exercise(page, 'Treadmill');
  await expect(card.getByLabel('Set 1 time')).toBeVisible();
  await expect(card.getByLabel('Set 1 distance in km')).toBeVisible();
  await expect(card.getByLabel('Set 1 weight in kg')).toHaveCount(0);

  // Digits fill from the right, as on a timer: 100 is 1:00. A time alone can be ticked
  await card.getByLabel('Set 1 time').pressSequentially('100');
  await card.getByRole('button', { name: 'Set 1 done' }).click();
  await expect(card.getByLabel('Set 1 time')).toHaveText('1:00');

  // Another part, made easy, then one press adds a hard and an easy part again
  await card.getByRole('button', { name: 'Add set to Treadmill' }).click();
  await card.getByRole('button', { name: /^Set 2 of Treadmill/ }).click();
  await card.getByLabel('Easy time').fill('130');
  await card.getByRole('button', { name: 'Add set to Treadmill' }).click();
  await expect(card.getByRole('button', { name: /of Treadmill\. Make it/ })).toHaveText(['Set 1', 'Easy', 'Set 2', 'Easy']);
  await expect.poll(() => card.locator('input.seconds').evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value))).toEqual(['1:30', '1:00', '1:30']);

  // Done parts add up under the sets
  await card.getByLabel('Set 2 distance in km').fill('0.25');
  for (const name of ['Easy done', 'Set 2 done']) await card.getByRole('button', { name }).first().click();
  await expect(card.getByLabel('Done of Treadmill')).toHaveText('2 intervals · 3:30 · 0.25 km');
  await expect(card.getByRole('link', { name: /^Best/ })).toHaveCount(0);
});
