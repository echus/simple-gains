import { expect, test } from '@playwright/test';
import { addExercise, exercise, newSession, openExercise, calendarFromWeek, openSettings, reloadSaved, reopenExercise, startWorkout, toTab } from './helpers.ts';

// Logging a workout in a real browser: the build works, and IndexedDB keeps every edit.

test('adds an empty exercise with the caret in its name', async ({ page }) => {
  await startWorkout(page);
  await page.getByRole('button', { name: 'Add exercise' }).click();
  const card = exercise(page, 'new exercise');
  const name = card.getByLabel('Exercise name');
  await expect(name).toBeFocused();
  await expect(name).toHaveAttribute('placeholder', 'Exercise name');
  await expect(card.getByLabel('Set 1 weight in kg')).toBeVisible();

  // Left without a name, it stays, and can be named later
  await name.blur();
  await expect(card).toBeVisible();
  await name.fill('Hip thrust');
  await name.press('Enter');
  await expect(exercise(page, 'Hip thrust')).toBeVisible();
});

test('keeps a logged set through a reload', async ({ page }) => {
  await startWorkout(page);
  await addExercise(page, 'Bench press');

  await page.getByLabel('Set 1 weight in kg').fill('62,5');
  await page.getByLabel('Set 1 reps').fill('8');
  const done = page.getByRole('button', { name: 'Set 1 done' });
  await done.click();
  // Its only set done: the card folds to its line, and opens again with a tap
  await expect(exercise(page, 'Bench press')).toContainText('1 set · 8 × 62.5 kg');
  await reopenExercise(page, 'Bench press');
  await expect(done).toHaveAttribute('aria-pressed', 'true');

  // Done: the numbers show as text, until it's unticked
  await expect(page.getByLabel('Set 1 weight', { exact: true })).toHaveText('62.5');
  await expect(page.getByLabel('Set 1 reps')).toHaveText('8');

  await reloadSaved(page);
  await reopenExercise(page, 'Bench press');
  await expect(page.getByLabel('Set 1 weight', { exact: true })).toHaveText('62.5');
  await expect(page.getByLabel('Set 1 reps')).toHaveText('8');
  await expect(done).toHaveAttribute('aria-pressed', 'true');

  await done.click();
  await expect(page.getByLabel('Set 1 weight in kg')).toHaveValue('62.5');
  await expect(page.getByLabel('Set 1 reps')).toHaveValue('8');
});

test('changes a done set after a double-click, and keeps it done', async ({ page }) => {
  await startWorkout(page);
  await addExercise(page, 'Squat');
  await page.getByLabel('Set 1 weight in kg').fill('100');
  await page.getByLabel('Set 1 reps').fill('5');
  const done = page.getByRole('button', { name: 'Set 1 done' });
  await done.click();
  await reopenExercise(page, 'Squat');
  const shown = page.getByLabel('Set 1 weight', { exact: true });
  await expect(shown).toHaveText('100');

  await shown.dblclick();
  const weight = page.getByLabel('Set 1 weight in kg');
  await expect(weight).toBeFocused();
  await weight.fill('105');
  await weight.press('Enter');
  await expect(shown).toHaveText('105');
  await expect(done).toHaveAttribute('aria-pressed', 'true');

  // Leaving the row ends it too
  await page.getByLabel('Set 1 reps').dblclick();
  await page.getByLabel('Set 1 reps').fill('6');
  await page.getByLabel('Session name').click();
  await expect(page.getByLabel('Set 1 reps')).toHaveText('6');
});

test('selects a number on a tap into its field, so typing replaces it', async ({ page, hasTouch }) => {
  await startWorkout(page);
  await addExercise(page, 'Squat');
  const weight = page.getByLabel('Set 1 weight in kg');
  const reps = page.getByLabel('Set 1 reps');
  const press = (field: typeof weight) => (hasTouch ? field.tap() : field.click());
  await weight.fill('100');
  await reps.fill('5');
  await press(weight);
  await page.keyboard.type('62.5');
  await expect(weight).toHaveValue('62.5');
  // On to the reps with Enter
  await page.keyboard.press('Enter');
  await expect(reps).toBeFocused();
  await page.keyboard.type('8');
  await expect(reps).toHaveValue('8');
  // A second press in the field puts the caret in it, the number no longer selected
  await press(weight);
  await page.waitForTimeout(600); // apart, so it's no double tap, which selects a word
  await press(weight);
  const selected = () => weight.evaluate((el: HTMLInputElement) => el.selectionEnd! - el.selectionStart!);
  await expect.poll(selected).toBe(0);
});

