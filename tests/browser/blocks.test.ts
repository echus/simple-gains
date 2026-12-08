import { expect, test, type Page } from '@playwright/test';
import { addToDay, exercise, makeTemplate, toTab } from './helpers.ts';

// A training block: a workout made on Plan, a block repeating it, planned on the calendar,
// changed and deleted

/** Plan's Blocks half, from the tab bar. */
async function blocksTab(page: Page) {
  await toTab(page, 'Plan');
  await page.getByRole('button', { name: 'Blocks', exact: true }).click();
}

/** The calendar, from This week on Today. */
async function calendar(page: Page) {
  await toTab(page, 'Today');
  await page.getByRole('link', { name: /^This week/ }).click();
}

test('plans a block from a workout, changes it, then deletes it', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 10, 29, 18, 0) }); // a Sunday
  await page.goto('/');
  await makeTemplate(page, 'Upper A', [['Squat', '100', '5']]);

  await page.getByRole('button', { name: 'Blocks', exact: true }).click();
  await page.getByRole('link', { name: 'New block' }).click();
  await page.getByLabel('Block name').fill('Hypertrophy');
  // Enter ends the edit, and stays on the block
  await page.getByLabel('Block name').press('Enter');
  await expect(page.getByLabel('Block name')).not.toBeFocused();
  await expect(page.getByLabel('Block name')).toHaveValue('Hypertrophy');
  // Its status flips with a tap anywhere on the toggle, and back
  const active = page.getByRole('switch', { name: 'Active' });
  await expect(active).toHaveAttribute('aria-checked', 'true');
  await active.click({ position: { x: 4, y: 4 } });
  await expect(active).toHaveAttribute('aria-checked', 'false');
  await expect(page.getByLabel('Starts')).toHaveCount(0);
  await active.click();
  await expect(active).toHaveAttribute('aria-checked', 'true');
  // 4 weeks to begin with
  for (let i = 0; i < 2; i++) await page.getByRole('button', { name: 'Fewer weeks' }).click();
  await expect(page.getByText('2 weeks')).toBeVisible();
  await expect(page.getByLabel('Starts')).toHaveValue('2026-11-30'); // next Monday
  await addToDay(page, 'Monday', 'Upper A');
  await addToDay(page, 'Thursday', 'Upper A');
  // Once a day: on it already, it isn't offered again
  await page.getByRole('button', { name: 'Add a workout on Thursday' }).click();
  await expect(page.getByRole('menu', { name: 'Workouts for Thursday' })).toContainText('Every workout is on this day');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: /^Upper A on Thursday/ })).toHaveCount(1);
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('link', { name: 'New block' })).toBeVisible(); // saved, back on Plan

  const row = page.getByRole('list', { name: 'Blocks' }).getByRole('link');
  await expect(row).toContainText('Hypertrophy');
  await expect(page.getByLabel('Hypertrophy starts')).toHaveValue('2026-11-30');
  await expect(page.getByRole('switch', { name: 'Hypertrophy active' })).toHaveAttribute('aria-checked', 'true');

  // Four planned sessions, and the block's name under the month
  await calendar(page);
  await page.getByRole('button', { name: 'Next month' }).click();
  for (const day of ['Thursday,? December 3', 'Monday,? December 7', 'Thursday,? December 10'])
    await expect(page.getByRole('button', { name: new RegExp(`^1 planned session on ${day}$`) })).toBeVisible();
  await expect(page.getByRole('list', { name: 'Blocks' })).toContainText('Hypertrophy · starts');
  await page.getByRole('button', { name: /^1 planned session on Thursday,? December 10$/ }).click();
  await page.getByRole('list', { name: 'Sessions' }).getByRole('link').click();
  await expect(page.getByLabel('Session time')).toHaveText('Planned');
  await expect(exercise(page, 'Squat').getByLabel('Set 1 weight in kg')).toHaveValue('100');

  // Thursdays become rest
  await page.getByRole('link', { name: 'Today' }).click();
  await blocksTab(page);
  await page.getByRole('list', { name: 'Blocks' }).getByRole('link').click();
  await page.getByRole('button', { name: 'Take Upper A off Thursday' }).click();
  await expect(page.getByRole('listitem', { name: 'Thursday' })).not.toContainText('Upper A');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('link', { name: 'New block' })).toBeVisible(); // saved, back on Plan
  await calendar(page); // still on December
  await expect(page.getByRole('button', { name: /^Nothing on Thursday,? December 3$/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^1 planned session on Monday,? December 7$/ })).toBeVisible();

  // Deleting takes its planned sessions with it
  await blocksTab(page);
  await page.getByRole('list', { name: 'Blocks' }).getByRole('link').click();
  await page.getByRole('button', { name: 'Delete block' }).click();
  await page.getByRole('button', { name: 'Delete block and its planned sessions?' }).click();
  await expect(page.getByRole('link', { name: 'New block' })).toBeVisible(); // back on Plan
  await expect(page.getByRole('list', { name: 'Blocks' })).toHaveCount(0);
  await calendar(page);
  await expect(page.getByRole('button', { name: /^Nothing on Monday,? December 7$/ })).toBeVisible();
});

