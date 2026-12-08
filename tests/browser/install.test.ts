import { expect, test } from '@playwright/test';
import { addExercise, reopenExercise, openSettings, startWorkout } from './helpers.ts';

// Installing the app, and using it with the network off

test('works offline once it has been opened', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'Service workers are driven through Chromium');
  await page.goto('/');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload(); // now the service worker serves the page
  await context.setOffline(true);
  await page.reload();
  await startWorkout(page);
  await addExercise(page, 'Squat');
  await page.getByLabel('Set 1 weight in kg').fill('100');
  await page.getByLabel('Set 1 reps').fill('5');
  await page.getByRole('button', { name: 'Set 1 done' }).click();
  await expect(page.getByRole('button', { name: 'Open Squat' })).toContainText('1 set'); // saved
  await page.reload();
  await reopenExercise(page, 'Squat');
  await expect(page.getByLabel('Set 1 weight')).toContainText('100');
  await context.setOffline(false);
});

test('has a manifest with the app icons', async ({ page }) => {
  await page.goto('/');
  const manifest = await (await page.request.get('/manifest.webmanifest')).json();
  expect(manifest).toMatchObject({ name: 'Simple Gains', display: 'standalone', start_url: '/' });
  expect(manifest.icons.map((i: { src: string }) => i.src)).toEqual(['icon-192.png', 'icon-512.png', 'icon-maskable-512.png']);
});

test('says how to install it in browsers without a prompt', async ({ page, userAgent }) => {
  const steps = /iPhone|iPad/.test(userAgent ?? '')
    ? 'Open the Share menu and tap Add to Home Screen.'
    : /Android/.test(userAgent ?? '')
      ? 'Open the browser menu and tap Add to Home screen.'
      : null;
  test.skip(!steps, 'A computer browser: its own prompt, or none');
  await page.goto('/');
  await openSettings(page);
  await expect(page.getByRole('heading', { name: 'Install app' })).toBeVisible();
  await expect(page.getByText(steps!)).toBeVisible();
});
