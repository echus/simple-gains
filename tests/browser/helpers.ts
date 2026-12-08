import { expect, type Page } from '@playwright/test';

// Steps the browser tests share

export async function startWorkout(page: Page) {
  await page.goto('/');
  await newSession(page);
}

/**
 * Starts an empty session from Today, whatever it shows: Start a session on a first visit, Start
 * empty under the workouts with nothing planned, or Start empty in Other workout's menu.
 */
export async function newSession(page: Page) {
  const first = page.getByRole('button', { name: 'Start a session' });
  const empty = page.getByRole('button', { name: 'Start empty' });
  const other = page.getByRole('button', { name: /^(Other workout|Start another workout)$/ });
  await expect(first.or(empty).or(other).first()).toBeVisible();
  if (await first.isVisible()) await first.click();
  else if (await empty.isVisible()) await empty.click();
  else {
    await other.click();
    await page.getByRole('menuitem', { name: 'Start empty' }).click();
  }
  await expect(page.getByRole('button', { name: 'Add exercise' })).toBeVisible();
}

/** An exercise's card, by its name. */
export const exercise = (page: Page, name: string) => page.getByRole('listitem', { name, exact: true });

/** Adds an empty exercise and names it, typing into its name as a person would. */
export async function addExercise(page: Page, name: string) {
  await page.getByRole('button', { name: 'Add exercise' }).click();
  const field = exercise(page, 'new exercise').getByLabel('Exercise name');
  await expect(field).toBeFocused();
  await page.keyboard.type(name);
  await page.keyboard.press('Enter');
  await expect(exercise(page, name)).toBeVisible();
}

/**
 * Reloads once the app's writes have landed. A read over every table waits for the writes
 * started before it - a reload a moment after typing could otherwise cut one off.
 */
export async function reloadSaved(page: Page) {
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('simple-gains');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const read = db.transaction([...db.objectStoreNames], 'readonly');
          read.oncomplete = () => (db.close(), resolve());
          read.onerror = () => reject(read.error);
        };
      }),
  );
  await page.reload();
}

/**
 * Makes a workout (a template) from Plan: Workouts, New workout. Each exercise with the weight and
 * reps of its first set - a range like "10-12" too. Ends back on Plan.
 */
export async function makeTemplate(page: Page, name: string, exercises: [string, string, string][]) {
  await page.getByRole('link', { name: 'Plan', exact: true }).click();
  await page.getByRole('button', { name: 'Workouts', exact: true }).click();
  await page.getByRole('button', { name: 'New workout' }).click();
  await page.getByLabel('Workout name').fill(name);
  for (const [called, weight, reps] of exercises) {
    await addExercise(page, called);
    await exercise(page, called).getByLabel('Set 1 weight in kg').fill(weight);
    await exercise(page, called).getByLabel('Set 1 reps').fill(reps);
  }
  await page.getByRole('link', { name: 'Done' }).click();
  await expect(page.getByRole('link', { name: new RegExp(`^${name}`) })).toBeVisible();
}

/** Adds a workout to a day of the block being made: the + at the day's end, then the workout. */
export async function addToDay(page: Page, day: string, template: string) {
  await page.getByRole('button', { name: `Add a workout on ${day}` }).click();
  await page.getByRole('menu', { name: `Workouts for ${day}` }).getByRole('menuitem', { name: template, exact: true }).click();
  await expect(page.getByRole('listitem', { name: day })).toContainText(template);
}

/** Opens the month's calendar, from any screen. */
export async function openCalendar(page: Page) {
  await page.evaluate(() => (location.hash = '#/calendar'));
  await expect(page.getByRole('region', { name: 'Calendar' })).toBeVisible();
}

/** Opens an exercise folded in a session: only one is open at a time. */
export async function openExercise(page: Page, name: string) {
  const open = exercise(page, name).getByRole('button', { name: `Open ${name}`, exact: true });
  if (await open.isVisible()) await open.click();
  await expect(exercise(page, name).getByLabel('Exercise name')).toBeVisible();
}

/** Opens an exercise that folds once its last set is ticked, waiting for it to fold first. */
export async function reopenExercise(page: Page, name: string) {
  await exercise(page, name).getByRole('button', { name: `Open ${name}`, exact: true }).click();
  await expect(exercise(page, name).getByLabel('Exercise name')).toBeVisible();
}

/** The calendar, from the week on Today. */
export async function calendarFromWeek(page: Page) {
  await toTab(page, 'Today');
  await page.getByRole('region', { name: 'Week' }).getByRole('link', { name: 'View calendar' }).click();
}

/** Goes to a tab, from any screen. In the page, so what the app keeps while open stays. */
export async function toTab(page: Page, name: 'Today' | 'Progress' | 'Plan') {
  const hash = { Today: '#/', Progress: '#/e', Plan: '#/plan' }[name];
  await page.evaluate((h) => (location.hash = h), hash);
  await expect(page.getByRole('navigation', { name: 'Sections' }).getByRole('link', { name })).toHaveAttribute('aria-current', 'page');
}

/** Opens Settings, from any screen. */
export async function openSettings(page: Page) {
  await page.evaluate(() => (location.hash = '#/settings'));
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
}

/**
 * Makes a block on Plan's Blocks half the active one: its row dragged into the Active block box
 * - from this week's Monday - then its start and weeks set there if given.
 */
export async function activateBlock(page: Page, name: string, start?: string, weeks?: number) {
  const box = page.locator('[data-drop="active-block"]');
  await page.getByRole('list', { name: 'Blocks' }).getByRole('link', { name: new RegExp(`^${name}`) }).dragTo(box);
  await expect(page.getByLabel(`${name} starts`)).toBeVisible();
  if (start) {
    await page.getByLabel(`${name} starts`).fill(start);
    await expect(page.getByLabel(`${name} starts`)).toHaveValue(start);
  }
  if (weeks) {
    await page.getByLabel(`${name} weeks`).selectOption(String(weeks));
    await expect(page.getByLabel(`${name} weeks`)).toHaveValue(String(weeks));
  }
}
