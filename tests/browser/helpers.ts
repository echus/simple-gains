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
