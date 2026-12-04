// Lays stripes on the car by itself: two on the hood, or one along the side.
// Works from the named parts of the studied photo. Lives in the study worker.

// Value below which a share of the sorted numbers fall.
function cutAt(values, share) {
  const sorted = Float32Array.from(values).sort();
  return sorted[Math.min(sorted.length - 1, Math.floor(share * sorted.length))];
}

// Pixels of a region as [x, y] pairs, and its middle.
function pixelsOf(region, width) {
  const points = [];
  let sx = 0;
  let sy = 0;
  for (let i = 0; i < region.length; i++) {
    if (!region[i]) continue;
    const x = i % width;
    const y = (i - x) / width;
    points.push(x, y);
    sx += x;
    sy += y;
  }
  const n = points.length / 2;
  return { points, n, cx: sx / n, cy: sy / n };
}

// Closes small holes in a region: grow it by a few pixels, then shrink it back.
function fillHoles(region, width, height) {
  const R = 4;
  const pass = (src, grow) => {
    // One pass along x, one along y: a square of side 2R + 1.
    let from = src;
    for (const step of [1, width]) {
      const to = new Uint8Array(src.length);
      for (let i = 0; i < src.length; i++) {
        const pos = step === 1 ? i % width : Math.floor(i / width);
        const limit = step === 1 ? width : height;
        let hit = !grow;
        for (let k = -R; k <= R; k++) {
          if (pos + k < 0 || pos + k >= limit) continue;
          const on = from[i + k * step] > 0;
          if (grow ? on : !on) {
            hit = grow;
            break;
          }
        }
        to[i] = hit ? 255 : 0;
      }
      from = to;
    }
    return from;
  };
  const closed = pass(pass(region, true), false);
  return closed;
}

function mean(points, offset) {
  let sum = 0;
  for (let i = offset; i < points.length; i += 2) sum += points[i];
  return sum / (points.length / 2);
}

// The direction a set of pixels is longest in, as a unit vector.
function mainDirection(px) {
  let xx = 0, xy = 0, yy = 0;
  for (let i = 0; i < px.n; i++) {
    const dx = px.points[i * 2] - px.cx;
    const dy = px.points[i * 2 + 1] - px.cy;
    xx += dx * dx;
    xy += dx * dy;
    yy += dy * dy;
  }
  const angle = 0.5 * Math.atan2(2 * xy, xx - yy);
  return [Math.cos(angle), Math.sin(angle)];
}

// The region seen along a direction: where it starts and ends, and how wide it is at both ends.
// along: unit vector the stripes run in. across: unit vector of the width (the two need not be square,
// a panel seen from a corner is a slanted box). Returns null for a region too thin to measure.
function measure(px, along, across, lowShare, highShare) {
  const t = new Float32Array(px.n);
  const s = new Float32Array(px.n);
  const det = along[0] * across[1] - along[1] * across[0];
  if (Math.abs(det) < 0.3) return null;
  for (let i = 0; i < px.n; i++) {
    const dx = px.points[i * 2] - px.cx;
    const dy = px.points[i * 2 + 1] - px.cy;
    t[i] = (dx * across[1] - dy * across[0]) / det;
    s[i] = (dy * along[0] - dx * along[1]) / det;
  }
  const t0 = cutAt(t, 0.02);
  const t1 = cutAt(t, 0.98);
  const span = t1 - t0;
  const ends = [lowShare, highShare].map(([from, to]) => {
    const inSlice = [];
    let sum = 0;
    for (let i = 0; i < px.n; i++) {
      if (t[i] >= t0 + from * span && t[i] <= t0 + to * span) {
        inSlice.push(s[i]);
        sum += t[i];
      }
    }
    if (inSlice.length < 12) return null;
    return { t: sum / inSlice.length, low: cutAt(inSlice, 0.03), high: cutAt(inSlice, 0.97) };
  });
  if (!ends[0] || !ends[1] || ends[1].t - ends[0].t < 2) return null;
  return { across, t0, t1, span, ends };
}

