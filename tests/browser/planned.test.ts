import { expect, test, type Page } from '@playwright/test';
import { activateBlock, addExercise, addToDay, exercise, makeTemplate, startWorkout, toTab, calendarFromWeek } from './helpers.ts';

// Workouts to repeat (templates in the code): a plan with a range of reps, a block repeating
// it, a change to the plan reaching the copies not started, and a copy started on its day

const calendar = calendarFromWeek;

/** A half of Plan, from the tab bar. */
async function plan(page: Page, half: 'Workouts' | 'Blocks') {
  await toTab(page, 'Plan');
  await page.getByRole('button', { name: half, exact: true }).click();
}

test('plans from a workout with a range of reps, and starts it on its day', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 10, 29, 18, 0) }); // a Sunday
  await page.goto('/');
  await makeTemplate(page, 'Upper A', [['Bench press', '60', '10-12']]);
  await expect(page.getByRole('link', { name: /^Upper A\s*Not done yet/ })).toBeVisible();

  // Not in the calendar or the exercises logged
  await calendar(page);
  await page.getByRole('button', { name: 'Show every session in November' }).click();
  await expect(page.getByText('No sessions in November')).toBeVisible();

  await plan(page, 'Blocks');
  await page.getByRole('link', { name: 'New block' }).click();
  await addToDay(page, 'Monday', 'Upper A');
  // Dragged to Thursday
  await page.getByRole('button', { name: /^Upper A on Monday/ }).dragTo(page.getByRole('listitem', { name: 'Thursday' }));
  await expect(page.getByRole('listitem', { name: 'Thursday' })).toContainText('Upper A');
  await expect(page.getByRole('listitem', { name: 'Monday' })).not.toContainText('Upper A');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('link', { name: 'New block' })).toBeVisible(); // saved, back on Plan
  await activateBlock(page, 'Block', '2026-11-30', 2); // from next Monday

  // The plan changes: 8-10 reps. Its copies not started follow it
  await plan(page, 'Workouts');
  await page.getByRole('link', { name: /^Upper A/ }).click();
  await expect(page.getByLabel('Session time')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Set 1 done' })).toHaveCount(0);
  await expect(exercise(page, 'Bench press').getByLabel('Set 1 reps')).toHaveValue('10–12');
  await exercise(page, 'Bench press').getByLabel('Set 1 reps').fill('8-10');
  await page.getByRole('link', { name: 'Done' }).click();
  await expect(page.getByRole('button', { name: 'New workout' })).toBeVisible(); // back on Plan
  // The copy has it before the clock moves on - a reload straight after Done could cut off the write
  await calendar(page);
  await page.getByRole('button', { name: 'Next month' }).click();
  await page.getByRole('button', { name: /^1 planned session on Thursday,? December 3$/ }).click();
  // Planned, not done: said in the line over the list, and a dashed card
  await expect(page.getByRole('heading', { name: /^1 planned session on / })).toBeVisible();
  await expect(page.getByRole('list', { name: 'Sessions' }).getByRole('listitem')).toHaveClass(/\bplanned\b/);
  await page.getByRole('list', { name: 'Sessions' }).getByRole('link').click();
  await expect(exercise(page, 'Bench press').getByLabel('Set 1 reps')).toHaveAttribute('placeholder', '8–10');

  // On its day it's Today's card, and the copy shows the range until the reps done are typed
  await page.clock.setSystemTime(new Date(2026, 11, 3, 18, 0));
  await page.goto('/');
  await expect(page.getByText(/^Thursday (3 Dec|Dec 3)$/)).toBeVisible();
  await page.getByRole('link', { name: 'Start Upper A' }).click();
  await expect(page.getByLabel('Session time')).toHaveText('Planned');
  const reps = exercise(page, 'Bench press').getByLabel('Set 1 reps');
  await expect(reps).toHaveValue('');
  await expect(reps).toHaveAttribute('placeholder', '8–10');
  // Ticked with no reps typed: the top of the range
  await exercise(page, 'Bench press').getByRole('button', { name: 'Set 1 done' }).click();
  await expect(page.getByLabel('Session time')).toHaveText(/^\d+:\d{2}$/);
  await expect(exercise(page, 'Bench press')).toContainText('10 × 60 kg'); // folded: its only set done
});

test('shows the planned reps again once the ones typed are cleared', async ({ page }) => {
  await page.goto('/');
  await makeTemplate(page, 'Upper A', [['Bench press', '60', '8']]);
  await page.getByRole('button', { name: 'Start Upper A' }).click();
  const reps = exercise(page, 'Bench press').getByLabel('Set 1 reps');
  await expect(reps).toHaveValue('8');
  await reps.click();
  await page.keyboard.type('12');
  await expect(reps).toHaveValue('12');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Backspace');
  await expect(reps).toHaveValue('');
  await expect(reps).toHaveAttribute('placeholder', '8');
  // Left empty it isn't done, and a tick takes the planned reps
  await reps.blur();
  const tick = exercise(page, 'Bench press').getByRole('button', { name: 'Set 1 done' });
  await expect(tick).toHaveAttribute('aria-pressed', 'false');
  await expect(reps).toHaveAttribute('placeholder', '8');
  await tick.click();
  await expect(exercise(page, 'Bench press')).toContainText('8 × 60 kg');
});

