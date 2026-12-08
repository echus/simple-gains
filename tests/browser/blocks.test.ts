import { expect, test, type Page } from '@playwright/test';
import { activateBlock, addToDay, exercise, makeTemplate, toTab } from './helpers.ts';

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
  // Its dates are set on Plan, not here
  await expect(page.getByLabel('Starts')).toHaveCount(0);
  await addToDay(page, 'Monday', 'Upper A');
  await addToDay(page, 'Thursday', 'Upper A');
  // Once a day: on it already, it isn't offered again
  await page.getByRole('button', { name: 'Add a workout on Thursday' }).click();
  await expect(page.getByRole('menu', { name: 'Workouts for Thursday' })).toContainText('Every workout is on this day');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: /^Upper A on Thursday/ })).toHaveCount(1);
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('link', { name: 'New block' })).toBeVisible(); // saved, back on Plan
  // Till it's in the box, a row with its name and week, which opens it
  const listed = page.getByRole('list', { name: 'Blocks' }).getByRole('link', { name: /^Hypertrophy/ });
  await expect(listed.getByLabel('Trains Mon, Thu')).toBeVisible();
  await listed.click();
  await expect(page.getByLabel('Block name')).toHaveValue('Hypertrophy');
  await page.getByRole('link', { name: 'Plan' }).click();

  // In the box from next Monday, for 2 weeks: to come
  await activateBlock(page, 'Hypertrophy', '2026-11-30', 2);
  await expect(page.locator('[data-drop="active-block"]')).toContainText(/Hypertrophy\s*Not started yet · ends Sun, Dec 13/);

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
  await page.getByRole('link', { name: 'Edit Hypertrophy' }).click({ position: { x: 24, y: 24 } }); // on its name
  await page.getByRole('button', { name: 'Take Upper A off Thursday' }).click();
  await expect(page.getByRole('listitem', { name: 'Thursday' })).not.toContainText('Upper A');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('link', { name: 'New block' })).toBeVisible(); // saved, back on Plan
  await calendar(page); // still on December
  await expect(page.getByRole('button', { name: /^Nothing on Thursday,? December 3$/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^1 planned session on Monday,? December 7$/ })).toBeVisible();

  // Deleting takes its planned sessions with it
  await blocksTab(page);
  await page.getByRole('link', { name: 'Edit Hypertrophy' }).click({ position: { x: 24, y: 24 } }); // on its name
  await page.getByRole('button', { name: 'More for block' }).click();
  await page.getByRole('menuitem', { name: 'Delete block' }).click();
  await page.getByRole('menuitem', { name: 'Delete block and its planned sessions?' }).click();
  await expect(page.getByRole('link', { name: 'New block' })).toBeVisible(); // back on Plan
  await expect(page.locator('[data-drop="active-block"]')).toContainText('No active block');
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
  await addToDay(page, 'Monday', 'Upper A');
  await addToDay(page, 'Wednesday', 'Arms');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('link', { name: 'New block' })).toBeVisible(); // saved, back on Plan
  await activateBlock(page, 'Hypertrophy'); // from today, a Monday

  await toTab(page, 'Today');
  await expect(page.getByRole('link', { name: 'Start Upper A' })).toBeVisible();
  await page.getByRole('button', { name: 'Other workout' }).click();
  const menu = page.getByRole('menu', { name: 'Other workout' });
  await expect(menu.getByRole('menuitem')).toHaveText([/^Arms\s*Wed/, /^All workouts/, /^Start empty/]);
  await menu.getByRole('menuitem', { name: /^Arms/ }).click();
  await expect(page.getByLabel('Session name')).toHaveValue('Arms');
});