test('starts a workout from Today with nothing planned, and from Plan', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Start a session' })).toBeVisible(); // a first visit
  await makeTemplate(page, 'Upper A', [['Squat', '100', '5']]);

  await page.getByRole('link', { name: 'Today' }).click();
  await expect(page.getByRole('heading', { name: 'Nothing planned' })).toBeVisible();
  await page.getByRole('button', { name: 'Start Upper A' }).click();
  // Planned for today, with the workout's exercises and sets, until a set changes
  await expect(page.getByLabel('Session name')).toHaveValue('Upper A');
  await expect(page.getByLabel('Session time')).toHaveText('Planned');
  await expect(exercise(page, 'Squat').getByLabel('Set 1 weight in kg')).toHaveValue('100');
  await exercise(page, 'Squat').getByLabel('Set 1 reps').fill('6');
  await expect(page.getByLabel('Session time')).not.toHaveText('Planned');

  // Plan starts one too, from its play button
  await page.getByRole('link', { name: 'Today' }).click();
  await toTab(page, 'Plan');
  await page.getByRole('button', { name: 'Start Upper A' }).click();
  await expect(page.getByLabel('Session time')).toHaveText('Planned'); // a second, still to start
});

test("lists the running block's other workouts under Other workout, with their day", async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 10, 30, 18, 0) }); // a Monday
  await page.goto('/');
  await makeTemplate(page, 'Upper A', [['Bench press', '60', '8']]);
  await makeTemplate(page, 'Arms', [['Curl', '12', '10']]);
  await page.getByRole('button', { name: 'Blocks', exact: true }).click();
  await page.getByRole('link', { name: 'New block' }).click();
  await page.getByLabel('Block name').fill('Hypertrophy');
  await expect(page.getByLabel('Starts')).toHaveValue('2026-11-30'); // today
  await addToDay(page, 'Monday', 'Upper A');
  await addToDay(page, 'Wednesday', 'Arms');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('link', { name: 'New block' })).toBeVisible(); // saved, back on Plan

  await toTab(page, 'Today');
  await expect(page.getByRole('link', { name: 'Start Upper A' })).toBeVisible();
  await page.getByRole('button', { name: 'Other workout' }).click();
  const menu = page.getByRole('menu', { name: 'Other workout' });
  await expect(menu.getByRole('menuitem')).toHaveText([/^Arms\s*Wed/, /^All workouts/, /^Start empty/]);
  await menu.getByRole('menuitem', { name: /^Arms/ }).click();
  await expect(page.getByLabel('Session name')).toHaveValue('Arms');
});

test('switches a block on and off and moves its start from the list, one block running at a time', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 11, 2, 18, 0) }); // a Wednesday
  await page.goto('/');
  await makeTemplate(page, 'Upper A', [['Bench press', '60', '8']]);
  for (const name of ['Hypertrophy', 'Strength']) {
    await blocksTab(page);
    await page.getByRole('link', { name: 'New block' }).click();
    await page.getByLabel('Block name').fill(name);
    await addToDay(page, 'Monday', 'Upper A');
    await page.getByRole('switch', { name: 'Active' }).click(); // inactive to begin with
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('link', { name: 'New block' })).toBeVisible();
  }

  // On from the list: from next Monday. Moved back to this week, it runs
  await page.getByRole('switch', { name: 'Hypertrophy active' }).click();
  const toast = (text: string) => page.getByRole('status').filter({ hasText: text });
  await expect(toast('Hypertrophy starts Mon, Dec 7')).toBeVisible();
  await expect(page.getByLabel('Hypertrophy starts')).toHaveValue('2026-12-07');
  await page.getByLabel('Hypertrophy starts').fill('2026-11-30');
  await expect(page.getByRole('link', { name: 'Edit Hypertrophy' })).toBeVisible(); // the running card
  await expect(page.getByText('Week 1 of 4')).toBeVisible();

  // Another on: the running one ends the Sunday before, and Undo puts both back
  await page.getByRole('switch', { name: 'Strength active' }).click();
  await expect(toast('Strength starts Mon, Dec 7. Hypertrophy now ends Sun, Dec 6')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Edit Strength' })).toHaveCount(0); // to come, not running
  await expect(page.getByRole('switch', { name: 'Hypertrophy active' })).toHaveAttribute('aria-checked', 'true');
  await toast('Strength starts').getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('switch', { name: 'Strength active' })).toHaveAttribute('aria-checked', 'false');
  await expect(page.getByText('Week 1 of 4')).toBeVisible();

  // Off: no dates
  await page.getByRole('switch', { name: 'Hypertrophy active' }).click();
  await expect(toast('Hypertrophy made inactive')).toBeVisible();
  await expect(page.getByLabel('Hypertrophy starts')).toHaveCount(0);
  await expect(page.getByRole('list', { name: 'Blocks' })).toContainText('Not scheduled');
});
