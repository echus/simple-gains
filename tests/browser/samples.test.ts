import { expect, test } from '@playwright/test';
import { newSession, openCalendar, toTab } from './helpers.ts';

// A first visit shows a few sample sessions. Automated browsers get none (see main.ts): this
// test says it isn't one

test('shows sample sessions on a first visit, gone once one of my own starts', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'webdriver', { get: () => false }));
  await page.clock.install({ time: new Date(2026, 10, 30, 12, 0) });
  await page.goto('/');
  await expect(page.getByText('These are sample sessions')).toBeVisible();
  await openCalendar(page);
  await page.getByRole('button', { name: 'Show every session in November' }).click();
  const list = page.getByRole('list', { name: 'Sessions' });
  await expect(list.getByRole('listitem')).toHaveCount(4);

  await toTab(page, 'Today');
  await newSession(page);
  await page.getByLabel('Session name').fill('Mine');
  await toTab(page, 'Today');
  await expect(page.getByText('These are sample sessions')).toHaveCount(0);
  await openCalendar(page);
  await expect(list.getByRole('listitem')).toHaveCount(1);
});