test('makes a block active by dragging it into the box, one at a time, and sets its dates there', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 11, 2, 18, 0) }); // a Wednesday
  await page.goto('/');
  await makeTemplate(page, 'Upper A', [['Bench press', '60', '8']]);
  for (const name of ['Hypertrophy', 'Strength']) {
    await blocksTab(page);
    await page.getByRole('link', { name: 'New block' }).click();
    await page.getByLabel('Block name').fill(name);
    await addToDay(page, 'Monday', 'Upper A');
    await page.getByRole('button', { name: 'Save' }).click(); // inactive till it's in the box
    await expect(page.getByRole('link', { name: 'New block' })).toBeVisible();
  }
  const box = page.locator('[data-drop="active-block"]');
  const toast = (text: string) => page.getByRole('status').filter({ hasText: text });
  const row = (name: string) => page.getByRole('list', { name: 'Blocks' }).getByRole('link', { name: new RegExp(`^${name}`) });
  await expect(box).toContainText('No active block');

  // Dropped in the box: active from this week
  await row('Hypertrophy').dragTo(box);
  await expect(toast('Hypertrophy active from Mon, Nov 30')).toBeVisible();
  await expect(box).toContainText('Week 1 of 4');
  await expect(page.getByLabel('Hypertrophy starts')).toHaveValue('2026-11-30');
  await expect(page.getByLabel('Hypertrophy weeks')).toHaveValue('4');

  // Made shorter
  await page.getByLabel('Hypertrophy weeks').selectOption('3');
  await expect(toast('Hypertrophy runs 3 weeks, to Sun, Dec 20')).toBeVisible();
  await expect(box).toContainText('Week 1 of 3');

  // Another in its place: the first ends before it, and Undo puts both back
  await row('Strength').dragTo(box);
  await expect(toast('Strength active from Mon, Nov 30. Hypertrophy made inactive')).toBeVisible();
  await expect(box).toContainText('Strength');
  await toast('Strength active').getByRole('button', { name: 'Undo' }).click();
  await expect(box).toContainText('Hypertrophy');
  await expect(box).toContainText('Week 1 of 3');

  // Taken out: no active block
  await page.getByRole('button', { name: 'More for Hypertrophy' }).click();
  await page.getByRole('menuitem', { name: 'Make inactive' }).click();
  await expect(toast('Hypertrophy made inactive')).toBeVisible();
  await expect(box).toContainText('No active block');
});

test('makes a block active held by a finger and dragged into the box', async ({ page, browserName, hasTouch }) => {
  test.skip(!(hasTouch && browserName === 'chromium'), 'Touch through Chromium only');
  await page.goto('/');
  await makeTemplate(page, 'Upper A', [['Bench press', '60', '8']]);
  await blocksTab(page);
  await page.getByRole('link', { name: 'New block' }).click();
  await page.getByLabel('Block name').fill('Hypertrophy');
  await page.getByRole('button', { name: 'Save' }).click();
  const box = page.locator('[data-drop="active-block"]');
  await expect(box).toContainText('No active block');

  // Held, then dragged: the page doesn't scroll and the row lands in the box
  const from = (await page.getByRole('list', { name: 'Blocks' }).getByRole('link').boundingBox())!;
  const to = (await box.boundingBox())!;
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x: number, y: number) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const [x, y] = [from.x + 40, from.y + from.height / 2];
  await touch('touchStart', x, y);
  await page.waitForTimeout(500); // past the hold
  for (let i = 1; i <= 10; i++) await touch('touchMove', x, y + ((to.y + to.height / 2 - y) * i) / 10);
  await touch('touchEnd', x, to.y + to.height / 2);
  await cdp.detach();
  await expect(box).toContainText('Hypertrophy');
  await expect(box).toContainText(/Week 1 of 4/);
});

test('makes a block active from its row menu by keyboard, focus following it to the box', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 10, 30, 18, 0) }); // a Monday
  await page.goto('/');
  await makeTemplate(page, 'Upper A', [['Bench press', '60', '8']]);
  await blocksTab(page);
  await page.getByRole('link', { name: 'New block' }).click();
  await page.getByLabel('Block name').fill('Hypertrophy');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('link', { name: 'New block' })).toBeVisible();

  await page.getByRole('button', { name: 'More for Hypertrophy' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('menuitem', { name: 'Make active' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('status').filter({ hasText: 'Hypertrophy active from Mon, Nov 30' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Edit Hypertrophy' })).toBeFocused(); // followed to the box
  await expect(page.locator('[data-drop="active-block"]')).toContainText('Week 1 of 4');
});

test('archives and deletes a block from its row menu, Delete asking first', async ({ page }) => {
  await page.goto('/');
  await makeTemplate(page, 'Upper A', [['Bench press', '60', '8']]);
  for (const name of ['Strength', 'Base']) {
    await blocksTab(page);
    await page.getByRole('link', { name: 'New block' }).click();
    await page.getByLabel('Block name').fill(name);
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('link', { name: 'New block' })).toBeVisible();
  }
  const rows = page.getByRole('list', { name: 'Blocks' }).getByRole('link');
  await page.getByRole('button', { name: 'More for Strength' }).click();
  await page.getByRole('menuitem', { name: 'Archive block' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Archived Strength' })).toBeVisible();
  await expect(rows).toHaveCount(1);

  await page.getByRole('button', { name: 'More for Base' }).click();
  await page.getByRole('menuitem', { name: 'Delete block' }).click();
  await page.getByRole('menuitem', { name: 'Delete Base?' }).click();
  await expect(page.getByRole('list', { name: 'Blocks' })).toHaveCount(0);
  await expect(page.locator('[data-drop="active-block"]')).toContainText('No active block');
});

test("archives the active block from its card's menu, asking first", async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 10, 30, 18, 0) }); // a Monday
  await page.goto('/');
  await makeTemplate(page, 'Upper A', [['Bench press', '60', '8']]);
  await blocksTab(page);
  await page.getByRole('link', { name: 'New block' }).click();
  await page.getByLabel('Block name').fill('Hypertrophy');
  await addToDay(page, 'Monday', 'Upper A');
  await page.getByRole('button', { name: 'Save' }).click();
  await activateBlock(page, 'Hypertrophy');

  await page.getByRole('button', { name: 'More for Hypertrophy' }).click();
  await expect(page.getByRole('menuitem', { name: 'Make inactive' })).toBeVisible();
  await page.getByRole('menuitem', { name: 'Archive block' }).click();
  await page.getByRole('menuitem', { name: 'Archive? Its planned sessions go' }).click();
  await expect(page.locator('[data-drop="active-block"]')).toContainText('No active block');
  await page.getByRole('status').filter({ hasText: 'Archived Hypertrophy' }).getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('[data-drop="active-block"]')).toContainText('Week 1 of 4');
});

