// Background worker: studies the car in a photo. The page stays smooth while it runs.
// In: { id, image, tap, rough }. Out: progress messages, then the paint map.

import { loadSam, encode, masksAt } from './sam.js';
import { findParts } from './carparts.js';
import { paintParts } from './paintrule.js';
import { loadPartsModel, nameParts } from './partsmodel.js';
import { layoutStripes } from './stripes.js';

// Half-size copy of the picture, for color checks.
function half(image) {
  const width = image.width / 2;
  const height = image.height / 2;
  const out = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const from = (y * 2 * image.width + x * 2) * 4;
      for (let c = 0; c < 3; c++) {
        out[(y * width + x) * 4 + c] =
          (image.data[from + c] + image.data[from + 4 + c] + image.data[from + image.width * 4 + c] + image.data[from + image.width * 4 + 4 + c]) / 4;
      }
    }
  }
  return out;
}

async function study({ id, image, tap, rough }) {
  const progress = (value) => self.postMessage({ id, type: 'progress', value });
  const started = performance.now();
  progress(0.02);
  await loadSam();
  progress(0.1);
  await encode(image);
  const encoded = performance.now();
  progress(0.35);
  const found = await findParts(masksAt, tap, rough, (v) => progress(0.35 + 0.55 * v));
  if (!found) {
    self.postMessage({ id, type: 'done', result: null });
    return;
  }
  await loadPartsModel();
  const named = await nameParts(image, found);
  const painted = paintParts(half(image), found, tap, named.names);
  const stripes = layoutStripes({ label: found.label, names: named.names, isPaint: painted.isPaint, paint: painted.paint, kind: named.kind, width: found.width, height: found.height, carSize: painted.carSize });
  self.postMessage({
    id,
    type: 'done',
    result: {
      stripes,
      mask: painted.paint,
      width: found.width,
      height: found.height,
      box: found.box,
      body: painted.body,
      parts: found.count,
      pctPaint: painted.pctPaint,
      rows: painted.rows,
      seconds: { read: +((encoded - started) / 1000).toFixed(1), total: +((performance.now() - started) / 1000).toFixed(1) },
    },
  });
}

let line = Promise.resolve();
self.onmessage = (event) => {
  // One study at a time, in order.
  line = line.then(() => study(event.data)).catch((err) => {
    self.postMessage({ id: event.data.id, type: 'error', message: String(err) });
  });
};
