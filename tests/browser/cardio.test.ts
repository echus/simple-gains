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

  // Digits fill from the right, as on a timer: 100 is 1m. A time alone can be ticked
  await card.getByLabel('Set 1 time').pressSequentially('100');
  await card.getByRole('button', { name: 'Set 1 done' }).click();
  await expect(card.getByLabel('Set 1 time')).toHaveText('1m');

  // Another part, made easy, then one press adds a hard and an easy part again
  await card.getByRole('button', { name: 'Add set to Treadmill' }).click();
  await card.getByRole('button', { name: /^Set 2 of Treadmill/ }).click();
  await card.getByLabel('Easy time').fill('130');
  await card.getByRole('button', { name: 'Add set to Treadmill' }).click();
  await expect(card.getByRole('button', { name: /of Treadmill\. Make it/ })).toHaveText(['Set 1', 'Easy', 'Set 2', 'Easy']);
  await expect.poll(() => card.locator('input.seconds').evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value))).toEqual(['1m 30s', '1m', '1m 30s']);

  // Done parts add up under the sets
  await card.getByLabel('Set 2 distance in km').fill('0.25');
  for (const name of ['Easy done', 'Set 2 done']) await card.getByRole('button', { name }).first().click();
  await expect(card.getByLabel('Done of Treadmill')).toHaveText('2 intervals · 3m 30s · 0.25 km');
  await expect(card.getByRole('link', { name: /^Best/ })).toHaveCount(0);
});

test('charts total time or distance, and lists cardio on its own tab with no best', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 10, 20, 18, 0) });
  await startWorkout(page);
  await addExercise(page, 'Treadmill');
  let card = exercise(page, 'Treadmill');
  await card.getByLabel('Set 1 time').fill('2000');
  await card.getByLabel('Set 1 distance in km').fill('3');
  await card.getByRole('button', { name: 'Set 1 done' }).click();
  await expect(card.getByLabel('Set 1 time')).toHaveText('20m'); // saved, before the page is left

  // Three days on, a new treadmill starts from last time
  await page.clock.setSystemTime(new Date(2026, 10, 23, 18, 0));
  await startWorkout(page);
  await addExercise(page, 'Treadmill');
  card = exercise(page, 'Treadmill');
  await expect(card.getByLabel('Set 1 time')).toHaveValue('20m');
  await card.getByLabel('Set 1 time').fill('2500');
  await card.getByRole('button', { name: 'Set 1 done' }).click();
  await card.getByRole('button', { name: 'Last time' }).click();
  await expect(card.locator('.past')).toContainText('20m · 3 km');

  await page.getByRole('link', { name: 'simple gains' }).click();
  await page.getByRole('link', { name: 'Exercises' }).click();
  await expect(page.getByRole('heading', { level: 2 })).toHaveText(['Cardio']); // one group, one section
  const row = page.getByRole('list', { name: 'Cardio' }).getByRole('link');
  await expect(row).toContainText('Treadmill');
  await expect(row).toContainText('2 sessions · last on Mon, Nov 23');
  await expect(row).not.toContainText('Best');
  await row.click();

  await expect(page.locator('.head .best')).toHaveCount(0);
  await expect(page.getByRole('img', { name: /^Total time each session/ })).toBeVisible();
  await page.getByRole('group', { name: 'Chart shows' }).getByRole('button', { name: 'Total distance' }).click();
  await expect(page.getByRole('img', { name: /^Total distance each session/ })).toBeVisible();
  await expect(page.getByRole('list', { name: 'Sessions' }).getByRole('listitem').first()).toContainText('25m · 3 km');
});

test('types a new time over one already filled in', async ({ page }) => {
  await startWorkout(page);
  await addExercise(page, 'Treadmill');
  const card = exercise(page, 'Treadmill');
  await card.getByLabel('Set 1 time').fill('100');
  await card.getByRole('button', { name: 'Add set to Treadmill' }).click();
  const time = card.getByLabel('Set 2 time');
  await expect(time).toHaveValue('1m');
  // It empties as it gets focus, its time grey behind, so the digits make a new time
  await time.click();
  await expect(time).toHaveValue('');
  await expect(time).toHaveAttribute('placeholder', '1m');
  await expect(card.getByRole('button', { name: 'Set 2 done' })).toBeEnabled();
  await time.pressSequentially('130');
  await time.press('Enter');
  await expect(time).toHaveValue('1m 30s');

  // Left without a key pressed, it keeps its time
  await time.click();
  await card.getByLabel('Set 2 distance in km').click();
  await expect(time).toHaveValue('1m 30s');
});

test('takes a swim in metres', async ({ page }) => {
  await startWorkout(page);
  await addExercise(page, 'Swimming');
  const card = exercise(page, 'Swimming');
  await card.getByLabel('Set 1 time').fill('1000');
  await card.getByLabel('Set 1 distance in m').fill('400');
  await card.getByRole('button', { name: 'Set 1 done' }).click();
  await expect(card.getByLabel('Done of Swimming')).toHaveText('10m · 400 m');
});

test('takes a time written with units or a dot, and shows it with units', async ({ page }) => {
  await startWorkout(page);
  await addExercise(page, 'Running');
  const card = exercise(page, 'Running');
  const time = card.getByLabel('Set 1 time');
  for (const [typed, shown] of [
    ['28.5 mins', '28m 30s'],
    ['1h 30m 5s', '1h 30m 5s'],
    ['1.20', '1m 20s'],
    ['1.5', '1m 30s'],
    ['1h', '1h'],
    ['30 seconds', '30s'],
  ]) {
    await time.fill(typed);
    await time.press('Enter');
    await expect(time).toHaveValue(shown);
  }
});
