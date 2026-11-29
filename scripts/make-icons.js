// Makes the app's home screen icons from the logo in public/favicon.svg: the "g" of "gains"
// (Inter Display, weight 600).
// - public/icon-192.png, icon-512.png: home screens (the manifest), the g in ink on white to the
//   edges - the phone rounds the corners itself
// - public/apple-touch-icon.png (180): iPhone and iPad home screens, the same
// - public/icon-maskable-512.png: Android, which crops to its own shape: the g smaller, inside
//   the middle 80% it keeps
//
// node scripts/make-icons.js

import { readFile, writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const INK = '#1b1c1f';
const PAPER = '#ffffff';

// The g's outline and how the favicon places it in its 16×16 tile
const favicon = await readFile('public/favicon.svg', 'utf8');
const d = /<path[^>]*\sd="([^"]+)"/.exec(favicon)[1];
const [, k, cx, cy] = /translate\(8 8\) scale\(([\d.]+) -[\d.]+\) translate\(-?(\d+) -?(\d+)\)/.exec(favicon).map(Number);

/** The g on white in a size × size box, `fill` of the box tall (x-height to descender). */
function icon(size, fill) {
  const scale = ((size * fill) / 16 / 11.5) * 16 * k; // as the favicon's 11.5 of 16, then `fill`
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <rect width="${size}" height="${size}" fill="${PAPER}"/>
  <path fill="${INK}" transform="translate(${size / 2} ${size / 2}) scale(${scale} ${-scale}) translate(-${cx} -${cy})" d="${d}"/>
</svg>`;
}

const browser = await chromium.launch();
const page = await browser.newPage();
async function png(svg, size) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<body style="margin:0">${svg}</body>`);
  return page.screenshot({ clip: { x: 0, y: 0, width: size, height: size } });
}

for (const size of [192, 512]) await writeFile(`public/icon-${size}.png`, await png(icon(size, 0.62), size));
await writeFile('public/apple-touch-icon.png', await png(icon(180, 0.62), 180));
await writeFile('public/icon-maskable-512.png', await png(icon(512, 0.46), 512));
await browser.close();