test('fills the sets below as the first is typed, in one undo step', async ({ page }) => {
  await startWorkout(page);
  await addExercise(page, 'Squat');
  await page.getByRole('button', { name: 'Add set to Squat' }).click();
  await expect(page.getByLabel('Set 2 weight in kg')).toBeVisible(); // the new row moves Add set down: not under the next click
  await page.getByRole('button', { name: 'Add set to Squat' }).click();
  await page.getByLabel('Set 1 weight in kg').pressSequentially('100');
  await page.getByLabel('Set 1 reps').pressSequentially('5');
  for (const n of [2, 3]) {
    await expect(page.getByLabel(`Set ${n} weight in kg`)).toHaveValue('100');
    await expect(page.getByLabel(`Set ${n} reps`)).toHaveValue('5');
  }
  // Both typed and the row left: it ticks itself, one more step to undo
  await page.getByLabel('Set 1 reps').blur();
  await expect(page.getByRole('button', { name: 'Set 1 done' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('button', { name: 'Set 1 done' })).toHaveAttribute('aria-pressed', 'false');
  await page.getByRole('button', { name: 'Undo' }).click();
  for (const n of [1, 2, 3]) await expect(page.getByLabel(`Set ${n} reps`)).toHaveValue('');
  await expect(page.getByLabel('Set 3 weight in kg')).toHaveValue('100');
});

test('ticks a set only once its weight and reps are in', async ({ page }) => {
  await startWorkout(page);
  await addExercise(page, 'Pull-up');
  const done = page.getByRole('button', { name: 'Set 1 done' });
  await expect(done).toBeDisabled();
  await page.getByLabel('Set 1 weight in kg').fill('0'); // bodyweight counts
  await expect(done).toBeDisabled();
  await page.getByLabel('Set 1 reps').fill('8');
  await expect(done).toBeEnabled();
  await done.click();
  await expect(done).toHaveAttribute('aria-pressed', 'true');
});

test('keeps one exercise open: the one with sets left, the next once it is done', async ({ page }) => {
  await startWorkout(page);
  await addExercise(page, 'Squat');
  await page.getByRole('button', { name: 'Add set to Squat' }).click();
  await page.getByLabel('Set 1 weight in kg').fill('100');
  await page.getByLabel('Set 1 reps').fill('5');
  await addExercise(page, 'Bench press');
  // The one just added is open, the other folded to its name and sets done. Set 1 had both
  // typed, so leaving it ticked it
  await expect(exercise(page, 'Squat')).toContainText('1/2 sets');
  await expect(page.getByRole('button', { name: 'More for Squat' })).toHaveCount(0);
  await exercise(page, 'Squat').getByRole('button', { name: 'Open Squat' }).click();
  await expect(exercise(page, 'Squat').getByLabel('Set 2 weight in kg')).toHaveValue('100');
  await expect(exercise(page, 'Bench press')).toContainText('0/1 sets');

  // Its last set done: it folds, green with its top set, and the next with sets left opens
  await exercise(page, 'Squat').getByRole('button', { name: 'Set 2 done' }).click();
  await expect(exercise(page, 'Squat')).toContainText('2 sets · 5 × 100 kg');
  await expect(exercise(page, 'Bench press').getByLabel('Set 1 weight in kg')).toBeVisible();
});

test('keeps what is typed while the write is on its way', async ({ page }) => {
  await startWorkout(page);
  await addExercise(page, 'Squat');
  const weight = page.getByLabel('Set 1 weight in kg');
  await weight.pressSequentially('102.5', { delay: 0 });
  await expect(weight).toHaveValue('102.5');
});

test('adds a set as a copy of the last, and numbers warm-ups apart', async ({ page }) => {
  await startWorkout(page);
  await addExercise(page, 'Squat');
  await page.getByLabel('Set 1 weight in kg').fill('60');
  await page.getByLabel('Set 1 reps').fill('5');
  await page.getByRole('button', { name: /^Set 1 of Squat/ }).click(); // now a warm-up

  await page.getByRole('button', { name: 'Add set to Squat' }).click();
  await expect(page.getByLabel('Warm-up weight in kg')).toHaveCount(2);
  await page.getByRole('button', { name: /^Warm-up of Squat/ }).last().click(); // a working set again
  await expect(page.getByLabel('Set 1 weight in kg')).toHaveValue('60');
  await expect(page.getByLabel('Set 1 reps')).toHaveValue('5');
});

test('switches every weight to imperial from the app menu, kept in kg underneath', async ({ page }) => {
  await startWorkout(page);
  await addExercise(page, 'Leg press');
  await page.getByLabel('Set 1 weight in kg').fill('100');
  await page.getByLabel('Set 1 reps').fill('10');
  await page.getByRole('button', { name: 'Set 1 done' }).click();
  await reopenExercise(page, 'Leg press');
  await page.getByRole('button', { name: 'Add set to Leg press' }).click();

  await page.goto('/#/settings');
  const units = page.getByRole('group', { name: 'Units' });
  await expect(units.getByRole('button', { name: 'Metric' })).toHaveAttribute('aria-pressed', 'true');
  await units.getByRole('button', { name: 'Imperial' }).click();
  await expect(units.getByRole('button', { name: 'Imperial' })).toHaveAttribute('aria-pressed', 'true');
  await page.goBack();

  // Every weight shows in lb, done or not
  const press = exercise(page, 'Leg press');
  await expect(press.getByLabel('Set 2 weight in lb')).toHaveValue('220.5');
  await expect(press.getByLabel('Set 1 weight')).toHaveText('220.5');
  // A weight typed in lb reads back as typed, and is kg once switched back
  await press.getByLabel('Set 2 weight in lb').fill('135');
  await press.getByLabel('Set 2 weight in lb').blur();
  await expect(press.getByLabel('Set 2 weight in lb')).toHaveValue('135');

  // And it stays
  await reloadSaved(page);
  await expect(exercise(page, 'Leg press').getByLabel('Set 2 weight in lb')).toHaveValue('135');
  await page.goto('/#/settings');
  await page.getByRole('group', { name: 'Units' }).getByRole('button', { name: 'Metric' }).click();
  await page.goBack();
  await expect(exercise(page, 'Leg press').getByLabel('Set 2 weight in kg')).toHaveValue('61.23');
});

test('shows a name from the day, the date and start time, and a running timer', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 10, 26, 18, 5) });
  await startWorkout(page);
  const name = page.getByLabel('Session name');
  await expect(name).toHaveValue('Thursday session'); // en-US, the test browsers' language
  await expect(page.getByText(/^Thu, Nov 26 · 6:05\sPM$/)).toBeVisible(); // \s: Chrome puts a narrow space before PM
  const timer = page.getByLabel('Session time');
  await expect(timer).toHaveText('0:00');
  // The name on the left, the date and timer on the right
  const x = async (l: typeof name) => (await l.boundingBox())!.x;
  expect(await x(name)).toBeLessThan(await x(timer));

  await addExercise(page, 'Squat');
  await page.clock.runFor(7 * 60_000 + 7_000);
  await expect(timer).toHaveText('7:07');
});

