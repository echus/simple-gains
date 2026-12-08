import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { addExercise, openCalendar, openSettings, startWorkout } from './helpers.ts';

// Export to and import from a CSV file through Settings

async function chooseFile(page: Page, name: string, text: string) {
  await openSettings(page);
  await page.getByLabel('CSV file to import').setInputFiles({ name, mimeType: 'text/csv', buffer: Buffer.from(text) });
}

/** A squat set logged on Friday 20 November. */
async function loggedSquat(page: Page) {
  await page.clock.install({ time: new Date(2026, 10, 20, 18, 5) });
  await startWorkout(page);
  await addExercise(page, 'Squat');
  await page.getByLabel('Set 1 weight in kg').fill('100');
  await page.getByLabel('Set 1 reps').fill('5');
  await page.getByRole('button', { name: 'Set 1 done' }).click();
  await expect(page.getByRole('button', { name: 'Set 1 done' })).toHaveAttribute('aria-pressed', 'true');
}

test('exports every workout to a CSV file, as a download where files can\'t be shared', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'canShare', { value: undefined }));
  await loggedSquat(page);
  await openSettings(page);
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export CSV' }).click()]);
  expect(download.suggestedFilename()).toBe('simple-gains-2026-11-20.csv');
  const text = await readFile((await download.path())!, 'utf8');
  const [header, row, ...rest] = text.split('\n');
  expect(header).toBe('date,workout,exercise,canonical_id,set,weight,unit,reps,is_warmup,notes,done,workout_notes,time,distance,distance_unit,row_type,reps_max,block,block_start,block_weeks,weekday,created_at,archived,ended_at');
  // Made when it started, and its last change if after that, as ISO timestamps
  const iso = '2026-11-\\d{2}T\\d{2}:\\d{2}:\\d{2}\\.\\d{3}Z';
  expect(row).toMatch(new RegExp(`^2026-11-20T18:05,Friday session,Squat,barbell_back_squat,1,100,kg,5,false,,true,,,,,,,,,,,${iso},,(${iso})?$`));
  expect(rest).toEqual([]);
});

test('imports a file after a summary, and adds nothing the second time', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 10, 30, 12, 0) });
  await page.goto('/');
  const csv = 'date,workout,exercise,weight,reps\n2026-11-20T18:05,Upper A,Bench press,60,8\n2026-11-20T18:05,Upper A,Bench press,60,8\n2026-11-20T18:05,Upper A,Bench press,bad,8\n';
  await chooseFile(page, 'old.csv', csv);
  const summary = page.getByRole('region', { name: 'Summary' });
  await expect(summary).toContainText('The import adds 1 session and 2 sets.');
  await expect(summary).toContainText('The import does not add 1 row. It has errors.');
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await expect(page.getByText('The import added 1 session and 2 sets.')).toBeVisible();
  await page.getByRole('button', { name: 'Back to Today' }).click();
  await openCalendar(page);
  await page.getByRole('button', { name: 'Show every session in November' }).click();
  await expect(page.getByRole('list', { name: 'Sessions' })).toContainText('Upper A');

  await chooseFile(page, 'old.csv', csv);
  await expect(summary).toContainText('The import has nothing to add. You have all of it already.');
  await expect(summary).toContainText('The import does not add 2 sets. You have them already.');
  await expect(page.getByRole('button', { name: 'Import', exact: true })).toBeDisabled();
});

test('refuses a file without a needed column', async ({ page }) => {
  await page.goto('/');
  await chooseFile(page, 'bad.csv', 'date,exercise,weight\n2026-11-20,Squat,60\n');
  await expect(page.getByText('The file has no "reps" column.')).toBeVisible();
});

test('asks about a name that may be a logged exercise', async ({ page }) => {
  await page.goto('/');
  await chooseFile(page, 'a.csv', 'date,exercise,weight,reps\n2026-11-19,Dumbbell shoulder press,20,10\n');
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await page.getByRole('button', { name: 'Back to Today' }).click();
  await chooseFile(page, 'b.csv', 'date,exercise,weight,reps\n2026-11-20,shoulder press,22,10\n');
  const ask = page.getByRole('group', { name: 'Which exercise is shoulder press?' });
  await expect(ask.getByRole('button', { name: 'Its own exercise' })).toHaveAttribute('aria-pressed', 'true');
  await ask.getByRole('button', { name: 'Dumbbell shoulder press' }).click();
  await expect(ask.getByRole('button', { name: 'Dumbbell shoulder press' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await expect(page.getByText('The import added 1 session and 1 set.')).toBeVisible();
});

test('hands the file to the share sheet where files can be shared', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'canShare', { value: () => true });
    Object.defineProperty(navigator, 'share', {
      value: async (data: { files: File[] }) => {
        (window as unknown as { shared: string }).shared = `${data.files[0].name}\n${await data.files[0].text()}`;
      },
    });
  });
  await loggedSquat(page);
  await openSettings(page);
  await page.getByRole('button', { name: 'Export CSV' }).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { shared?: string }).shared)).toContain('simple-gains-2026-11-20.csv\ndate,workout');
});
