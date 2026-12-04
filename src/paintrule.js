// Decides which parts of the car are paint. Glass, lights, tires, grille and trim are not.
// A part is paint when most of it has the body color and it is smooth.

// Screen color to Lab, all three from 0 to 255 (128 is "no color" for a and b).
function toLab(r, g, b) {
  const lin = (v) => (v > 10.3148 ? ((v / 255 + 0.055) / 1.055) ** 2.4 : v / 3294.6);
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const R = lin(r), G = lin(g), B = lin(b);
  const fx = f((0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.9505);
  const fy = f(0.2126 * R + 0.7152 * G + 0.0722 * B);
  const fz = f((0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.089);
  return [(116 * fy - 16) * 2.55, 500 * (fx - fy) + 128, 200 * (fy - fz) + 128];
}

function middle(counts, total) {
  let seen = 0;
  for (let v = 0; v < counts.length; v++) {
    seen += counts[v];
    if (seen * 2 >= total) return v;
  }
  return 0;
}

// rgba: picture pixels, same size as label. found: from carparts.js. tap: 0 to 1.
// names: optional part names from the parts model, one per part number.
// Returns { paint, body, rows }. paint: 255 where paint. body: usual paint color, 0 to 1.
export function paintParts(rgba, found, tap, names) {
  const { label, car, count, width, height } = found;
  const size = width * height;
  const L = new Float32Array(size);
  const A = new Float32Array(size);
  const B = new Float32Array(size);
  for (let i = 0; i < size; i++) {
    const lab = toLab(rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]);
    L[i] = lab[0];
    A[i] = lab[1];
    B[i] = lab[2];
  }
  // How busy each pixel is: strength of the brightness edges around it.
  const edge = new Float32Array(size);
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      const gx = L[i - width + 1] + 2 * L[i + 1] + L[i + width + 1] - L[i - width - 1] - 2 * L[i - 1] - L[i + width - 1];
      const gy = L[i + width - 1] + 2 * L[i + width] + L[i + width + 1] - L[i - width - 1] - 2 * L[i - width] - L[i - width + 1];
      edge[i] = Math.hypot(gx, gy);
    }
  }

  // Body color: the middle color of the part under the tap, or of the whole car.
  const tapped = label[Math.floor(tap.y * height) * width + Math.floor(tap.x * width)];
  const hist = [new Uint32Array(256), new Uint32Array(256), new Uint32Array(256)];
  let total = 0;
  for (let i = 0; i < size; i++) {
    if (tapped ? label[i] !== tapped : !car[i]) continue;
    hist[0][Math.min(255, Math.round(L[i]))]++;
    hist[1][Math.min(255, Math.round(A[i]))]++;
    hist[2][Math.min(255, Math.round(B[i]))]++;
    total++;
  }
  const body = hist.map((h) => middle(h, total));
  const neutral = Math.hypot(body[1] - 128, body[2] - 128) < 24;

  const stats = Array.from({ length: count + 1 }, () => ({ n: 0, inner: 0, like: 0, loose: 0, dark: 0, busy: new Uint32Array(256), edge: 0, edgePaint: 0, edgeOut: 0, x: 0, y: 0 }));
  let carSize = 0;
  for (let i = 0; i < size; i++) {
    if (car[i]) carSize++;
    const s = stats[label[i]];
    if (!label[i]) continue;
    s.n++;
    s.x += i % width;
    s.y += Math.floor(i / width);
    const near = Math.hypot(A[i] - body[1], B[i] - body[2]);
    // White, gray, silver cars: sky and shade tint the paint, so any pale color counts.
    const ok = neutral ? near < 14 || Math.hypot(A[i] - 128, B[i] - 128) < 26 : near < 18;
    if (ok && L[i] > body[0] * 0.5) s.like++;
    // A looser check for parts the model named as panels: shade and ground color are allowed.
    const pale = neutral ? Math.hypot(A[i] - 128, B[i] - 128) < 40 : near < 30;
    if (pale && L[i] > body[0] * 0.35) s.loose++;
    if (L[i] < body[0] * 0.4) s.dark++;
    // Busy is read away from the rim of the part, where the rim itself is the edge.
    const x = i % width;
    const inner =
      x >= 3 && x < width - 3 && label[i - 3] === label[i] && label[i + 3] === label[i] &&
      label[i - 3 * width] === label[i] && label[i + 3 * width] === label[i];
    if (inner) {
      s.busy[Math.min(255, Math.round(edge[i]))]++;
      s.inner++;
    }
  }

  const isPaint = new Uint8Array(count + 1);
  const rows = [];
  for (let n = 1; n <= count; n++) {
    const s = stats[n];
    if (s.n < 20) continue;
    const like = s.like / s.n;
    // A part too thin to have an inside counts as smooth: its color decides.
    const busy = s.inner > 12 ? middle(s.busy, s.inner) : 0;
    // Small parts are mostly edge, so a very close color match is enough for them.
    let paint = like > 0.75 && (busy < 30 || (like > 0.9 && s.n < 0.015 * carSize));
    // The model has no name for fenders, roofs and pillars. A mirror cap is judged like them.
    const name = names && names[n] !== 'mirror' ? names[n] : null;
    const dark = s.dark / s.n;
    const panel = name === 'hood' || name === 'door' || name === 'bumper' || name === 'trunk';
    // Tree shadows make a panel busy, but leave almost no dark spots. Glass has dark spots.
    if (panel && s.loose / s.n > 0.7 && (busy <= 50 || dark < 0.08)) paint = true;
    // A pale part with no name: a fender, roof or pillar. (Side glass sits inside what the model calls a door.)
    if (!name && like > 0.7 && busy < 90) paint = true;
    if (name === 'glass' || name === 'light' || name === 'wheel') paint = false;
    isPaint[n] = paint ? 1 : 0;
    rows.push({ part: n, pctOfCar: +((100 * s.n) / carSize).toFixed(1), like: +like.toFixed(2), loose: +(s.loose / s.n).toFixed(2), dark: +dark.toFixed(2), busy, name, paint, x: +(s.x / s.n / width).toFixed(2), y: +(s.y / s.n / height).toFixed(2) });
  }

  // A small part takes the answer of the parts around it: a handle on a door is paint,
  // a bright spot inside a window is not.
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      const n = label[i];
      if (!n) continue;
      for (const j of [i - 1, i + 1, i - width, i + width]) {
        const m = label[j];
        // A part on the rim of the car (a mirror cap) is not "inside" anything.
        if (!car[j]) stats[n].edgeOut++;
        if (!m || m === n) continue;
        stats[n].edge++;
        if (isPaint[m]) stats[n].edgePaint++;
      }
    }
  }
  const before = isPaint.slice();
  for (const row of rows) {
    const s = stats[row.part];
    if (s.n > 0.02 * carSize || s.edge < 8) continue;
    const share = s.edgePaint / s.edge;
    if (before[row.part] && share < 0.1 && s.edgeOut < 0.1 * s.edge) isPaint[row.part] = 0;
    if (!before[row.part] && share > 0.85 && row.loose > 0.7) isPaint[row.part] = 1;
    row.paint = Boolean(isPaint[row.part]);
  }

  const paint = new Uint8Array(size);
  let paintSize = 0;
  const lumas = new Uint32Array(256);
  for (let i = 0; i < size; i++) {
    // Thin bits no part covers (roof line, sill): judged pixel by pixel.
    if (!label[i] && car[i]) {
      const near = Math.hypot(A[i] - body[1], B[i] - body[2]);
      const ok = neutral ? near < 14 || Math.hypot(A[i] - 128, B[i] - 128) < 26 : near < 18;
      if (!(ok && L[i] > body[0] * 0.6 && edge[i] < 40)) continue;
    } else if (!isPaint[label[i]]) {
      // A mirror is a painted cap on a black foot: only its body-colored pixels are paint.
      if (!names || names[label[i]] !== 'mirror') continue;
      const near = Math.hypot(A[i] - body[1], B[i] - body[2]);
      const ok = neutral ? near < 14 || Math.hypot(A[i] - 128, B[i] - 128) < 20 : near < 18;
      if (!(ok && L[i] > body[0] * 0.7)) continue;
    }
    paint[i] = 255;
    paintSize++;
    lumas[Math.min(255, Math.round(L[i]))]++;
  }
  // Paint spreads from the panels onto body-colored pixels that touch them: pillars, sills, panel rims.
  // It may not enter big glass or door-window parts, lights or wheels.
  const open = new Uint8Array(count + 1);
  open[0] = 1;
  for (let n = 1; n <= count; n++) {
    const name = names ? names[n] : null;
    const small = stats[n].n < 0.015 * carSize;
    open[n] = name === 'light' || name === 'wheel' ? 0 : small || !name || name === 'mirror' ? 1 : 0;
  }
  const bodyLike = (i) => {
    if (!car[i] || !open[label[i]] || L[i] < body[0] * 0.7) return false;
    const near = Math.hypot(A[i] - body[1], B[i] - body[2]);
    return neutral ? near < 14 || Math.hypot(A[i] - 128, B[i] - 128) < 20 : near < 18;
  };
  const queue = [];
  for (let i = 0; i < size; i++) if (paint[i]) queue.push(i);
  while (queue.length) {
    const i = queue.pop();
    const x = i % width;
    for (const j of [x > 0 ? i - 1 : -1, x < width - 1 ? i + 1 : -1, i - width, i + width]) {
      if (j < 0 || j >= size || paint[j] || !bodyLike(j)) continue;
      paint[j] = 255;
      paintSize++;
      lumas[Math.min(255, Math.round(L[j]))]++;
      queue.push(j);
    }
  }

  // Pin holes: a pixel no part covers, with paint on all sides, is paint too.
  for (let y = 2; y < height - 2; y++) {
    for (let x = 2; x < width - 2; x++) {
      const i = y * width + x;
      if (paint[i] || label[i] || !car[i]) continue;
      const around = (paint[i - 2] ? 1 : 0) + (paint[i + 2] ? 1 : 0) + (paint[i - 2 * width] ? 1 : 0) + (paint[i + 2 * width] ? 1 : 0);
      if (around >= 3) paint[i] = 254;
    }
  }

  // The usual paint color: pixels near the 70% brightness of the paint.
  let seen = 0;
  let target = 0;
  for (let v = 0; v < 256 && seen < paintSize * 0.7; v++) {
    seen += lumas[v];
    target = v;
  }
  const sum = [0, 0, 0];
  let near = 0;
  for (let i = 0; i < size; i++) {
    if (!paint[i] || Math.abs(L[i] - target) > 12) continue;
    for (let c = 0; c < 3; c++) sum[c] += rgba[i * 4 + c];
    near++;
  }
  return {
    paint,
    body: near ? sum.map((v) => v / near / 255) : null,
    isPaint,
    carSize,
    rows,
    pctPaint: carSize ? +((100 * paintSize) / carSize).toFixed(1) : 0,
  };
}