test('resumes a session for half an hour after Finish', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 10, 26, 18, 0) });
  await startWorkout(page);
  await addExercise(page, 'Squat');
  const timer = page.getByLabel('Session time');
  const resume = page.getByRole('button', { name: 'Resume workout' });
  const finish = async () => {
    await page.getByRole('button', { name: 'More for session' }).click();
    await page.getByRole('menuitem', { name: 'Finish session' }).click();
    await page.getByRole('region', { name: 'Done today' }).getByRole('link').click();
    await expect(timer).toHaveClass(/ended/);
  };
  await expect(resume).toHaveCount(0);
  await finish();
  await page.clock.fastForward(29 * 60_000);
  await resume.click();
  await expect(timer).toHaveClass(/going/);
  await expect(timer).toHaveText(/^29:\d\d$/); // the break counted in
  await expect(resume).toHaveCount(0);

  // From the menu too, and gone once the half hour is up
  await finish();
  await page.getByRole('button', { name: 'More for session' }).click();
  await expect(page.getByRole('menuitem', { name: 'Resume session' })).toBeVisible();
  await page.clock.fastForward(31 * 60_000);
  await expect(page.getByRole('menuitem', { name: 'Resume session' })).toHaveCount(0);
  await expect(resume).toHaveCount(0);
});

test('changes when a session started and ended, and refuses times that cannot be', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 10, 26, 18, 5) });
  await startWorkout(page);
  await addExercise(page, 'Squat');
  const start = page.getByLabel('Start time');
  const end = page.getByLabel('End time');
  const timer = page.getByLabel('Session time');
  // Going: only the start, and the timer counts from it
  await expect(end).toHaveCount(0);
  await start.fill('17:45');
  await start.blur();
  await expect(page.getByText(/^Thu, Nov 26 · 5:45\sPM$/)).toBeVisible();
  await expect(timer).toHaveText(/^20:\d\d$/);

  await page.getByRole('button', { name: 'More for session' }).click();
  await page.getByRole('menuitem', { name: 'Finish session' }).click();
  await page.getByRole('region', { name: 'Done today' }).getByRole('link').click();
  await expect(page.getByText(/^Thu, Nov 26 · 5:45\sPM – 6:05\sPM$/)).toBeVisible();
  await end.fill('18:00');
  await end.blur();
  await expect(page.getByText(/^Thu, Nov 26 · 5:45\sPM – 6:00\sPM$/)).toBeVisible();
  await expect(timer).toHaveText('15:00');

  await start.fill('18:01');
  await start.blur();
  await expect(page.getByRole('status').filter({ hasText: 'The start must be before the end' })).toBeVisible();
  await expect(start).toHaveValue('17:45');
  await expect(timer).toHaveText('15:00');

  await page.getByRole('button', { name: 'Undo' }).first().click();
  await expect(timer).toHaveText(/^20:\d\d$/);
});

test('keeps the link on a session whose new start puts it first in its day', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 10, 26, 18, 5) });
  await startWorkout(page);
  await page.getByLabel('Session name').fill('One');
  await page.clock.setSystemTime(new Date(2026, 10, 26, 18, 30));
  await page.evaluate(() => (location.hash = '#/'));
  await newSession(page);
  await page.getByLabel('Session name').fill('Two');
  await expect(page).toHaveURL(/#\/2026-11-26\/2$/);
  await page.getByLabel('Start time').fill('17:00');
  await page.getByLabel('Start time').blur();
  await expect(page).toHaveURL(/#\/2026-11-26$/);
  await expect(page.getByLabel('Session name')).toHaveValue('Two');
  await reloadSaved(page);
  await expect(page.getByLabel('Session name')).toHaveValue('Two');
});

test('pauses the timer at the last change, and ends the workout two hours after it', async ({ page }) => {
  // The test clock runs on in real time between steps, so times can be a few seconds on.
  // fastForward jumps without firing the timer's tick for every second between
  await page.clock.install({ time: new Date(2026, 10, 26, 18, 0) });
  await startWorkout(page);
  await addExercise(page, 'Squat');
  await page.clock.fastForward(20 * 60_000);
  await page.getByLabel('Set 1 weight in kg').fill('100');
  await page.getByLabel('Set 1 reps').fill('5');
  const done = page.getByRole('button', { name: 'Set 1 done' });
  await done.click(); // the last change, at about 20:00
  await expect(page.getByRole('button', { name: 'Open Squat' })).toContainText('1 set'); // written, before the clock moves on
  const timer = page.getByLabel('Session time');

  // Ten minutes on: it stands on the length to the last change, and stays there
  await page.clock.fastForward(10 * 60_000 + 5_000);
  await expect(timer).toHaveClass(/paused/);
  const paused = await timer.textContent();
  expect(paused).toMatch(/^20:\d\d$/);
  await page.clock.fastForward(80 * 60_000);
  await expect(timer).toHaveText(paused!);

  // A change before two hours are up, as after a long cardio block: the break counts, and it's
  // going again
  await page.getByRole('button', { name: 'Open Squat' }).click(); // not a change
  await page.getByRole('button', { name: 'Add set to Squat' }).click(); // 90 minutes on, at about 1:50:05
  await expect(page.getByLabel('Set 2 weight in kg')).toBeVisible();
  await expect(timer).toHaveText(/^1:50:\d\d$/);
  await expect(timer).not.toHaveClass(/paused/);

  // Two hours after that it has ended, on the length to that change, and the app opens on the list
  await page.clock.fastForward(121 * 60_000);
  await expect(timer).toHaveClass(/ended/);
  const length = await timer.textContent();
  expect(length).toMatch(/^1:50:\d\d$/);
  await page.goto('/');
  const row = page.getByRole('region', { name: 'Done today' }).getByRole('link');
  await expect(row).not.toContainText('In progress');
  await expect(row).toContainText('1 h 50 min'); // its length, start to last change

  // A change now doesn't move its end
  await row.click();
  await page.getByRole('button', { name: 'Add set to Squat' }).click();
  await expect(page.getByLabel('Set 3 weight in kg')).toBeVisible();
  await expect(timer).toHaveText(length!);
});

