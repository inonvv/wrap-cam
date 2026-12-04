// Dev experiment: can the tap model split a car into parts?
// Taps a grid of points on the car, groups the masks, saves a colored picture.
// Use: node tools/parts.mjs <photo> <tapX 0-1> <tapY 0-1> <out.png> [grid]
// Needs the dev server on port 5173.

import { chromium } from '@playwright/test';
import { writeFile } from 'node:fs/promises';

const [photo, tapX, tapY, out, grid = '18'] = process.argv.slice(2);

const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
page.on('console', (msg) => {
  if (msg.type() === 'error') console.log('console error:', msg.text());
});

await page.goto('http://localhost:5173/?video=test.mp4');
await page.getByRole('button', { name: 'Got it' }).click();
await page.locator('.tab[data-mode="photo"]').click();
await page.locator('#file').setInputFiles(photo);
await page.locator('#status', { hasText: 'Tap the car' }).waitFor({ timeout: 60000 });

const result = await page.evaluate(
  async ([tx, ty, n]) => {
    const { segment } = await import('/src/segmenter.js');
    const source = document.getElementById('photo');
    const scale = 512 / Math.max(source.width, source.height);
    const small = document.createElement('canvas');
    small.width = Math.round(source.width * scale);
    small.height = Math.round(source.height * scale);
    const ctx = small.getContext('2d');
    ctx.drawImage(source, 0, 0, small.width, small.height);

    const started = performance.now();
    const car = segment(small, { x: tx, y: ty });
    const w = car.width;
    const h = car.height;
    const inCar = (i) => car.data[i] > 0.5;
    let carArea = 0;
    let minX = w, minY = h, maxX = 0, maxY = 0;
    for (let i = 0; i < w * h; i++) {
      if (!inCar(i)) continue;
      carArea++;
      const x = i % w;
      const y = (i - x) / w;
      minX = Math.min(minX, x); maxX = Math.max(maxX, x);
      minY = Math.min(minY, y); maxY = Math.max(maxY, y);
    }

    // Tap a grid of points inside the car. Keep each different mask one time.
    const parts = [];
    let taps = 0;
    for (let gy = 0; gy < n; gy++) {
      for (let gx = 0; gx < n; gx++) {
        const x = Math.round(minX + ((gx + 0.5) / n) * (maxX - minX));
        const y = Math.round(minY + ((gy + 0.5) / n) * (maxY - minY));
        if (!inCar(y * w + x)) continue;
        taps++;
        const found = segment(small, { x: x / w, y: y / h });
        if (!found) continue;
        const bits = new Uint8Array(w * h);
        let area = 0;
        let inside = 0;
        for (let i = 0; i < w * h; i++) {
          if (found.data[i] > 0.5) {
            bits[i] = 1;
            area++;
            if (inCar(i)) inside++;
          }
        }
        if (!area) continue;
        let same = null;
        for (const part of parts) {
          let both = 0;
          for (let i = 0; i < w * h; i++) both += bits[i] & part.bits[i];
          if (both / (area + part.area - both) > 0.7) {
            same = part;
            break;
          }
        }
        if (same) same.hits++;
        else parts.push({ bits, area, inside, hits: 1, at: [x, y] });
      }
    }
    const ms = Math.round(performance.now() - started);

    // Color each pixel by the smallest part that covers it.
    parts.sort((a, b) => a.area - b.area);
    const image = ctx.getImageData(0, 0, small.width, small.height);
    const sx = w / small.width;
    const sy = h / small.height;
    const hue = (k) => {
      const a = (k * 137.5 * Math.PI) / 180;
      return [128 + 127 * Math.cos(a), 128 + 127 * Math.cos(a + 2.1), 128 + 127 * Math.cos(a + 4.2)];
    };
    for (let y = 0; y < small.height; y++) {
      for (let x = 0; x < small.width; x++) {
        const i = Math.floor(y * sy) * w + Math.floor(x * sx);
        const k = parts.findIndex((p) => p.area < carArea * 0.6 && p.bits[i]);
        if (k < 0) continue;
        const c = hue(k);
        const o = (y * small.width + x) * 4;
        for (let j = 0; j < 3; j++) image.data[o + j] = image.data[o + j] * 0.35 + c[j] * 0.65;
      }
    }
    ctx.putImageData(image, 0, 0);
    return {
      png: small.toDataURL('image/png'),
      ms,
      taps,
      mask: [w, h],
      carPart: +(carArea / (w * h)).toFixed(3),
      parts: parts.map((p) => ({
        ofCar: +(p.area / carArea).toFixed(3),
        inCar: +(p.inside / p.area).toFixed(2),
        hits: p.hits,
        at: p.at,
      })),
    };
  },
  [Number(tapX), Number(tapY), Number(grid)],
);

await writeFile(out, Buffer.from(result.png.split(',')[1], 'base64'));
delete result.png;
console.log(JSON.stringify(result));
await browser.close();
console.log('saved', out);
