import { expect, type Page } from '@playwright/test';

// Steps the browser tests share

export async function startWorkout(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'New workout' }).click();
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
 * Makes a template from the list: on Plan, Templates, New template. Each exercise
 * with the weight and reps of its first set - a range like "10-12" too. Ends back on Plan.
 */
export async function makeTemplate(page: Page, name: string, exercises: [string, string, string][]) {
  await page.getByRole('link', { name: 'Plan', exact: true }).click();
  await page.getByRole('tab', { name: 'Templates' }).click();
  await page.getByRole('button', { name: 'New template' }).click();
  await page.getByLabel('Template name').fill(name);
  for (const [called, weight, reps] of exercises) {
    await addExercise(page, called);
    await exercise(page, called).getByLabel('Set 1 weight in kg').fill(weight);
    await exercise(page, called).getByLabel('Set 1 reps').fill(reps);
  }
  await page.getByRole('link', { name: 'Done' }).click();
  await expect(page.getByRole('list', { name: 'Templates' })).toContainText(name);
}

/** Adds a template to a day of the block being made: a tap in the day's empty space, its name typed, Enter. */
export async function addToDay(page: Page, day: string, template: string) {
  await page.getByRole('button', { name: `Add a template on ${day}` }).click();
  await page.getByLabel(`Find a template for ${day}`).fill(template);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('listitem', { name: day })).toContainText(template);
}