test('keeps an exercise note, added from its menu', async ({ page }) => {
  await startWorkout(page);
  await addExercise(page, 'Squat');
  await expect(page.getByLabel('Note for Squat')).toHaveCount(0);
  await page.getByRole('button', { name: 'More for Squat' }).click();
  await page.getByRole('menuitem', { name: 'Add note' }).click();
  const note = page.getByLabel('Note for Squat');
  await expect(note).toBeFocused();
  await note.fill('Belt from set 3');
  await note.blur();
  await reloadSaved(page);
  await expect(page.getByLabel('Note for Squat')).toHaveValue('Belt from set 3');
});

test('grows a note with its text, and wraps a long workout name', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await startWorkout(page);
  await addExercise(page, 'Bench press');
  await page.getByRole('button', { name: 'More for Bench press' }).click();
  await page.getByRole('menuitem', { name: 'Add note' }).click();
  const note = page.getByLabel('Note for Bench press');
  const oneLine = (await note.boundingBox())!.height;
  await note.fill('Pause each rep at the chest, elbows tucked, slow on the way down');
  await note.blur();
  await expect.poll(async () => (await note.boundingBox())!.height).toBeGreaterThan(oneLine * 1.5);
  await expect.poll(() => note.evaluate((n) => n.scrollHeight <= n.clientHeight)).toBe(true);

  const name = page.getByLabel('Session name');
  await name.fill('Upper body with extra arm work');
  await name.press('Enter');
  await expect(name).not.toBeFocused();
  await expect(name).toHaveValue('Upper body with extra arm work');
  await expect.poll(() => name.evaluate((n) => n.scrollHeight <= n.clientHeight)).toBe(true);
});

test('deletes an exercise from its menu, and undo brings it back', async ({ page }) => {
  await startWorkout(page);
  await addExercise(page, 'Squat');
  await addExercise(page, 'Deadlift');
  await openExercise(page, 'Squat');
  await page.getByRole('button', { name: 'More for Squat' }).click();
  await page.getByRole('menuitem', { name: 'Delete exercise' }).click();
  await expect(exercise(page, 'Squat')).toBeHidden();
  await expect(exercise(page, 'Deadlift')).toBeVisible();

  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(exercise(page, 'Squat')).toBeVisible();
  await page.keyboard.press('Control+y'); // redo is on the keyboard only
  await expect(exercise(page, 'Squat')).toBeHidden();
});

test('undoes a typed weight in one step, and every other change one at a time', async ({ page }) => {
  await startWorkout(page);
  await addExercise(page, 'Bench press');
  const weight = page.getByLabel('Set 1 weight in kg');
  await weight.pressSequentially('100');
  await weight.blur();
  const reps = page.getByLabel('Set 1 reps');
  await reps.fill('5');
  await reps.blur(); // both typed: leaving the row ticks it, and the card folds
  await expect(exercise(page, 'Bench press')).toContainText('1 set · 5 × 100 kg');

  const undo = page.getByRole('button', { name: 'Undo' });
  await undo.click();
  await expect(page.getByRole('button', { name: 'Set 1 done' })).toHaveAttribute('aria-pressed', 'false');
  await expect(weight).toHaveValue('100');
  await undo.click();
  await expect(reps).toHaveValue('');
  await undo.click();
  await expect(weight).toHaveValue('');
  await undo.click(); // its name
  await expect(exercise(page, 'Bench press')).toBeHidden();
  await expect(exercise(page, 'new exercise')).toBeVisible();
  await undo.click(); // the exercise itself
  await expect(exercise(page, 'new exercise')).toBeHidden();
  await expect(undo).toBeDisabled();
});

test('keeps every card while notes are typed into a later one', async ({ page }) => {
  await startWorkout(page);
  await addExercise(page, 'Bench press');
  await addExercise(page, 'Lat pulldown');
  await page.getByRole('button', { name: 'More for Lat pulldown' }).click();
  await page.getByRole('menuitem', { name: 'Add note' }).click();
  await page.getByLabel('Note for Lat pulldown').pressSequentially('Wide grip');
  await page.getByLabel('Note for Lat pulldown').blur();
  await expect(exercise(page, 'Bench press')).toBeVisible();
  await expect(exercise(page, 'Lat pulldown')).toBeVisible();
  await reloadSaved(page);
  await expect(page.getByRole('list', { name: 'Exercises' }).locator(':scope > li')).toHaveCount(2);
});

