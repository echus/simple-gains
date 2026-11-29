import { expect, test, type Page } from '@playwright/test';
import { exercise, startWorkout } from './helpers.ts';

// The picker under an exercise's name: the exercises a name may be, then Create

async function typeName(page: Page, name: string) {
  await page.getByRole('button', { name: 'Add exercise' }).click();
  await expect(exercise(page, 'new exercise').getByLabel('Exercise name')).toBeFocused();
  await page.keyboard.type(name);
}

const picker = (page: Page) => page.getByRole('listbox', { name: /^Exercises for/ });

test('takes a clear match on Enter, keeping the name as typed', async ({ page }) => {
  await startWorkout(page);
  await typeName(page, 'RDL');
  await expect(picker(page).getByRole('option', { name: 'Romanian deadlift', exact: true })).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Enter');
  await expect(picker(page)).toHaveCount(0);
  await expect(exercise(page, 'RDL')).toBeVisible();
});

test('leaves an unclear name as its own exercise on Enter, with the matches listed', async ({ page }) => {
  await startWorkout(page);
  await typeName(page, 'shoulder press');
  await expect(picker(page).getByRole('option', { name: 'Dumbbell shoulder press' })).toBeVisible();
  await expect(picker(page).getByRole('option', { name: 'Create “shoulder press”' })).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Enter');
  await expect(exercise(page, 'shoulder press')).toBeVisible();
});

test('takes a tapped match by its own name, and the typed name finds it next time', async ({ page }) => {
  await startWorkout(page);
  await typeName(page, 'bench');
  await picker(page).getByRole('option', { name: 'Bench press', exact: true }).click();
  await expect(exercise(page, 'Bench press')).toBeVisible();

  // "bench" is now that exercise's alias: a clear match
  await typeName(page, 'bench');
  await expect(picker(page).getByRole('option', { name: 'Bench press', exact: true })).toHaveAttribute('aria-selected', 'true');
});

test('moves through the list with the arrow keys', async ({ page }) => {
  await startWorkout(page);
  await typeName(page, 'curl');
  const options = picker(page).getByRole('option');
  // The list for the whole name, its matches in, Create active
  await expect(picker(page).getByRole('option', { name: 'Barbell curl' })).toBeVisible();
  await expect(picker(page).getByRole('option', { name: 'Create “curl”' })).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('ArrowDown'); // round to the first
  await expect(options.first()).toHaveAttribute('aria-selected', 'true');
  const first = (await options.first().textContent())!.trim();
  await page.keyboard.press('Enter');
  await expect(exercise(page, first)).toBeVisible();
});
