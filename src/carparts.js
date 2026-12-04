// Splits the car into parts: taps a grid of points on it and keeps every different mask.

const GRID = 18; // taps per side of the car box
const BATCH = 24; // taps per model run

// Reads a small mask at double size, with soft edges. Returns 1 where inside.
function grow(logits, width, height) {
  const W = width * 2;
  const H = height * 2;
  const out = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) {
    const fy = Math.min(height - 1, Math.max(0, (y + 0.5) / 2 - 0.5));
    const y0 = Math.floor(fy);
    const y1 = Math.min(height - 1, y0 + 1);
    const wy = fy - y0;
    for (let x = 0; x < W; x++) {
      const fx = Math.min(width - 1, Math.max(0, (x + 0.5) / 2 - 0.5));
      const x0 = Math.floor(fx);
      const x1 = Math.min(width - 1, x0 + 1);
      const wx = fx - x0;
      const top = logits[y0 * width + x0] * (1 - wx) + logits[y0 * width + x1] * wx;
      const low = logits[y1 * width + x0] * (1 - wx) + logits[y1 * width + x1] * wx;
      out[y * W + x] = top * (1 - wy) + low * wy > 0 ? 1 : 0;
    }
  }
  return out;
}

// One mask out of a model answer, with its size and box.
function cut(answer, index) {
  const size = answer.width * answer.height;
  const logits = answer.masks.slice(index * size, (index + 1) * size);
  let area = 0;
  let minX = answer.width, minY = answer.height, maxX = 0, maxY = 0;
  for (let i = 0; i < size; i++) {
    if (logits[i] <= 0) continue;
    area++;
    const x = i % answer.width;
    const y = (i - x) / answer.width;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  return { logits, area, minX, minY, maxX, maxY, score: answer.scores[index] };
}

function overlap(a, b) {
  if (a.minX > b.maxX || b.minX > a.maxX || a.minY > b.maxY || b.minY > a.maxY) return 0;
  let both = 0;
  for (let i = 0; i < a.logits.length; i++) if (a.logits[i] > 0 && b.logits[i] > 0) both++;
  return both / (a.area + b.area - both);
}

// How much a mask agrees with the quick outline of the car, 0 to 1.
function agree(mask, width, height, rough) {
  let both = 0;
  let either = 0;
  for (let y = 0; y < height; y++) {
    const ry = Math.min(rough.height - 1, Math.floor(((y + 0.5) / height) * rough.height));
    for (let x = 0; x < width; x++) {
      const a = mask.logits[y * width + x] > 0;
      const b = rough.data[ry * rough.width + Math.min(rough.width - 1, Math.floor(((x + 0.5) / width) * rough.width))] > 127;
      if (a && b) both++;
      if (a || b) either++;
    }
  }
  return either ? both / either : 0;
}

// Adds the outside bits that are mirrors to the car, each as a new part. kind: part kind per pixel.
// Returns how many were added.
export function addMirrors(found, kind, mirror) {
  let added = 0;
  for (const mask of found.outside) {
    let out = 0;
    let hits = 0;
    for (let i = 0; i < mask.length; i++) {
      if (!mask[i] || found.car[i]) continue;
      out++;
      if (kind[i] === mirror) hits++;
    }
    // The model is unsure on small far mirrors: a fifth of the bit is enough. Other bits score zero.
    if (!out || hits < 0.2 * out) continue;
    found.count++;
    added++;
    for (let i = 0; i < mask.length; i++) {
      if (!mask[i] || found.car[i]) continue;
      found.car[i] = 1;
      found.label[i] = found.count;
    }
  }
  return added;
}

// masksAt: from sam.js. tap: { x, y } on the car, 0 to 1. onProgress(0 to 1).
// rough: the quick outline of the car { data, width, height }, or null.
// Returns { car, label, count, width, height, box }.
// car: 1 inside the car. label: part number per pixel, 0 for none. box: the car, 0 to 1.
export async function findParts(masksAt, tap, rough, onProgress) {
  // The whole car: the mask at the tap that agrees best with the quick outline.
  // With no outline: the biggest sure mask.
  const first = await masksAt([tap]);
  let car = null;
  let best = -1;
  for (let k = 0; k < 3; k++) {
    const mask = cut(first, k);
    if (!mask.area) continue;
    const value = rough ? agree(mask, first.width, first.height, rough) : mask.score > 0.7 ? mask.area : -1;
    if (value > best) {
      best = value;
      car = mask;
    }
  }
  if (!car || car.area < 20) return null;
  const { width, height } = first;

  const points = [];
  for (let gy = 0; gy < GRID; gy++) {
    for (let gx = 0; gx < GRID; gx++) {
      const x = Math.floor(car.minX + ((gx + 0.5) / GRID) * (car.maxX - car.minX));
      const y = Math.floor(car.minY + ((gy + 0.5) / GRID) * (car.maxY - car.minY));
      if (car.logits[y * width + x] > 0) points.push({ x: (x + 0.5) / width, y: (y + 0.5) / height });
    }
  }

  const parts = [];
  for (let from = 0; from < points.length; from += BATCH) {
    const answer = await masksAt(points.slice(from, from + BATCH));
    for (let index = 0; index < answer.scores.length; index++) {
      if (answer.scores[index] < 0.8) continue;
      const mask = cut(answer, index);
      if (mask.area < 0.002 * car.area || mask.area > 0.6 * car.area) continue;
      let inside = 0;
      for (let i = 0; i < mask.logits.length; i++) if (mask.logits[i] > 0 && car.logits[i] > 0) inside++;
      if (inside < 0.9 * mask.area) continue;
      // Same part found before: keep the surer one.
      const twin = parts.findIndex((p) => Math.min(p.area, mask.area) > 0.8 * Math.max(p.area, mask.area) && overlap(p, mask) > 0.8);
      if (twin < 0) parts.push(mask);
      else if (mask.score > parts[twin].score) parts[twin] = mask;
    }
    onProgress(Math.min(1, (from + BATCH) / points.length));
  }

  // Bits that stick out of the outline (mirror caps on a front photo): taps in a thin ring around the car.
  const reach = Math.max(2, Math.round(0.05 * Math.max(car.maxX - car.minX, car.maxY - car.minY)));
  const inCar = (x, y) => x >= 0 && y >= 0 && x < width && y < height && car.logits[y * width + x] > 0;
  const ring = [];
  for (let y = Math.max(0, car.minY - reach); y <= Math.min(height - 1, car.maxY + reach); y += reach) {
    for (let x = Math.max(0, car.minX - reach); x <= Math.min(width - 1, car.maxX + reach); x += reach) {
      if (inCar(x, y)) continue;
      if (inCar(x - reach, y) || inCar(x + reach, y) || inCar(x, y - reach) || inCar(x, y + reach)) ring.push({ x: (x + 0.5) / width, y: (y + 0.5) / height });
    }
  }
  const outside = [];
  for (let from = 0; from < ring.length; from += BATCH) {
    const answer = await masksAt(ring.slice(from, from + BATCH));
    for (let index = 0; index < answer.scores.length; index++) {
      if (answer.scores[index] < 0.8) continue;
      const mask = cut(answer, index);
      if (mask.area < 0.002 * car.area || mask.area > 0.03 * car.area) continue;
      let inside = 0;
      let touch = 0;
      for (let i = 0; i < mask.logits.length; i++) {
        if (mask.logits[i] <= 0) continue;
        if (car.logits[i] > 0) inside++;
        else if (inCar((i % width) - 2, Math.floor(i / width)) || inCar((i % width) + 2, Math.floor(i / width)) || inCar(i % width, Math.floor(i / width) - 2) || inCar(i % width, Math.floor(i / width) + 2)) touch++;
      }
      if (inside > 0.5 * mask.area || !touch) continue;
      if (!outside.some((p) => overlap(p, mask) > 0.5)) outside.push(mask);
    }
  }
  outside.sort((a, b) => a.area - b.area);

  // Each pixel belongs to the smallest part that covers it.
  parts.sort((a, b) => a.area - b.area);
  const W = width * 2;
  const H = height * 2;
  const carBig = grow(car.logits, width, height);
  const label = new Int16Array(W * H);
  parts.forEach((part, n) => {
    const big = grow(part.logits, width, height);
    for (let i = 0; i < W * H; i++) if (big[i] && carBig[i] && !label[i]) label[i] = n + 1;
  });
  return {
    car: carBig,
    label,
    count: parts.length,
    outside: outside.map((mask) => grow(mask.logits, width, height)),
    width: W,
    height: H,
    box: { x: car.minX / width, y: car.minY / height, w: (car.maxX - car.minX + 1) / width, h: (car.maxY - car.minY + 1) / height },
  };
}
