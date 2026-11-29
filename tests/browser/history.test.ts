import { expect, test, type Page } from '@playwright/test';
import { addExercise, exercise, startWorkout } from './helpers.ts';

// An exercise's history: from its Best chip, its menu or the list of exercises, a chart and every session

async function importSessions(page: Page) {
  const rows = ['date,workout,exercise,set,weight,reps'];
  for (const [d, w] of [['2026-11-02', 57.5], ['2026-11-09', 60], ['2026-11-16', 62.5]] as const)
    for (let s = 1; s <= 2; s++) rows.push(`${d}T18:00,Upper A,Bench press,${s},${w},8`);
  await page.getByRole('button', { name: 'Options' }).click();
  await page.getByLabel('CSV file to import').setInputFiles({ name: 'h.csv', mimeType: 'text/csv', buffer: Buffer.from(rows.join('\n')) });
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await page.getByRole('button', { name: 'Back to workouts' }).click();
}

test('shows the history from the Best chip: the best set, a chart and each session', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 10, 20, 18, 0) });
  await page.goto('/');
  await importSessions(page);
  await startWorkout(page);
  await addExercise(page, 'Bench press');
  await exercise(page, 'Bench press').getByRole('link', { name: /^Best/ }).click();

  await expect(page).toHaveURL(/#\/e\/barbell_bench_press$/);
  await expect(page.getByRole('heading', { name: 'Bench press' })).toBeVisible();
  await expect(page.locator('.head .best')).toHaveText(/Best\s*8 × 62.5 kg/);
  const sessions = page.getByRole('list', { name: 'Sessions' }).getByRole('listitem');
  await expect(sessions).toHaveCount(4); // the three imported and today's
  await expect(sessions.nth(1)).toContainText('Mon, Nov 16');

  // The chart, and its readout for the session pointed at
  const chart = page.getByRole('img', { name: /^Best set each session/ });
  await expect(chart).toBeVisible();
  const box = (await chart.boundingBox())!;
  await page.mouse.move(box.x + box.width - 12, box.y + box.height / 2);
  await expect(page.locator('.readout')).toContainText('best set 8 × 62.5 kg');
  await page.getByRole('group', { name: 'Chart shows' }).getByRole('button', { name: 'Est. 1RM' }).click();
  await expect(page.getByRole('img', { name: /^Estimated one-rep max/ })).toBeVisible();

  // A session opens its workout
  await sessions.nth(1).click();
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

test('lists every exercise logged on a tab for its part of the body, each opening its history', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 10, 20, 18, 0) });
  await page.goto('/');
  await importSessions(page);
  await startWorkout(page);
  await addExercise(page, 'Squat');
  await page.getByRole('link', { name: 'simple gains' }).click();
  await page.getByRole('link', { name: 'Exercises' }).click();

  await expect(page).toHaveURL(/#\/e$/);
  await expect(page.getByRole('tab')).toHaveText(['Upper', 'Lower']);
  const upper = page.getByRole('list', { name: 'Upper' }).getByRole('link');
  await expect(upper).toHaveCount(1);
  await expect(upper).toContainText('Bench press');
  await expect(upper).toContainText(/Best\s*8\s*×\s*62.5 kg/); // in columns, so the spaces may not show in its text
  await expect(upper).toContainText('3 sessions · last on Mon, Nov 16');

  await page.getByRole('tab', { name: 'Lower' }).click();
  const lower = page.getByRole('list', { name: 'Lower' }).getByRole('link');
  await expect(lower).toHaveCount(1);
  await expect(lower).toContainText('Back squat');
  await expect(lower).toContainText('1 session · last on Fri, Nov 20');

  // Back from a history, the same tab
  await lower.click();
  await expect(page).toHaveURL(/#\/e\/barbell_back_squat$/);
  await page.goBack();
  await expect(page.getByRole('tab', { name: 'Lower' })).toHaveAttribute('aria-selected', 'true');
});
