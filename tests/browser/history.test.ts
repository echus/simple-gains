import { expect, test, type Page } from '@playwright/test';
import { addExercise, exercise, openSettings, startWorkout } from './helpers.ts';

// An exercise's progress: from its menu or the Progress tab, its best set, a chart and every session

async function importSessions(page: Page) {
  const rows = ['date,workout,exercise,set,weight,reps'];
  for (const [d, w] of [['2026-11-02', 57.5], ['2026-11-09', 60], ['2026-11-16', 62.5]] as const)
    for (let s = 1; s <= 2; s++) rows.push(`${d}T18:00,Upper A,Bench press,${s},${w},8`);
  await openSettings(page);
  await page.getByLabel('CSV file to import').setInputFiles({ name: 'h.csv', mimeType: 'text/csv', buffer: Buffer.from(rows.join('\n')) });
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await page.getByRole('button', { name: 'Back to Today' }).click();
}

test('shows the best set and how far it has come, a chart and each session', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 10, 20, 18, 0) });
  await page.goto('/');
  await importSessions(page);
  await startWorkout(page);
  await addExercise(page, 'Bench press');
  await exercise(page, 'Bench press').getByRole('button', { name: 'More for Bench press' }).click();
  await page.getByRole('menuitem', { name: 'History' }).click();

  await expect(page).toHaveURL(/#\/e\/barbell_bench_press$/);
  await expect(page.getByRole('heading', { name: 'Bench press' })).toBeVisible();
  await expect(page.locator('.best-set')).toHaveText('8 × 62.5 kg');
  await expect(page.locator('.gain')).toHaveText('+5 kg since Mon, Nov 2');
  const sessions = page.getByRole('list', { name: 'Sessions' }).getByRole('listitem');
  await expect(sessions).toHaveCount(3); // the three imported - not today's, with nothing done
  await expect(sessions.nth(0)).toContainText('Mon, Nov 16');
  await expect(sessions.nth(0)).toContainText('8 × 62.5 kg');

  // The chart, and its readout for the session pointed at
  const chart = page.getByRole('img', { name: /^Best set each session/ });
  await expect(chart).toBeVisible();
  const box = (await chart.boundingBox())!;
  await page.mouse.move(box.x + box.width - 12, box.y + box.height / 2);
  await expect(page.locator('.readout')).toContainText('best set 8 × 62.5 kg');
  await page.getByRole('group', { name: 'Chart shows' }).getByRole('button', { name: 'Est. 1RM' }).click();
  await expect(page.getByRole('img', { name: /^Estimated one-rep max/ })).toBeVisible();

  // A session opens it
  await sessions.nth(0).click();
  await expect(page).toHaveURL(/#\/2026-11-16$/);
});

test('opens from the exercise menu', async ({ page }) => {
  await startWorkout(page);
  await addExercise(page, 'Squat');
  await exercise(page, 'Squat').getByRole('button', { name: 'More for Squat' }).click();
  await page.getByRole('menuitem', { name: 'History' }).click();
  await expect(page).toHaveURL(/#\/e\/barbell_back_squat$/);
  await expect(page.getByRole('heading', { name: 'Back squat' })).toBeVisible();
});

test('lists every exercise logged on Progress, the latest done first, each with its best and its trend', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 10, 20, 18, 0) });
  await page.goto('/');
  await importSessions(page);
  await startWorkout(page);
  await addExercise(page, 'Squat');
  await page.getByRole('link', { name: 'Today' }).click();
  await page.getByRole('link', { name: 'Progress' }).click();

  await expect(page).toHaveURL(/#\/e$/);
  const rows = page.getByRole('list', { name: 'Exercises' }).getByRole('link');
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText('Back squat');
  await expect(rows.nth(1)).toContainText('Bench press');
  await expect(rows.nth(1)).toContainText('8 × 62.5 kg');
  await expect(rows.nth(1)).toContainText('+5 kg'); // over the last eight weeks

  // Found by name
  await page.getByLabel('Search exercises').fill('bench');
  await expect(rows).toHaveCount(1);
  await page.getByLabel('Search exercises').fill('squat');
  const lower = rows;

  await lower.click();
  await expect(page).toHaveURL(/#\/e\/barbell_back_squat$/);
});