test('keeps a planned day changed by hand until its workout changes', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 10, 29, 18, 0) }); // a Sunday
  await page.goto('/');
  await makeTemplate(page, 'Upper A', [['Bench press', '60', '8']]);
  await page.getByRole('button', { name: 'Blocks', exact: true }).click();
  await page.getByRole('link', { name: 'New block' }).click();
  await addToDay(page, 'Monday', 'Upper A');
  // Moved to Thursday with the arrow keys, a day at a time
  await page.getByRole('button', { name: /^Upper A on Monday/ }).focus();
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('button', { name: /^Upper A on Thursday/ })).toBeFocused();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('link', { name: 'New block' })).toBeVisible(); // saved, back on Plan
  await activateBlock(page, 'Block', '2026-11-30', 1); // next week only

  // Thursday lighter, by hand
  // The calendar keeps its month and day picked while the app is open: only the first visit picks
  let picked = false;
  const thursday = async () => {
    await calendar(page);
    if (!picked) {
      await page.getByRole('button', { name: 'Next month' }).click();
      await page.getByRole('button', { name: /^1 planned session on Thursday,? December 3$/ }).click();
      picked = true;
    }
    await page.getByRole('list', { name: 'Sessions' }).getByRole('link').click();
    return exercise(page, 'Bench press').getByLabel('Set 1 weight in kg');
  };
  await (await thursday()).fill('50');

  // The workout opened and left as it was: Thursday keeps its weight
  await page.getByRole('link', { name: 'Today' }).click();
  await plan(page, 'Workouts');
  await page.getByRole('link', { name: /^Upper A/ }).click();
  await page.getByRole('link', { name: 'Done' }).click();
  await expect(await thursday()).toHaveValue('50');

  // Changed: Thursday takes the plan again
  await page.getByRole('link', { name: 'Today' }).click();
  await plan(page, 'Workouts');
  await page.getByRole('link', { name: /^Upper A/ }).click();
  await exercise(page, 'Bench press').getByLabel('Set 1 weight in kg').fill('65');
  await page.getByRole('link', { name: 'Done' }).click();
  await expect(await thursday()).toHaveValue('65');
});

test('names the blocks that repeat a workout before deleting it', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 10, 29, 18, 0) }); // a Sunday
  await page.goto('/');
  await makeTemplate(page, 'Upper A', [['Bench press', '60', '8']]);
  await page.getByRole('button', { name: 'Blocks', exact: true }).click();
  await page.getByRole('link', { name: 'New block' }).click();
  await page.getByLabel('Block name').fill('Hypertrophy');
  await addToDay(page, 'Monday', 'Upper A');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('link', { name: 'New block' })).toBeVisible(); // saved, back on Plan

  await page.getByRole('button', { name: 'Workouts', exact: true }).click();
  await page.getByRole('link', { name: /^Upper A/ }).click();
  await expect(page.getByText('Workout · Mondays in Hypertrophy')).toBeVisible();
  await page.getByRole('button', { name: 'More for workout' }).click();
  await page.getByRole('menuitem', { name: 'Delete workout' }).click();
  await page.getByRole('menuitem', { name: 'Delete? Hypertrophy will rest on its days' }).click();
  await expect(page.getByRole('button', { name: 'New workout' })).toBeVisible(); // back on Plan
  await expect(page.getByRole('link', { name: /^Upper A/ })).toHaveCount(0);
});

test("puts today's planned session first, and the one done earlier under it", async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 10, 30, 7, 0) }); // a Monday
  await startWorkout(page);
  await page.getByLabel('Session name').fill('Morning run');
  await addExercise(page, 'Running');
  await exercise(page, 'Running').getByLabel('Set 1 time').fill('3000');
  await exercise(page, 'Running').getByRole('button', { name: 'Set 1 done' }).click();
  await expect(exercise(page, 'Running').getByLabel('Set 1 time')).toHaveText('30m');
  await page.getByRole('link', { name: 'Today' }).click();
  await page.clock.fastForward(3 * 60 * 60_000); // ended two hours after its last change

  await makeTemplate(page, 'Upper A', [['Bench press', '60', '8']]);
  await page.getByRole('button', { name: 'Blocks', exact: true }).click();
  await page.getByRole('link', { name: 'New block' }).click();
  await addToDay(page, 'Monday', 'Upper A');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('link', { name: 'New block' })).toBeVisible(); // saved, back on Plan
  await activateBlock(page, 'Block'); // from today, a Monday

  await toTab(page, 'Today');
  await expect(page.getByRole('link', { name: 'Start Upper A' })).toBeVisible();
  const also = page.getByRole('list', { name: 'Also today' });
  await expect(also).toContainText('Morning run');
});
