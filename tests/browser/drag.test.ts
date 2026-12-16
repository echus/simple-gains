import { expect, test, type Locator, type Page } from '@playwright/test';
import { addExercise, exercise, startWorkout } from './helpers.ts';

// Dragging sets by their label and exercises by their name, by mouse and by finger. A finger
// holds first (see drag-and-drop.ts). Touch is sent through Chromium's DevTools protocol, so
// the finger tests run in Chromium at phone size only

type Pointer = 'mouse' | 'touch';

/**
 * The middle of `el` once it has stopped moving: adding an exercise folds the card above, and a
 * press where the name was a moment ago lands on the sets under it. A trial hover waits for that.
 */
const center = async (el: Locator) => {
  await el.hover({ trial: true });
  const box = (await el.boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};

/**
 * Picks up `handle` and lets go with its middle just inside the top of where `target` is once
 * the drag has started - exercise cards fold on pickup, so it's measured then.
 */
async function drag(page: Page, pointer: Pointer, handle: Locator, target: () => Locator, hold = false) {
  const from = await center(handle);
  const steps = async (move: (x: number, y: number) => Promise<void>, y0: number, y1: number) => {
    for (let i = 1; i <= 10; i++) await move(from.x, y0 + ((y1 - y0) * i) / 10);
  };
  if (pointer === 'mouse') {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    if (hold) await page.waitForTimeout(500); // past the 200 ms hold, with room on a busy machine
    // Past the slop, and a text field's. Held first, a move sideways doesn't select text
    await page.mouse.move(from.x + (hold ? 30 : 0), from.y + 24, { steps: 4 });
    await page.waitForTimeout(300); // the cards folding
    const to = (await target().boundingBox())!.y + 6;
    await steps((x, y) => page.mouse.move(x, y), from.y + 24, to);
    await page.mouse.up();
  } else {
    const cdp = await page.context().newCDPSession(page);
    const touch = async (type: 'touchStart' | 'touchMove' | 'touchEnd', x: number, y: number) => {
      await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
    };
    await touch('touchStart', from.x, from.y);
    await page.waitForTimeout(500); // the hold, and the cards folding
    const to = (await target().boundingBox())!.y + 6;
    await steps((x, y) => touch('touchMove', x, y), from.y, to);
    await touch('touchEnd', from.x, to);
    await cdp.detach();
  }
}

/** The weights of an exercise's sets, top to bottom. */
const weights = (card: Locator) => card.locator('input.weight').evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value));

/** The exercises' names, top to bottom. */
const names = (page: Page) =>
  page.getByRole('list', { name: 'Exercises' }).locator(':scope > li').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));

/** Squat with three sets of 60, 70 and 80 kg. */
async function squatSets(page: Page) {
  await addExercise(page, 'Squat');
  const card = exercise(page, 'Squat');
  await card.getByRole('button', { name: 'Add set to Squat' }).click();
  await expect(card.getByLabel('Set 2 weight in kg')).toBeVisible(); // the new row moves Add set down: not under the next click
  await card.getByRole('button', { name: 'Add set to Squat' }).click();
  for (const [n, kg] of [['1', '60'], ['2', '70'], ['3', '80']]) await card.getByLabel(`Set ${n} weight in kg`).fill(kg);
  await expect.poll(() => weights(card)).toEqual(['60', '70', '80']);
  return card;
}

for (const pointer of ['mouse', 'touch'] as const) {
  test.describe(`by ${pointer}`, () => {
    test.skip(({ browserName, hasTouch }) => pointer === 'touch' && !(hasTouch && browserName === 'chromium'), 'Touch through Chromium only');

    test('moves a set by its label, and the labels follow the new order', async ({ page }) => {
      await startWorkout(page);
      const card = await squatSets(page);
      const label = (n: number) => card.getByRole('button', { name: new RegExp(`^Set ${n} of Squat`) });
      await drag(page, pointer, label(3), () => label(1));
      await expect.poll(() => weights(card)).toEqual(['80', '60', '70']);
      await expect(card.getByLabel('Set 1 weight in kg')).toHaveValue('80');
      // Not toggled to a warm-up by the press
      await expect(card.getByRole('button', { name: /^Warm-up/ })).toHaveCount(0);
    });

    test('moves a set held anywhere on its row, a weight field too', async ({ page }) => {
      await startWorkout(page);
      const card = await squatSets(page);
      await page.getByRole('button', { name: 'Undo' }).focus(); // no field has the caret
      await drag(page, pointer, card.getByLabel('Set 1 weight in kg'), () => card.getByLabel('Set 3 weight in kg'));
      await expect.poll(() => weights(card)).toEqual(['70', '60', '80']);
    });

    test('moves an exercise held by its name while it is being typed', async ({ page }) => {
      await startWorkout(page);
      for (const name of ['Squat', 'Bench press']) await addExercise(page, name);
      await page.getByRole('button', { name: 'Add exercise' }).click();
      const typing = exercise(page, 'new exercise').getByLabel('Exercise name');
      await expect(typing).toBeFocused();
      await page.keyboard.type('Row');
      await drag(page, pointer, typing, () => exercise(page, 'Squat'), true);
      await expect.poll(() => names(page)).toEqual(['Row', 'Squat', 'Bench press']);
    });

    test('moves an exercise held anywhere on its card outside its sets', async ({ page }) => {
      await startWorkout(page);
      for (const name of ['Squat', 'Bench press', 'Row']) await addExercise(page, name);
      await drag(page, pointer, exercise(page, 'Row').locator('.add-set'), () => exercise(page, 'Squat'));
      await expect.poll(() => names(page)).toEqual(['Row', 'Squat', 'Bench press']);
    });

    test('moves a folded exercise held anywhere on its line, and leaves it folded', async ({ page }) => {
      await startWorkout(page);
      for (const name of ['Squat', 'Bench press', 'Row']) await addExercise(page, name);
      await drag(page, pointer, exercise(page, 'Squat').getByRole('button', { name: 'Open Squat' }), () => exercise(page, 'Row'));
      await expect.poll(() => names(page)).toEqual(['Bench press', 'Squat', 'Row']);
      await expect(exercise(page, 'Row').getByLabel('Exercise name')).toBeVisible(); // still the open one
      await expect(exercise(page, 'Squat').getByRole('button', { name: 'Open Squat' })).toBeVisible();
    });

    test('moves an exercise by its name, and undo puts it back', async ({ page }) => {
      await startWorkout(page);
      for (const name of ['Squat', 'Bench press', 'Row']) await addExercise(page, name);
      await drag(page, pointer, exercise(page, 'Row').getByLabel('Exercise name'), () => exercise(page, 'Squat'));
      await expect.poll(() => names(page)).toEqual(['Row', 'Squat', 'Bench press']);
      // The cards open again, and the name wasn't changed
      await expect(exercise(page, 'Row').getByRole('button', { name: 'Add set to Row' })).toBeVisible();
      await page.getByRole('button', { name: 'Undo' }).click();
      await expect.poll(() => names(page)).toEqual(['Squat', 'Bench press', 'Row']);
    });
  });
}