test('drops a name not yet saved when undo is pressed', async ({ page }) => {
  await startWorkout(page);
  await addExercise(page, 'Squat');
  await page.getByLabel('Set 1 reps').fill('5');
  await page.getByLabel('Set 1 reps').blur();
  await page.getByLabel('Exercise name').fill('Front squat');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByLabel('Exercise name')).toHaveValue('Squat');
  await expect(page.getByLabel('Set 1 reps')).toHaveValue('');
  await page.keyboard.press('Control+y'); // the redo is there to take: the reps come back
  await expect(page.getByLabel('Set 1 reps')).toHaveValue('5');
});

test('renames an exercise when the field is left', async ({ page }) => {
  await startWorkout(page);
  await addExercise(page, 'Sqat');
  const name = page.getByLabel('Exercise name');
  await name.fill('Back squat');
  await name.press('Enter');
  await expect(exercise(page, 'Back squat')).toBeVisible();
  await reloadSaved(page);
  await expect(page.getByLabel('Exercise name')).toHaveValue('Back squat');

  // A blank name puts the old one back
  await page.getByLabel('Exercise name').fill('');
  await page.getByLabel('Exercise name').blur();
  await expect(page.getByLabel('Exercise name')).toHaveValue('Back squat');
});

test("shows the session going on Today, and the calendar lists today, a day picked or the whole month", async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 10, 26, 18, 0) });
  await startWorkout(page);
  await page.getByLabel('Session name').fill('Upper A');
  await addExercise(page, 'Bench press');
  await page.goto('/#/');
  const today = page.getByRole('region', { name: 'Upper A' });
  await expect(today).toContainText('Bench press');
  await expect(today).toContainText('In progress');
  await expect(today.getByRole('link', { name: 'Continue Upper A' })).toBeVisible();

  // The week opens the calendar, today picked to begin with
  await calendarFromWeek(page);
  await expect(page.getByRole('heading', { name: '1 session on Thu, Nov 26' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^1 session on Thursday, November 26, today/ })).toHaveAttribute('aria-pressed', 'true');

  // Nothing before the first workout's month. Later months, to plan workouts on
  await expect(page.getByRole('button', { name: 'Previous month' })).toBeHidden();
  await expect(page.getByRole('button', { name: 'Next month' })).toBeVisible();

  // The month's name lists the month, and stays on it when tapped again
  const month = page.getByRole('button', { name: 'Show every session in November' });
  await month.click();
  await expect(page.getByRole('heading', { name: '1 session in November' })).toBeVisible();
  await expect(page.getByRole('list', { name: 'Sessions' }).getByRole('link')).toContainText('Upper A');
  await month.click();
  await expect(page.getByRole('heading', { name: '1 session in November' })).toBeVisible();

  // A day lists just that day, until "Whole month". One with nothing on it says so
  await page.getByRole('button', { name: /^Nothing on Friday, November 27/ }).click();
  await expect(page.getByRole('heading', { name: 'No sessions on Fri, Nov 27' })).toBeVisible();
  await page.getByRole('button', { name: /^1 session on Thursday, November 26/ }).click();
  await expect(page.getByRole('heading', { name: '1 session on Thu, Nov 26' })).toBeVisible();
  await page.getByRole('button', { name: 'Whole month' }).click();
  await expect(page.getByRole('heading', { name: '1 session in November' })).toBeVisible();

  // Another month lists it whole. Back to this one, today again
  await page.getByRole('button', { name: 'Next month' }).click();
  await expect(page.getByRole('heading', { name: 'No sessions in December' })).toBeVisible();
  await page.getByRole('button', { name: 'Previous month' }).click();
  await expect(page.getByRole('heading', { name: '1 session on Thu, Nov 26' })).toBeVisible();

  // Away from today, the Today chip picks it again - from another month or the month listed
  const chip = page.getByRole('region', { name: 'Calendar' }).getByRole('button', { name: 'Today', exact: true });
  await expect(chip).toHaveCount(0);
  await page.getByRole('button', { name: 'Next month' }).click();
  await page.getByRole('button', { name: 'Next month' }).click();
  await expect(page.getByRole('heading', { name: 'No sessions in January' })).toBeVisible();
  await chip.click();
  await expect(page.getByRole('heading', { name: '1 session on Thu, Nov 26' })).toBeVisible();
  await expect(chip).toHaveCount(0);
  await month.click();
  await chip.click();
  await expect(page.getByRole('heading', { name: '1 session on Thu, Nov 26' })).toBeVisible();
});

test('lists a day with two workouts on its own, and the same day again keeps it', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 10, 26, 18, 0) });
  for (const name of ['Morning', 'Evening']) {
    await page.goto('/#/');
    await newSession(page);
    await page.getByLabel('Session name').fill(name);
    await addExercise(page, 'Squat');
  }
  await page.goto('/#/calendar');
  await page.getByRole('button', { name: /^2 sessions on Thursday, November 26/ }).click();
  await expect(page.getByRole('heading', { name: '2 sessions on Thu, Nov 26' })).toBeVisible();
  await page.getByRole('button', { name: /^2 sessions on Thursday, November 26/ }).click();
  await expect(page.getByRole('heading', { name: '2 sessions on Thu, Nov 26' })).toBeVisible();
});