// A band between two shares of the width, from tFrom to tTo. Returns 4 corners in picture units (0 to 1).
function band(px, along, m, fromShare, toShare, tFrom, tTo, width, height) {
  const [a, b] = m.ends;
  const at = (t, share) => {
    const k = (t - a.t) / (b.t - a.t);
    const low = a.low + (b.low - a.low) * k;
    const high = a.high + (b.high - a.high) * k;
    const s = low + (high - low) * share;
    return [(px.cx + along[0] * t + m.across[0] * s) / width, (px.cy + along[1] * t + m.across[1] * s) / height];
  };
  return [at(tFrom, fromShare), at(tTo, fromShare), at(tTo, toShare), at(tFrom, toShare)];
}

// label: part number per pixel. names: name per part. isPaint: 1 for paint parts.
// paint: the final paint map, 255 where paint. kind: model name number per pixel (5 is glass). carSize: pixels of the car.
// Returns { top, side }. Each is null or { quads, clip }. clip: 255 where the stripes may show.
export function layoutStripes({ label, names, isPaint, paint, kind, width, height, carSize }) {
  const size = width * height;
  const regionOf = (wanted) => {
    const region = new Uint8Array(size);
    for (let i = 0; i < size; i++) if (isPaint[label[i]] && names[label[i]] === wanted) region[i] = 255;
    return region;
  };
  const out = { top: null, side: null };

  // Top: two stripes on the hood, running from the nose to the windshield.
  // Tiny paint bits inside the hood (drops, glints) have no sure name. Fill those holes.
  const hood = fillHoles(regionOf('hood'), width, height);
  const hoodPx = pixelsOf(hood, width);
  let gx = 0, gy = 0, gn = 0;
  for (let i = 0; i < size; i++) {
    if (kind[i] !== 5) continue;
    gx += i % width;
    gy += Math.floor(i / width);
    gn++;
  }
  if (hoodPx.n > 0.04 * carSize && gn > 0.01 * carSize) {
    const dx = gx / gn - hoodPx.cx;
    const dy = gy / gn - hoodPx.cy;
    const along = [dx / Math.hypot(dx, dy), dy / Math.hypot(dx, dy)];
    // The width runs along the line where the hood meets the windshield.
    const rim = [];
    for (let i = 0; i < hoodPx.n; i++) {
      const x = hoodPx.points[i * 2];
      const y = hoodPx.points[i * 2 + 1];
      for (let k = 3; k <= 9; k += 3) {
        const ax = Math.round(x + along[0] * k);
        const ay = Math.round(y + along[1] * k);
        if (ax >= 0 && ax < width && ay >= 0 && ay < height && kind[ay * width + ax] === 5 && !hood[ay * width + ax]) {
          rim.push(x, y);
          break;
        }
      }
    }
    let across = [-along[1], along[0]];
    if (rim.length > 60) {
      const dir = mainDirection({ points: rim, n: rim.length / 2, cx: mean(rim, 0), cy: mean(rim, 1) });
      // Keep it only when it is a real cross line, not almost along the stripes.
      if (Math.abs(dir[0] * along[0] + dir[1] * along[1]) < 0.8) across = dir;
    }
    const m = measure(hoodPx, along, across, [0.1, 0.28], [0.72, 0.9]);
    if (m) {
      const from = m.t0 - 0.02 * m.span;
      const to = m.t1 + 0.05 * m.span;
      out.top = {
        quads: [band(hoodPx, along, m, 0.31, 0.44, from, to, width, height), band(hoodPx, along, m, 0.56, 0.69, from, to, width, height)],
        clip: hood,
      };
    }
  }

  // Side: one stripe along the doors, on to the fender and the back.
  const door = regionOf('door');
  const doorPx = pixelsOf(door, width);
  if (doorPx.n > 0.05 * carSize) {
    const along = mainDirection(doorPx);
    const m = measure(doorPx, along, [-along[1], along[0]], [0.04, 0.2], [0.8, 0.96]);
    if (m) {
      const clip = new Uint8Array(size);
      for (let i = 0; i < size; i++) {
        const name = names[label[i]];
        if (paint[i] && name !== 'hood' && name !== 'bumper' && name !== 'trunk') clip[i] = 255;
      }
      out.side = { quads: [band(doorPx, along, m, 0.56, 0.68, m.t0 - 0.6 * m.span, m.t1 + 0.6 * m.span, width, height)], clip };
    }
  }
  return out;
}
