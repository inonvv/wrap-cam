// Follows the tapped car from frame to frame and smooths its mask.

const MIN_AREA = 0.003; // smaller than this: not a car
const MAX_AREA = 0.9; // bigger than this: the model took the whole picture
const BLEND = 0.45; // new frame weight. About 4 frames of smoothing.
const MAX_MISSES = 8; // bad frames in a row before we give up

export function createTracker() {
  let point = null; // where the model looks next, 0 to 1
  let anchor = null; // tap position inside the car box, 0 to 1
  let smooth = null; // smoothed mask, 0 to 1
  let out = null; // smoothed mask, 0 to 255
  let lastArea = 0;
  let misses = 0;
  let box = null; // where the car is in the picture, 0 to 1

  function reset() {
    anchor = null;
    box = null;
    smooth = null;
    out = null;
    lastArea = 0;
    misses = 0;
  }

  return {
    get point() {
      return point;
    },
    get area() {
      return lastArea;
    },
    get box() {
      return box;
    },
    // The smoothed mask, 0 to 255, or null.
    get mask() {
      return out;
    },
    tap(x, y) {
      point = { x, y };
      reset();
    },
    clear() {
      point = null;
      reset();
    },
    // Photo mode: the picture changed, so do not blend with old frames.
    restart() {
      smooth = null;
    },

    // mask: Float32Array of 0 to 1. still: true for a photo.
    // Returns { mask, lost }. mask is a Uint8Array or null.
    update(mask, width, height, still) {
      const total = width * height;
      let count = 0;
      let minX = width;
      let minY = height;
      let maxX = 0;
      let maxY = 0;
      for (let i = 0; i < total; i++) {
        if (mask[i] > 0.5) {
          count++;
          const x = i % width;
          const y = (i - x) / width;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
      const area = count / total;
      const jumped = lastArea > 0 && (area > lastArea * 2.5 || area < lastArea * 0.4);

      if (area < MIN_AREA || area > MAX_AREA || jumped) {
        misses++;
        return { mask: out, lost: still || misses >= MAX_MISSES };
      }
      misses = 0;
      lastArea = area;

      // Smooth over a few frames to stop flicker.
      if (!smooth || smooth.length !== total || still) {
        smooth = Float32Array.from(mask);
        out = new Uint8Array(total);
      } else {
        for (let i = 0; i < total; i++) smooth[i] += (mask[i] - smooth[i]) * BLEND;
      }
      for (let i = 0; i < total; i++) out[i] = smooth[i] * 255;

      // Move the point with the car: keep its place inside the car box.
      const boxX = minX / width;
      const boxY = minY / height;
      const boxW = Math.max(1, maxX - minX) / width;
      const boxH = Math.max(1, maxY - minY) / height;
      box = { x: boxX, y: boxY, w: boxW, h: boxH };
      if (!anchor) {
        anchor = {
          u: Math.min(0.9, Math.max(0.1, (point.x - boxX) / boxW)),
          v: Math.min(0.9, Math.max(0.1, (point.y - boxY) / boxH)),
        };
      } else if (!still) {
        point = { x: boxX + anchor.u * boxW, y: boxY + anchor.v * boxH };
      }
      return { mask: out, lost: false };
    },
  };
}