test('opens a block or a workout whose id has dashes, as one made by hand may', async ({ page }) => {
  await page.goto('/#/plan/made-by-hand');
  await expect(page.getByText('No block here. It may have been deleted.')).toBeVisible();
  await page.goto('/#/w/made-by-hand');
  await expect(page.getByRole('link', { name: 'Plan' }).first()).toBeVisible(); // the editor's way back, not Today
  await expect(page.getByRole('navigation', { name: 'Sections' })).toHaveCount(0);
});

test('archives a block from its menu, asking first while it is active, and undoes it', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 10, 30, 18, 0) }); // a Monday
  await page.goto('/');
  await makeTemplate(page, 'Upper A', [['Bench press', '60', '8']]);
  for (const name of ['Hypertrophy', 'Strength']) {
    await blocksTab(page);
    await page.getByRole('link', { name: 'New block' }).click();
    await page.getByLabel('Block name').fill(name);
    await addToDay(page, 'Monday', 'Upper A');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('link', { name: 'New block' })).toBeVisible();
  }
  await activateBlock(page, 'Hypertrophy');

  // Not active: archived at once
  await page.getByRole('list', { name: 'Blocks' }).getByRole('link', { name: /^Strength/ }).click();
  await page.getByRole('button', { name: 'More for block' }).click();
  await page.getByRole('menuitem', { name: 'Archive block' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Archived Strength' })).toBeVisible();
  await expect(page.getByRole('link', { name: /^Archived blocks/ })).toContainText('1');

  // Active: asked first, and back in the box on an undo
  await page.getByRole('link', { name: 'Edit Hypertrophy' }).click({ position: { x: 24, y: 24 } });
  await page.getByRole('button', { name: 'More for block' }).click();
  await page.getByRole('menuitem', { name: 'Archive block' }).click();
  await page.getByRole('menuitem', { name: 'Archive? Its planned sessions go' }).click();
  await expect(page.locator('[data-drop="active-block"]')).toContainText('No active block');
  await page.getByRole('status').filter({ hasText: 'Archived Hypertrophy' }).getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('[data-drop="active-block"]')).toContainText('Week 1 of 4');
});

test('stays on Plan when a block dragged is let go outside the box', async ({ page }) => {
  await page.goto('/');
  await makeTemplate(page, 'Upper A', [['Bench press', '60', '8']]);
  await blocksTab(page);
  await page.getByRole('link', { name: 'New block' }).click();
  await page.getByLabel('Block name').fill('Strength');
  await page.getByRole('button', { name: 'Save' }).click();
  const row = page.getByRole('list', { name: 'Blocks' }).getByRole('link', { name: /^Strength/ });
  const { x, y, width, height } = (await row.boundingBox())!;
  await page.mouse.move(x + width / 2, y + height / 2);
  await page.mouse.down();
  await page.mouse.move(x + width / 2 + 20, y + height / 2 + 30, { steps: 5 });
  await page.mouse.move(x + width / 2, y + height / 2, { steps: 5 }); // back where it began, on its link
  await page.mouse.up();
  await page.waitForTimeout(300);
  await expect(page.getByRole('link', { name: 'New block' })).toBeVisible();
  await expect(page).toHaveURL(/#\/plan$/);
});
