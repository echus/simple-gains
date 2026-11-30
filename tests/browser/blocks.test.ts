import { expect, test } from '@playwright/test';
import { exercise, makeTemplate } from './helpers.ts';

// A training block: a template made on Plan, a block repeating it, planned on the calendar,
// changed and deleted

test('plans a block from a template, changes it, then deletes it', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 10, 29, 18, 0) }); // a Sunday
  await page.goto('/');
  await makeTemplate(page, 'Upper A', [['Squat', '100', '5']]);

  await page.getByRole('tab', { name: 'Blocks' }).click();
  await page.getByRole('link', { name: 'New block' }).click();
  await page.getByLabel('Name').fill('Hypertrophy');
  await page.getByLabel('Weeks').fill('2');
  await expect(page.getByLabel('Starts')).toHaveValue('2026-11-30'); // next Monday
  // Added twice, it spreads over the week: Monday and Thursday
  for (let i = 0; i < 2; i++) await page.getByLabel('Templates to add').getByRole('button', { name: 'Upper A' }).click();
  await expect(page.getByRole('listitem', { name: 'Monday' })).toContainText('Upper A');
  await expect(page.getByRole('listitem', { name: 'Thursday' })).toContainText('Upper A');
  await page.getByRole('button', { name: 'Save' }).click();

  const card = page.getByRole('list', { name: 'Blocks' }).getByRole('link');
  await expect(card).toContainText('Hypertrophy');
  await expect(card).toContainText('Mon Upper A, Thu Upper A');

  // Four planned workouts, with a band under the block's weeks and its name under the month
  await page.getByRole('link', { name: 'simple gains' }).click();
  await page.getByRole('button', { name: 'Next month' }).click();
  for (const day of ['Thursday,? December 3', 'Monday,? December 7', 'Thursday,? December 10'])
    await expect(page.getByRole('button', { name: new RegExp(`^1 planned workout on ${day}$`) })).toBeVisible();
  await expect(page.getByRole('list', { name: 'Blocks' })).toContainText('Hypertrophy · starts');
  await page.getByRole('button', { name: /^1 planned workout on Thursday,? December 10$/ }).click();
  await page.getByRole('list', { name: 'Workouts' }).getByRole('link').click();
  await expect(page.getByLabel('Workout time')).toHaveText('Planned');
  await expect(exercise(page, 'Squat').getByLabel('Set 1 weight in kg')).toHaveValue('100');

  // Thursdays become rest
  await page.getByRole('link', { name: 'simple gains' }).click();
  await page.getByRole('list', { name: 'Blocks' }).getByRole('link').click();
  await page.getByRole('button', { name: 'Take Upper A off Thursday' }).click();
  await expect(page.getByRole('listitem', { name: 'Thursday' })).toContainText('Rest');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('list', { name: 'Blocks' }).getByRole('link')).toContainText('Mon Upper A');
  await page.getByRole('link', { name: 'simple gains' }).click(); // still on December
  await expect(page.getByRole('button', { name: /^Nothing on Thursday,? December 3$/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^1 planned workout on Monday,? December 7$/ })).toBeVisible();

  // Deleting takes its planned workouts with it
  await page.getByRole('list', { name: 'Blocks' }).getByRole('link').click();
  await page.getByRole('button', { name: 'Delete block' }).click();
  await page.getByRole('button', { name: 'Delete block and its planned workouts?' }).click();
  await expect(page.getByText('A block repeats templates')).toBeVisible();
  await page.getByRole('link', { name: 'simple gains' }).click();
  await expect(page.getByRole('button', { name: /^Nothing on Monday,? December 7$/ })).toBeVisible();
});
