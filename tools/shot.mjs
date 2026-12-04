// Dev tool: paints a car photo in the real app and saves a screenshot.
// Use: node tools/shot.mjs <photo> <tapX 0-1> <tapY 0-1> <colorId> <out.png>
// Needs the dev server on port 5173.

import { chromium } from '@playwright/test';

const [photo, tapX, tapY, colorId, out] = process.argv.slice(2);

const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
page.on('console', (msg) => {
  if (msg.type() === 'error' || msg.type() === 'warning') console.log('console', msg.type() + ':', msg.text().slice(0, 300));
});

await page.goto('http://localhost:5173/?video=test.mp4&study=1');
await page.getByRole('button', { name: 'Got it' }).click();
await page.locator('.tab[data-mode="photo"]').click();
await page.locator('#file').setInputFiles(photo);
await page.locator('#status', { hasText: 'Tap the car' }).waitFor({ timeout: 60000 });

// Tap at a position inside the picture, not inside the canvas box.
const box = await page.locator('#view').evaluate((view) => {
  const r = view.getBoundingClientRect();
  const scale = Math.min(r.width / view.width, r.height / view.height);
  const w = view.width * scale;
  const h = view.height * scale;
  return { x: r.left + (r.width - w) / 2, y: r.top + (r.height - h) / 2, w, h };
});
await page.mouse.click(box.x + box.w * Number(tapX), box.y + box.h * Number(tapY));
await page.locator('#status', { hasText: 'Car ready' }).waitFor({ timeout: 300000 });
await page.locator(`#panel .option[data-id="${colorId}"]`).click();
await page.waitForTimeout(600);

// Optional: sticker ids after the output name. Each one is dragged a little apart.
const stickers = process.argv.slice(7);
if (stickers.length) {
  await page.locator('.tool[data-tool="decals"]').click();
  for (const [i, id] of stickers.entries()) {
    await page.locator(`#panel .option[data-id="${id}"]`).click();
    const frame = await page.locator('#decal-box').boundingBox();
    const x = frame.x + frame.width / 2;
    const y = frame.y + frame.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x - 60 + i * 90, y + 10 - i * 25, { steps: 4 });
    await page.mouse.up();
  }
  await page.waitForTimeout(400);
}

// Optional: LIVERY=top,side picks livery choices.
if (process.env.LIVERY) {
  await page.locator('.tool[data-tool="livery"]').click();
  for (const id of process.env.LIVERY.split(',')) {
    await page.locator(`#panel .option[data-id="${id}"]`).click();
    console.log('livery', id, 'message:', await page.locator('#message').textContent());
  }
  await page.waitForTimeout(500);
}
console.log('stats', JSON.stringify(await page.evaluate(() => ({ ...window.wrapcam.stats, study: { ...window.wrapcam.stats.study, rows: undefined } }))));
if (process.env.ROWS) {
  const rows = await page.evaluate((all) => window.wrapcam.stats.study.rows.filter((r) => all || !r.paint), process.env.ROWS === 'all');
  for (const r of rows) console.log('row', JSON.stringify(r));
}
console.log('isolated', await page.evaluate(() => crossOriginIsolated));
await page.screenshot({ path: out });
await browser.close();
console.log('saved', out);
