import { expect, test } from '@playwright/test';

// A first visit shows a few sample workouts. Automated browsers get none (see main.ts): this
// test says it isn't one

test('shows sample workouts on a first visit, gone once a workout of my own starts', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'webdriver', { get: () => false }));
  await page.clock.install({ time: new Date(2026, 10, 30, 12, 0) });
  await page.goto('/');
  await page.getByRole('button', { name: 'Show every workout in November' }).click();
  const list = page.getByRole('list', { name: 'Workouts' });
  await expect(list.getByRole('listitem')).toHaveCount(4);
  await expect(page.getByText('Sample workouts to look around')).toBeVisible();

  await page.getByRole('button', { name: 'New workout' }).click();
  await expect(page.getByRole('button', { name: 'Add exercise' })).toBeVisible();
  await page.getByLabel('Workout name').fill('Mine');
  await page.getByRole('link', { name: 'simple gains' }).click();
  await expect(list.getByRole('listitem')).toHaveCount(1);
  await expect(page.getByText('Sample workouts to look around')).toHaveCount(0);
});