test('links each workout by its day, and a second one that day by its number', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 10, 26, 7, 30) });
  await page.goto('/#/');
  await newSession(page);
  await expect(page).toHaveURL(/#\/2026-11-26$/);
  await addExercise(page, 'Squat');
  await page.goto('/#/');
  await newSession(page);
  await expect(page).toHaveURL(/#\/2026-11-26\/2$/);
  await addExercise(page, 'Bench press');

  await page.goto('/#/2026-11-26');
  await expect(exercise(page, 'Squat')).toBeVisible();
  await page.goto('/#/2026-11-26/2');
  await expect(exercise(page, 'Bench press')).toBeVisible();
  await page.goto('/#/2026-11-26/3');
  await expect(page.getByText('This session is not on this device.')).toBeVisible();

  await page.goto('/#/calendar');
  const links = page.getByRole('list', { name: 'Sessions' }).getByRole('link');
  await expect(links.nth(0)).toHaveAttribute('href', '#/2026-11-26/2');
  await expect(links.nth(1)).toHaveAttribute('href', '#/2026-11-26');
});

test('opens back into a workout that is going', async ({ page }) => {
  await startWorkout(page);
  await addExercise(page, 'Squat');
  const url = page.url();
  await page.goto('/');
  await expect(page).toHaveURL(url);
  await expect(exercise(page, 'Squat')).toBeVisible();
});

test('drops a workout left with nothing in it', async ({ page }) => {
  await startWorkout(page);
  await page.getByRole('link', { name: 'Today' }).click();
  await expect(page.getByRole('button', { name: 'Start a session' })).toBeVisible(); // still the first visit
});

test('fits a set row on a 360 px wide phone', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await startWorkout(page);
  await addExercise(page, 'Bench press');
  const row = page.getByRole('list', { name: 'Sets of Bench press' }).getByRole('listitem');
  const tick = await page.getByRole('button', { name: 'Set 1 done' }).boundingBox();
  const box = await row.boundingBox();
  expect(tick!.x + tick!.width).toBeLessThanOrEqual(box!.x + box!.width);
  expect(box!.x + box!.width).toBeLessThanOrEqual(360);
  for (const name of ['Set 1 weight in kg', 'Set 1 reps']) {
    await expect(page.getByLabel(name)).toBeInViewport();
  }
});

test.describe('on an iPhone', () => {
  test.use({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' });

  test('stops Safari zooming into the small fields', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('meta[name=viewport]')).toHaveAttribute('content', /maximum-scale=1/);
  });
});

test('shows undo on a workout only', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Start a session' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Undo' })).toHaveCount(0);
  await newSession(page);
  await expect(page.getByRole('button', { name: 'Undo' })).toBeVisible();
  await page.goto('/#/settings');
  await expect(page.getByRole('button', { name: 'Redo' })).toHaveCount(0);
});

test('switches the theme from the app menu, and keeps it', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/');
  await openSettings(page);
  const dark = page.getByRole('group', { name: 'Theme' }).getByRole('button', { name: 'Dark' });
  await expect(dark).toHaveAttribute('aria-pressed', 'false');
  await dark.click();
  await expect(dark).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await reloadSaved(page);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

test('leaves pinch zoom alone elsewhere', async ({ page, userAgent }) => {
  test.skip(/iPhone|iPad/.test(userAgent ?? ''), 'An iPhone is where it applies');
  await page.goto('/');
  await expect(page.locator('meta[name=viewport]')).not.toHaveAttribute('content', /maximum-scale/);
});

test('washes an exercise green once every set is done', async ({ page }) => {
  await startWorkout(page);
  await addExercise(page, 'Squat');
  const card = exercise(page, 'Squat');
  await card.getByRole('button', { name: 'Add set to Squat' }).click();
  await card.getByLabel('Set 1 weight in kg').fill('60');
  await card.getByLabel('Set 1 reps').fill('8');
  await card.getByRole('button', { name: 'Set 1 done' }).click();
  await expect(card).not.toHaveClass(/\bcomplete\b/);
  await card.getByRole('button', { name: 'Set 2 done' }).click();
  await expect(card).toHaveClass(/\bcomplete\b/);
  await reopenExercise(page, 'Squat');
  await card.getByRole('button', { name: 'Add set to Squat' }).click();
  await expect(card).not.toHaveClass(/\bcomplete\b/);
});

test('shows last time for an exercise, and a new one starts from it', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 10, 23, 18, 0) });
  await startWorkout(page);
  await addExercise(page, 'Squat');
  const before = exercise(page, 'Squat');
  await before.getByRole('button', { name: 'Add set to Squat' }).click();
  await before.getByLabel('Set 1 weight in kg').fill('60');
  await before.getByLabel('Set 1 reps').fill('8');
  await before.getByRole('button', { name: 'Set 1 done' }).click();
  await before.getByRole('button', { name: 'Set 2 done' }).click();
  await expect(before.getByRole('button', { name: 'Set 2 done' })).toHaveAttribute('aria-pressed', 'true');

  await page.clock.setSystemTime(new Date(2026, 10, 26, 18, 0));
  await startWorkout(page);
  await addExercise(page, 'squat');
  const card = exercise(page, 'squat');
  // Last time's sets in one line under its name
  await expect(card.locator('.last-line')).toHaveText('Last time · 2 sets of 8 × 60 kg');
  await expect(card.getByLabel('Set 1 weight in kg')).toHaveValue('60');
  await expect(card.getByLabel('Set 1 reps')).toHaveValue('8');
  await expect(card.getByLabel('Set 2 weight in kg')).toHaveValue('60');
  await expect(card.getByRole('list', { name: 'Sets of squat' }).locator(':scope > li')).toHaveCount(2);
});

