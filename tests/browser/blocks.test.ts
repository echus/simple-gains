import { expect, test } from '@playwright/test';
import { addToDay, exercise, makeTemplate } from './helpers.ts';

// A training block: a template made on Plan, a block repeating it, planned on the calendar,
// changed and deleted

test('plans a block from a template, changes it, then deletes it', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 10, 29, 18, 0) }); // a Sunday
  await page.goto('/');
  await makeTemplate(page, 'Upper A', [['Squat', '100', '5']]);

  await page.getByRole('link', { name: 'New block' }).click();
  await page.getByLabel('Block name').fill('Hypertrophy');
  // 4 weeks to begin with
  for (let i = 0; i < 2; i++) await page.getByRole('button', { name: 'Fewer weeks' }).click();
  await expect(page.getByText('2 weeks')).toBeVisible();
  await expect(page.getByLabel('Starts')).toHaveValue('2026-11-30'); // next Monday
  await addToDay(page, 'Monday', 'Upper A');
  // A few letters, finished in grey, and Tab takes it
  await page.getByRole('button', { name: 'Add a workout template on Thursday' }).click();
  await page.keyboard.type('upp');
  await expect(page.locator('.ghost')).toHaveText('upper A');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: /^Upper A on Thursday/ })).toBeVisible();
  // Once a day: on it already, it isn't found again
  await page.keyboard.type('upp');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: /^Upper A on Thursday/ })).toHaveCount(1);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Save' }).click();

  const card = page.getByRole('list', { name: 'Blocks' }).getByRole('link');
  await expect(card).toContainText('Hypertrophy');
  await expect(card).toContainText('Upper A');
  await expect(card).toContainText('Starts Mon, Nov 30');
  await expect(card.getByRole('img')).toHaveAttribute('aria-label', 'On Mon, Thu');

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
  await expect(page.getByRole('listitem', { name: 'Thursday' })).not.toContainText('Upper A');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('list', { name: 'Blocks' }).getByRole('link').getByRole('img')).toHaveAttribute('aria-label', 'On Mon');
  await page.getByRole('link', { name: 'simple gains' }).click(); // still on December
  await expect(page.getByRole('button', { name: /^Nothing on Thursday,? December 3$/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^1 planned workout on Monday,? December 7$/ })).toBeVisible();

  // Deleting takes its planned workouts with it
  await page.getByRole('list', { name: 'Blocks' }).getByRole('link').click();
  await page.getByRole('button', { name: 'Delete block' }).click();
  await page.getByRole('button', { name: 'Delete block and its planned workouts?' }).click();
  await expect(page.getByRole('heading', { name: 'Blocks' })).toBeVisible(); // back on Plan
  await expect(page.getByRole('list', { name: 'Blocks' })).toHaveCount(0);
  await page.getByRole('link', { name: 'simple gains' }).click();
  await expect(page.getByRole('button', { name: /^Nothing on Monday,? December 7$/ })).toBeVisible();
});

test('starts a workout from a template with the caret beside New workout', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'New workout' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Start from a workout template' })).toHaveCount(0);
  await makeTemplate(page, 'Upper A', [['Squat', '100', '5']]);

  await page.getByRole('link', { name: 'simple gains' }).click();
  await page.getByRole('button', { name: 'Start from a workout template' }).click();
  await page.getByRole('menuitem', { name: /Upper A/ }).click();
  // Planned for today, with the template's exercises and sets, until a set changes
  await expect(page.getByLabel('Workout name')).toHaveValue('Upper A');
  await expect(page.getByLabel('Workout time')).toHaveText('Planned');
  await expect(exercise(page, 'Squat').getByLabel('Set 1 weight in kg')).toHaveValue('100');
  await exercise(page, 'Squat').getByLabel('Set 1 reps').fill('6');
  await expect(page.getByLabel('Workout time')).not.toHaveText('Planned');
});

test("lists the running block's templates first, the rest behind More templates", async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 10, 30, 18, 0) }); // a Monday
  await page.goto('/');
  await makeTemplate(page, 'Upper A', [['Bench press', '60', '8']]);
  await makeTemplate(page, 'Arms', [['Curl', '12', '10']]);
  await page.getByRole('link', { name: 'New block' }).click();
  await page.getByLabel('Block name').fill('Hypertrophy');
  await expect(page.getByLabel('Starts')).toHaveValue('2026-11-30'); // today
  await addToDay(page, 'Monday', 'Upper A');
  await page.getByRole('button', { name: 'Save' }).click();

  await page.getByRole('link', { name: 'simple gains' }).click();
  await page.getByRole('button', { name: 'Start from a workout template' }).click();
  const menu = page.getByRole('menu', { name: 'Workout templates' });
  await expect(menu.getByRole('menuitem')).toHaveText([/^Upper A/, 'More templates']);
  await menu.getByRole('menuitem', { name: 'More templates' }).click();
  await expect(menu.getByRole('menuitem')).toHaveText([/^Upper A/, /^Arms/]);
  await menu.getByRole('menuitem', { name: /^Arms/ }).click();
  await expect(page.getByLabel('Workout name')).toHaveValue('Arms');
});
