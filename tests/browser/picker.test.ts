import { expect, test, type Page } from '@playwright/test';
import { addExercise, exercise, startWorkout } from './helpers.ts';

// Exercise names are matched without asking: the card keeps the name as typed. It asks only
// when the name could be more than one exercise already logged

/** A workout on a day with each exercise's one set done. */
async function logged(page: Page, day: number, names: string[]) {
  await page.clock.setSystemTime(new Date(2026, 10, day, 18, 0));
  await startWorkout(page);
  for (const name of names) {
    await addExercise(page, name);
    const card = exercise(page, name);
    await card.getByLabel('Set 1 weight in kg').fill('20');
    await card.getByLabel('Set 1 reps').fill('10');
    await card.getByRole('button', { name: 'Set 1 done' }).click();
    await expect(card.getByRole('button', { name: 'Set 1 done' })).toHaveAttribute('aria-pressed', 'true');
  }
}

test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 10, 20, 18, 0) });
});

test('links a known name silently, keeping it as typed', async ({ page }) => {
  await logged(page, 20, ['Romanian deadlift']);
  await page.clock.setSystemTime(new Date(2026, 10, 26, 18, 0));
  await startWorkout(page);
  await addExercise(page, 'RDL');
  await expect(exercise(page, 'RDL').locator('.last-line')).toHaveText('Last time · 10 × 20 kg');
  await expect(page.getByRole('listbox')).toHaveCount(0);
  await expect(page.getByRole('group', { name: /^Which exercise/ })).toHaveCount(0);
});

test('asks which, when a name could be two exercises already logged, and only once', async ({ page }) => {
  await logged(page, 20, ['Dumbbell shoulder press', 'Machine shoulder press']);
  await page.clock.setSystemTime(new Date(2026, 10, 26, 18, 0));
  await startWorkout(page);
  await addExercise(page, 'shoulder press');
  const ask = exercise(page, 'shoulder press').getByRole('group', { name: 'Which exercise is shoulder press?' });
  await expect(ask).toContainText('could be either of two exercises');
  await ask.getByRole('button', { name: 'Dumbbell shoulder press' }).click();
  await expect(ask).toHaveCount(0);
  await expect(exercise(page, 'shoulder press').locator('.last-line')).toBeVisible();

  // Answered once: the next "shoulder press" is that exercise
  await page.clock.setSystemTime(new Date(2026, 10, 28, 18, 0));
  await startWorkout(page);
  await addExercise(page, 'Shoulder presses');
  await expect(page.getByRole('group', { name: /^Which exercise/ })).toHaveCount(0);
  await expect(exercise(page, 'Shoulder presses').locator('.last-line')).toBeVisible();
});

test('asks, rather than assumes, when a name looks like the one exercise logged', async ({ page }) => {
  await logged(page, 20, ['Dumbbell shoulder press']);
  await page.clock.setSystemTime(new Date(2026, 10, 26, 18, 0));
  await startWorkout(page);
  await addExercise(page, 'shoulder press');
  const card = exercise(page, 'shoulder press');
  const ask = card.getByRole('group', { name: 'Which exercise is shoulder press?' });
  await expect(ask).toContainText('Is “shoulder press” the same exercise as Dumbbell shoulder press?');
  // Not linked until answered: no best set from the dumbbell one
  await expect(card.locator('.last-line')).toHaveCount(0);
  await ask.getByRole('button', { name: "No, it's its own" }).click();
  await expect(ask).toHaveCount(0);
  await expect(card.locator('.last-line')).toHaveCount(0);
});

test("keeps a name it can't place as an exercise of its own, found again next time", async ({ page }) => {
  await logged(page, 20, ['My cable thing']);
  await page.clock.setSystemTime(new Date(2026, 10, 26, 18, 0));
  await startWorkout(page);
  await addExercise(page, 'my cable things');
  await expect(page.getByRole('group', { name: /^Which exercise/ })).toHaveCount(0);
  await expect(exercise(page, 'my cable things').locator('.last-line')).toHaveText('Last time · 10 × 20 kg');
});