test("shows each exercise's own last time", async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 10, 23, 18, 0) });
  await startWorkout(page);
  for (const name of ['Squat', 'Deadlift']) {
    await addExercise(page, name);
    const card = exercise(page, name);
    await card.getByLabel('Set 1 weight in kg').fill('60');
    await card.getByLabel('Set 1 reps').fill('5');
    await card.getByRole('button', { name: 'Set 1 done' }).click();
    await expect(card.getByRole('button', { name: 'Set 1 done' })).toHaveAttribute('aria-pressed', 'true');
  }
  await page.clock.setSystemTime(new Date(2026, 10, 26, 18, 0));
  await startWorkout(page);
  for (const name of ['Squat', 'Deadlift']) await addExercise(page, name);
  await expect(exercise(page, 'Deadlift').locator('.last-line')).toHaveText('Last time · 5 × 60 kg');
  await openExercise(page, 'Squat');
  await expect(exercise(page, 'Squat').locator('.last-line')).toHaveText('Last time · 5 × 60 kg');
  await expect(exercise(page, 'Deadlift').locator('.last-line')).toHaveCount(0);
});

test('moves between Today, Progress and Plan by the tab bar, which a session hides', async ({ page }) => {
  await page.goto('/');
  const tabs = page.getByRole('navigation', { name: 'Sections' });
  await expect(tabs.getByRole('link', { name: 'Today' })).toHaveAttribute('aria-current', 'page');
  await tabs.getByRole('link', { name: 'Plan' }).click();
  await expect(page.getByRole('button', { name: 'New workout' })).toBeVisible();
  await expect(tabs.getByRole('link', { name: 'Plan' })).toHaveAttribute('aria-current', 'page');
  await tabs.getByRole('link', { name: 'Progress' }).click();
  await expect(page.getByText(/^Exercises show here once/)).toBeVisible();
  await tabs.getByRole('link', { name: 'Today' }).click();
  await newSession(page);
  await expect(page.getByRole('button', { name: 'Add exercise' })).toBeVisible();
  await expect(tabs).toHaveCount(0);
});

test('folds every exercise once every set is done, and Finish ends the session', async ({ page }) => {
  await startWorkout(page);
  await addExercise(page, 'Squat');
  const finish = page.getByRole('button', { name: 'Finish workout' });
  await page.getByLabel('Set 1 weight in kg').fill('100');
  await page.getByLabel('Set 1 reps').fill('5');
  await expect(finish).toHaveCount(0);
  await page.getByRole('button', { name: 'Set 1 done' }).click();

  // Nothing left open: the done tick at the end of the line, under where the sets' ticks were
  await expect(page.getByRole('button', { name: 'Open Squat' })).toBeVisible();
  const line = (await page.getByRole('button', { name: 'Open Squat' }).boundingBox())!;
  const tick = (await exercise(page, 'Squat').locator('.done-tick').boundingBox())!;
  expect(tick.x).toBeGreaterThan(line.x + line.width / 2);

  await finish.click();
  await expect(page).toHaveURL(/#\/$/);
  const row = page.getByRole('region', { name: 'Done today' }).getByRole('link');
  await expect(row).not.toContainText('In progress');
  await expect(page.getByText('In progress')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Start another workout' })).toBeVisible(); // nothing to be other than

  // Undo in the toast: going again
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByText('In progress')).toBeVisible();
});

test('shows the rest since the last tick on the open exercise', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 10, 26, 18, 0) });
  await startWorkout(page);
  await addExercise(page, 'Squat');
  const card = exercise(page, 'Squat');
  await card.getByRole('button', { name: 'Add set to Squat' }).click();
  await expect(card.locator('.rest')).toHaveCount(0);
  await card.getByLabel('Set 1 weight in kg').fill('100');
  await card.getByLabel('Set 1 reps').fill('5');
  await card.getByRole('button', { name: 'Set 1 done' }).click();
  await expect(card.getByRole('button', { name: 'Set 1 done' })).toHaveAttribute('aria-pressed', 'true');
  await page.clock.fastForward(65_000);
  await expect(card.locator('.rest')).toHaveText(/^1:0\d$/);
});

test('ticks a set once its reps are typed and the row is left, not while typing', async ({ page }) => {
  await startWorkout(page);
  await addExercise(page, 'Squat');
  const card = exercise(page, 'Squat');
  await card.getByRole('button', { name: 'Add set to Squat' }).click();
  const done = card.getByRole('button', { name: 'Set 1 done' });
  await card.getByLabel('Set 1 weight in kg').pressSequentially('100');
  await card.getByLabel('Set 1 weight in kg').press('Enter');
  await card.getByLabel('Set 1 reps').pressSequentially('12');
  await expect(done).toHaveAttribute('aria-pressed', 'false');
  await card.getByLabel('Set 1 reps').press('Enter'); // the keypad's Done
  await expect(done).toHaveAttribute('aria-pressed', 'true');

  // Set 2 took the numbers from set 1, but they weren't typed in it: leaving it keeps it open
  await card.getByLabel('Set 2 reps').focus();
  await card.getByLabel('Set 2 reps').blur();
  await expect(card.getByRole('button', { name: 'Set 2 done' })).toHaveAttribute('aria-pressed', 'false');

  // Only the weight typed: still open
  await card.getByLabel('Set 2 weight in kg').fill('110');
  await card.getByLabel('Set 2 weight in kg').blur();
  await expect(card.getByRole('button', { name: 'Set 2 done' })).toHaveAttribute('aria-pressed', 'false');

  // Its reps typed too: it ticks. Reps alone tick as well, the weight kept from the set above
  await card.getByLabel('Set 2 reps').fill('10');
  await card.getByLabel('Set 2 reps').press('Enter');
  await expect(card.getByRole('button', { name: 'Set 2 done' })).toHaveAttribute('aria-pressed', 'true');
});

