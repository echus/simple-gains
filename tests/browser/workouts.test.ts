import { expect, test } from '@playwright/test';
import { addExercise, exercise, makeTemplate, startWorkout, toTab, calendarFromWeek } from './helpers.ts';

// Workouts to start any time: archived and brought back, kept from a session, updated from one,
// and the one due next on Today with no block

test('archives a workout from its menu, undone from the toast, and brought back from Archived', async ({ page }) => {
  await page.goto('/');
  await makeTemplate(page, 'Arms', [['Curl', '12', '10']]);
  await page.getByRole('link', { name: /^Arms/ }).click();
  await page.getByRole('button', { name: 'More for workout' }).click();
  await page.getByRole('menuitem', { name: 'Archive workout' }).click();

  // Gone from Plan, with a toast to undo it
  await expect(page.getByRole('button', { name: 'New workout' })).toBeVisible();
  await expect(page.getByRole('link', { name: /^Arms/ })).toHaveCount(0);
  await page.getByRole('status').filter({ hasText: 'Archived Arms' }).getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('link', { name: /^Arms/ })).toBeVisible();

  // Again, and back from Archived
  await page.getByRole('link', { name: /^Arms/ }).click();
  await page.getByRole('button', { name: 'More for workout' }).click();
  await page.getByRole('menuitem', { name: 'Archive workout' }).click();
  await page.getByRole('link', { name: /^Archived workouts/ }).click();
  await expect(page.getByRole('heading', { name: 'Archived workouts' })).toBeVisible();
  await page.getByRole('button', { name: 'Unarchive Arms' }).click();
  await expect(page.getByText('No archived workouts.')).toBeVisible();
  await toTab(page, 'Plan');
  await expect(page.getByRole('link', { name: /^Arms/ })).toBeVisible();
});

test('keeps a session as a workout, and updates it from a later one', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 10, 23, 18, 0) });
  await startWorkout(page);
  await page.getByLabel('Session name').fill('Arms');
  await addExercise(page, 'Curl');
  await exercise(page, 'Curl').getByLabel('Set 1 weight in kg').fill('12');
  await exercise(page, 'Curl').getByLabel('Set 1 reps').fill('10');
  await page.getByRole('button', { name: 'More for session' }).click();
  await page.getByRole('menuitem', { name: 'Save as workout' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Saved as a workout' })).toBeVisible();
  // Now from it: its menu updates it in place of saving another
  await page.getByRole('button', { name: 'More for session' }).click();
  await expect(page.getByRole('menuitem', { name: 'Update Arms' })).toBeVisible();
  await page.keyboard.press('Escape');

  // Three days on, heavier, from Plan
  await page.clock.setSystemTime(new Date(2026, 10, 26, 18, 0));
  await toTab(page, 'Plan');
  await page.getByRole('button', { name: 'Start Arms' }).click();
  await exercise(page, 'Curl').getByLabel('Set 1 weight in kg').fill('14');
  await page.getByRole('button', { name: 'More for session' }).click();
  // Under Add note, and it asks first
  await expect(page.getByRole('menuitem')).toHaveText(['Finish session', 'Add note', 'Update Arms', 'Delete session']);
  await page.getByRole('menuitem', { name: 'Update Arms' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Updated Arms' })).toHaveCount(0);
  await page.getByRole('menuitem', { name: 'Replace Arms with this session?' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Updated Arms' })).toBeVisible();

  await toTab(page, 'Plan');
  await page.getByRole('link', { name: /^Arms/ }).click();
  await expect(exercise(page, 'Curl').getByLabel('Set 1 weight in kg')).toHaveValue('14');
});

test('puts the workout due next on Today, with no block', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 10, 23, 18, 0) });
  await page.goto('/');
  await makeTemplate(page, 'Upper', [['Bench press', '60', '8']]);
  await makeTemplate(page, 'Lower', [['Squat', '100', '5']]);
  // Upper on Monday, Lower on Tuesday: on Wednesday, Upper is due
  for (const [day, name, lift] of [[23, 'Upper', 'Bench press'], [24, 'Lower', 'Squat']] as const) {
    await page.clock.setSystemTime(new Date(2026, 10, day, 18, 0));
    await toTab(page, 'Plan');
    await page.getByRole('button', { name: `Start ${name}` }).click();
    await page.getByRole('button', { name: 'Set 1 done' }).click();
    await expect(page.getByRole('button', { name: `Open ${lift}` })).toContainText('1 set');
  }
  await page.clock.setSystemTime(new Date(2026, 10, 25, 18, 0));
  await page.goto('/');
  await expect(page.getByText('Up next · last done Mon, Nov 23')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Upper' })).toBeVisible();
  await page.getByRole('button', { name: 'Start Upper' }).click();
  await expect(page.getByLabel('Session name')).toHaveValue('Upper');
});

test('drops a session started from a workout and left untouched', async ({ page }) => {
  await page.goto('/');
  await makeTemplate(page, 'Arms', [['Curl', '12', '10']]);
  await page.getByRole('button', { name: 'Start Arms' }).click();
  await expect(page.getByLabel('Session time')).toHaveText('Planned');
  await page.getByRole('link', { name: 'Today' }).click();
  await expect(page.getByRole('heading', { name: 'Nothing planned' })).toBeVisible();
  await calendarFromWeek(page);
  await expect(page.getByRole('heading', { name: /^No sessions on/ })).toBeVisible();
});