test('keeps the page in its dragging state once the cards have folded, until the drop', async ({ page }) => {
  await startWorkout(page);
  for (const name of ['Squat', 'Bench press', 'Row']) await addExercise(page, name);
  const html = page.locator('html');
  const minHeight = () => html.evaluate((el) => el.style.minHeight);
  const from = await center(exercise(page, 'Row').getByLabel('Exercise name'));
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x, from.y + 24, { steps: 4 }); // past a text field's slop
  // The open card's set list, which drags on its own, goes as the card folds. Found by class, as
  // a folding list is inert: it has no role a while before it's gone
  await expect(page.locator('ul.sets')).toHaveCount(0);
  await expect(html).toHaveClass(/dragging-row/);
  expect(await minHeight()).not.toBe('');
  await page.mouse.up();
  await expect(html).not.toHaveClass(/dragging-row/);
  expect(await minHeight()).toBe('');
});

test('a quick tap on a set still makes it a warm-up, or lands in a field', async ({ page, hasTouch }) => {
  await startWorkout(page);
  await addExercise(page, 'Squat');
  const card = exercise(page, 'Squat');
  const tap = (el: Locator) => (hasTouch ? el.tap() : el.click());
  await tap(card.getByRole('button', { name: /^Set 1 of Squat/ }));
  await expect(card.getByRole('button', { name: /^Warm-up of Squat/ })).toBeVisible();
  await tap(card.getByLabel('Warm-up reps'));
  await expect(card.getByLabel('Warm-up reps')).toBeFocused();
});

test.describe('swiping a set', () => {
  test.skip(({ browserName, hasTouch }) => !(hasTouch && browserName === 'chromium'), 'Touch through Chromium only');

  /** A finger from x0 to x1 across the middle of `row`, in a quick run of moves. */
  async function swipe(page: Page, row: Locator, x0: number, x1: number) {
    const y = (await center(row)).y;
    const cdp = await page.context().newCDPSession(page);
    const touch = async (type: 'touchStart' | 'touchMove' | 'touchEnd', x: number) => {
      await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
    };
    await touch('touchStart', x0);
    for (let i = 1; i <= 8; i++) await touch('touchMove', x0 + ((x1 - x0) * i) / 8);
    await page.waitForTimeout(50); // slow at the end, so it isn't a flick
    await touch('touchEnd', x1);
    await cdp.detach();
  }

  const setRows = (card: Locator) => card.getByRole('list', { name: /^Sets of/ }).locator(':scope > li');

  test('deletes it once past 40% of the row, and undo brings it back', async ({ page }) => {
    await startWorkout(page);
    const card = await squatSets(page);
    const row = setRows(card).nth(1);
    const box = (await row.boundingBox())!;
    await swipe(page, row, box.x + box.width - 30, box.x + box.width * 0.4);
    await expect.poll(() => weights(card)).toEqual(['60', '80']);
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect.poll(() => weights(card)).toEqual(['60', '70', '80']);
  });

  test('springs back from a short swipe, and ignores one from the screen edge', async ({ page }) => {
    await startWorkout(page);
    const card = await squatSets(page);
    const row = setRows(card).nth(1);
    const box = (await row.boundingBox())!;
    await swipe(page, row, box.x + box.width - 30, box.x + box.width - 90);
    const width = page.viewportSize()!.width;
    await swipe(page, row, width - 5, 20);
    await page.waitForTimeout(300);
    await expect.poll(() => weights(card)).toEqual(['60', '70', '80']);
  });
});