test('ticks a set when only its reps are typed, the weight kept from the set above', async ({ page }) => {
  await startWorkout(page);
  await addExercise(page, 'Squat');
  const card = exercise(page, 'Squat');
  await card.getByRole('button', { name: 'Add set to Squat' }).click();
  await card.getByLabel('Set 1 weight in kg').fill('100');
  await card.getByLabel('Set 1 reps').fill('8');
  await card.getByLabel('Set 1 reps').press('Enter');
  await expect(card.getByLabel('Set 2 weight in kg')).toHaveValue('100');
  await card.getByLabel('Set 2 reps').fill('6');
  await card.getByLabel('Set 2 reps').press('Enter');
  await expect(card.getByRole('button', { name: 'Set 2 done' })).toHaveAttribute('aria-pressed', 'true');
});

test("opens the session going from anywhere on Today's card", async ({ page }) => {
  await startWorkout(page);
  await addExercise(page, 'Squat');
  const url = page.url();
  await toTab(page, 'Today');
  await page.getByRole('region', { name: /session/ }).click({ position: { x: 24, y: 24 } });
  await expect(page).toHaveURL(url);
});

test('adds a set when its last set ticks itself on the way to Add set', async ({ page }) => {
  await startWorkout(page);
  await addExercise(page, 'Squat');
  const card = exercise(page, 'Squat');
  await card.getByLabel('Set 1 weight in kg').fill('100');
  await card.getByLabel('Set 1 reps').fill('5');
  // A finger held a moment: the field's blur comes at the press, the click at the lift
  const add = (await card.getByRole('button', { name: 'Add set to Squat' }).boundingBox())!;
  await page.mouse.move(add.x + add.width / 2, add.y + add.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(150);
  await page.mouse.up();
  await expect(card.getByRole('button', { name: 'Set 1 done' })).toHaveAttribute('aria-pressed', 'true');
  await expect(card.getByLabel('Set 2 weight in kg')).toHaveValue('100');
});

test("moves through the weeks on Today, and the calendar opens on the day picked", async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 11, 1, 18, 0) }); // a Tuesday: the week starts in November
  await startWorkout(page);
  await addExercise(page, 'Squat');
  await toTab(page, 'Today');
  const week = page.getByRole('region', { name: 'Week' });
  await expect(week.getByRole('heading', { name: 'This week' })).toBeVisible();
  await expect(week.getByRole('button', { name: /, today$/ })).toHaveAttribute('aria-pressed', 'true');

  // A day of the week before the 1st: its own day under the week, and so on the calendar
  await week.getByRole('button', { name: /^Nothing on Monday,? November 30$/ }).click();
  await expect(page.getByText('No sessions', { exact: true })).toBeVisible();
  await calendarFromWeek(page);
  await expect(page.getByRole('button', { name: 'Show every session in November' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Nothing on Monday,? November 30$/ })).toHaveAttribute('aria-pressed', 'true');

  // A week on: the same weekday. Back to today in one tap on the week's Today chip
  await toTab(page, 'Today');
  await week.getByRole('button', { name: 'Next week' }).click();
  await expect(week.getByRole('heading', { name: 'Next week' })).toBeVisible();
  await expect(page.getByText('Nothing planned', { exact: true })).toBeVisible();
  await week.getByRole('button', { name: 'Today', exact: true }).click();
  await expect(page.getByRole('link', { name: /^Continue/ })).toBeVisible();
  await expect(week.getByRole('button', { name: 'Today', exact: true })).toHaveCount(0);

  // Or with the Today tab tapped again
  const todayTab = page.getByRole('navigation', { name: 'Sections' }).getByRole('link', { name: 'Today' });
  await week.getByRole('button', { name: 'Next week' }).click();
  await expect(week.getByRole('heading', { name: 'Next week' })).toBeVisible();
  await todayTab.click();
  await expect(week.getByRole('heading', { name: 'This week' })).toBeVisible();
  await expect(page.getByRole('link', { name: /^Continue/ })).toBeVisible();
});

test('leaves a set unticked when Undo is clicked with its reps still being typed', async ({ page }) => {
  await startWorkout(page);
  await addExercise(page, 'Squat');
  const card = exercise(page, 'Squat');
  await card.getByLabel('Set 1 weight in kg').fill('100');
  await card.getByLabel('Set 1 weight in kg').press('Enter');
  await card.getByLabel('Set 1 reps').pressSequentially('5');
  await page.getByRole('button', { name: 'Undo' }).click(); // takes the reps back, and the field's blur comes first
  await expect(card.getByLabel('Set 1 reps')).toHaveValue('');
  await page.waitForTimeout(300);
  await expect(card.getByRole('button', { name: 'Set 1 done' })).toHaveAttribute('aria-pressed', 'false');
});

test('opens the calendar from the week on the day picked, not a month left open there', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 10, 26, 18, 0) });
  await startWorkout(page);
  await addExercise(page, 'Squat');
  await calendarFromWeek(page);
  await page.getByRole('button', { name: 'Next month' }).click();
  await expect(page.getByRole('heading', { name: 'No sessions in December' })).toBeVisible();
  await calendarFromWeek(page);
  await expect(page.getByRole('heading', { name: '1 session on Thu, Nov 26' })).toBeVisible();
});
