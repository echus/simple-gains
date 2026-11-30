import { expect, test, type Page } from '@playwright/test';
import { addExercise, exercise, startWorkout } from './helpers.ts';

// Sync through WebDAV between two devices: two browser contexts, each with its own database,
// and one small WebDAV server kept in memory here

const SERVER = 'https://dav.example.test/files/';
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, PUT, DELETE, PROPFIND, MKCOL, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Depth, Content-Type',
};

function webdav() {
  const files = new Map<string, { body: string; etag: string; at: Date }>();
  let folder = false;
  let n = 0;
  return async (page: Page) =>
    page.route(`${SERVER}**`, async (route) => {
      const req = route.request();
      const path = new URL(req.url()).pathname.replace('/files/', '');
      const reply = (status: number, body = '', headers = {}) => route.fulfill({ status, body, headers: { ...CORS, ...headers } });
      if (req.method() === 'OPTIONS') return reply(204);
      if (req.headers()['authorization'] !== `Basic ${btoa('lifter:secret')}`) return reply(401);
      if (req.method() === 'PROPFIND') {
        if (path === '') return reply(207, '<d:multistatus xmlns:d="DAV:"/>');
        if (!folder) return reply(404);
        const entries = [...files].map(
          ([name, f]) => `<d:response><d:href>/files/simple-gains/${name}</d:href><d:propstat><d:prop><d:getetag>${f.etag}</d:getetag><d:getlastmodified>${f.at.toUTCString()}</d:getlastmodified></d:prop></d:propstat></d:response>`,
        );
        return reply(207, `<d:multistatus xmlns:d="DAV:"><d:response><d:href>/files/simple-gains/</d:href></d:response>${entries.join('')}</d:multistatus>`);
      }
      const name = path.replace('simple-gains/', '');
      if (req.method() === 'MKCOL') return (folder = true), reply(201);
      if (req.method() === 'PUT') {
        if (!folder) return reply(409);
        files.set(name, { body: req.postData() ?? '', etag: `"${++n}"`, at: new Date() });
        return reply(201);
      }
      if (req.method() === 'GET') return files.has(name) ? reply(200, files.get(name)!.body) : reply(404);
      return reply(405);
    });
}

/** Syncs until the list shows what another device pushed - its push may still be on the way. */
async function syncUntil(page: Page, check: () => Promise<void>) {
  const now = page.getByRole('button', { name: 'Sync now' });
  await expect(async () => {
    if (!(await now.isVisible())) await page.getByRole('button', { name: 'Synced with WebDAV' }).click();
    await now.click();
    await check();
  }).toPass({ timeout: 15_000 });
  // Closed again: open, it lies over Today at the top of the page
  await page.getByRole('button', { name: 'Synced with WebDAV' }).click();
  await expect(now).toHaveCount(0);
}

async function connect(page: Page) {
  await page.getByRole('button', { name: 'Sync and backup' }).click();
  await page.getByRole('tab', { name: 'WebDAV' }).click();
  await page.getByRole('button', { name: 'Connect WebDAV' }).click();
  await page.getByLabel('Folder address').fill(SERVER);
  await page.getByLabel('Username').fill('lifter');
  await page.getByLabel('Password').fill('secret');
  await page.getByRole('button', { name: 'Connect', exact: true }).click();
  await expect(page.getByText(/^Synced/)).toBeVisible();
  // Closed again: open, it lies over Today at the top of the page
  await page.getByRole('button', { name: 'Synced with WebDAV' }).click();
  await expect(page.getByRole('dialog', { name: 'Sync and backup' })).toHaveCount(0);
}

test('syncs workouts, changes and deletes between two devices', async ({ browser }) => {
  const server = webdav();
  const a = await (await browser.newContext()).newPage();
  const b = await (await browser.newContext()).newPage();
  await server(a);
  await server(b);

  // A logs a workout and connects
  await startWorkout(a);
  await a.getByLabel('Workout name').fill('Legs');
  await addExercise(a, 'Squat');
  await exercise(a, 'Squat').getByLabel('Set 1 weight in kg').fill('100');
  await a.getByRole('link', { name: 'simple gains' }).click();
  await connect(a);

  // B connects and gets it
  await b.goto('/');
  await connect(b);
  const list = b.getByRole('list', { name: 'Today' });
  await expect(list).toContainText('Legs');
  await expect(list).toContainText('Squat');

  // B renames it, A takes the change in
  await list.getByRole('link').click();
  await b.getByLabel('Workout name').fill('Heavy legs');
  await b.getByRole('link', { name: 'simple gains' }).click();
  await b.getByRole('button', { name: 'Synced with WebDAV' }).click();
  await b.getByRole('button', { name: 'Sync now' }).click();
  await syncUntil(a, () => expect(a.getByRole('list', { name: 'Today' })).toContainText('Heavy legs', { timeout: 1_000 }));

  // A deletes it, B drops it too
  await a.getByRole('list', { name: 'Today' }).getByRole('link').click();
  await a.getByRole('button', { name: 'More for workout' }).click();
  await a.getByRole('menuitem', { name: 'Delete workout' }).click();
  await a.getByRole('menuitem', { name: 'Delete this workout?' }).click();
  await a.getByRole('button', { name: 'Synced with WebDAV' }).click();
  await a.getByRole('button', { name: 'Sync now' }).click();
  await syncUntil(b, () => expect(b.getByRole('list', { name: 'Today' })).toHaveCount(0, { timeout: 1_000 }));
});

test('the sign-in Worker answers the app only, and says when Drive is not set up', async ({ page }) => {
  await page.goto('/');
  const status = (path: string, method: string, body?: string) =>
    page.evaluate(async ([p, m, b]) => (await fetch(p, { method: m, body: b, headers: { 'Content-Type': 'application/json' } })).status, [path, method, body] as const);
  expect(await status('/auth/token', 'GET')).toBe(403); // not a POST
  // This build has no Google client: a working sign-in needs one (see wrangler.jsonc)
  expect(await status('/auth/token', 'POST', JSON.stringify({ connection: '0'.repeat(26) }))).toBe(501);
});
