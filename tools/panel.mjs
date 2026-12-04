// Dev experiment: grow one panel from each tap with plain picture math, no new model.
// Each tap gets its own color and number. Red: the rest of the car.
// Use: node tools/panel.mjs <plan.json> <outDir>
// plan: [{ "photo": path, "car": [x, y], "taps": [{ "name": "hood", "at": [x, y] }] }], x and y from 0 to 1.
// Needs the dev server on port 5173.

import { chromium } from '@playwright/test';
import { readFile, writeFile } from 'node:fs/promises';
import { basename } from 'node:path';

const [planPath, outDir] = process.argv.slice(2);
const plan = JSON.parse(await readFile(planPath, 'utf8'));

const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
await page.goto('http://localhost:5173/?video=test.mp4');
await page.getByRole('button', { name: 'Got it' }).click();
await page.locator('.tab[data-mode="photo"]').click();
for (const job of plan) {
await page.locator('#file').setInputFiles(job.photo);
await page.locator('#message', { hasText: 'Tap the car' }).waitFor({ timeout: 60000 });
await page.waitForFunction(() => window.wrapcam.ready.then(() => true), null, { timeout: 60000 });

const result = await page.evaluate(
  async ([carAt, taps]) => {
    const { segment } = await import('/src/segmenter.js');
    const source = document.getElementById('photo');
    const scale = 512 / Math.max(source.width, source.height);
    const small = document.createElement('canvas');
    const W = (small.width = Math.round(source.width * scale));
    const H = (small.height = Math.round(source.height * scale));
    const ctx = small.getContext('2d');
    ctx.drawImage(source, 0, 0, W, H);
    const image = ctx.getImageData(0, 0, W, H);
    const px = image.data;
    const car = segment(small, { x: carAt[0], y: carAt[1] });
    const inCar = (x, y) =>
      car.data[Math.floor((y / H) * car.height) * car.width + Math.floor((x / W) * car.width)] > 0.5;

    const gray = new Float32Array(W * H);
    for (let i = 0; i < W * H; i++) gray[i] = (px[i * 4] * 0.299 + px[i * 4 + 1] * 0.587 + px[i * 4 + 2] * 0.114) / 255;
    const edge = new Float32Array(W * H);
    for (let y = 1; y < H - 1; y++) {
      for (let x = 1; x < W - 1; x++) {
        const i = y * W + x;
        edge[i] = Math.hypot(gray[i + 1] - gray[i - 1], gray[i + W] - gray[i - W]);
      }
    }
    let carSize = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (inCar(x, y)) carSize++;

    // Grow one panel from each tap: same color as the tap, stop at edges.
    const owner = new Uint8Array(W * H);
    const rows = [];
    taps.forEach((tap, t) => {
      const began = performance.now();
      const start = Math.floor(tap.at[1] * H) * W + Math.floor(tap.at[0] * W);
      const seed = [0, 0, 0];
      let n = 0;
      for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
        const i = (start + dy * W + dx) * 4;
        seed[0] += px[i]; seed[1] += px[i + 1]; seed[2] += px[i + 2]; n++;
      }
      const far = (i) => Math.hypot(px[i * 4] - seed[0] / n, px[i * 4 + 1] - seed[1] / n, px[i * 4 + 2] - seed[2] / n);
      const seen = new Uint8Array(W * H);
      const queue = [start];
      seen[start] = 1;
      let size = 0;
      let minX = W, minY = H, maxX = 0, maxY = 0;
      while (queue.length) {
        const i = queue.pop();
        size++;
        owner[i] = t + 1;
        const x = i % W;
        const y = (i - x) / W;
        minX = Math.min(minX, x); maxX = Math.max(maxX, x);
        minY = Math.min(minY, y); maxY = Math.max(maxY, y);
        for (const j of [i - 1, i + 1, i - W, i + W]) {
          if (j < 0 || j >= W * H || seen[j]) continue;
          if (!inCar(j % W, Math.floor(j / W)) || edge[j] > 0.06 || Math.abs(gray[j] - gray[i]) > 0.03 || far(j) > 110) continue;
          seen[j] = 1;
          queue.push(j);
        }
      }
      rows.push({
        n: t + 1,
        name: tap.name,
        tapInCar: inCar(start % W, Math.floor(start / W)),
        pctOfCar: +((100 * size) / carSize).toFixed(1),
        box: [minX / W, minY / H, maxX / W, maxY / H].map((v) => +v.toFixed(2)),
        ms: Math.round(performance.now() - began),
      });
    });

    const colors = [[40, 90, 255], [40, 220, 90], [255, 200, 0], [255, 0, 220], [0, 230, 230], [255, 120, 0]];
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        if (!inCar(x, y)) continue;
        const i = y * W + x;
        const c = owner[i] ? colors[(owner[i] - 1) % 6] : [240, 50, 50];
        const mix = owner[i] ? 0.6 : 0.25;
        for (let k = 0; k < 3; k++) px[i * 4 + k] = px[i * 4 + k] * (1 - mix) + c[k] * mix;
      }
    }
    ctx.putImageData(image, 0, 0);
    ctx.font = 'bold 13px sans-serif';
    taps.forEach((tap, t) => {
      const x = tap.at[0] * W;
      const y = tap.at[1] * H;
      ctx.fillStyle = '#000';
      ctx.beginPath();
      ctx.arc(x, y, 8, 0, 7);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.fillText(String(t + 1), x - 4, y + 5);
    });
    return { png: small.toDataURL('image/png'), carPctOfPicture: +((100 * carSize) / (W * H)).toFixed(1), rows };
  },
  [job.car, job.taps],
);
const out = `${outDir}/panels-${basename(job.photo).replace(/\.\w+$/, '')}.png`;
await writeFile(out, Buffer.from(result.png.split(',')[1], 'base64'));
console.log(basename(job.photo), 'car % of picture', result.carPctOfPicture);
for (const row of result.rows) console.log('  ', JSON.stringify(row));
}
await browser.close();
