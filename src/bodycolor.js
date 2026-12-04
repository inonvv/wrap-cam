// Measures the old paint color of the car, from all of the car, not one spot.

function luma(r, g, b) {
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

// Color without brightness. Same idea as tone() in the shader.
function tone(r, g, b) {
  const y = luma(r, g, b);
  return [(b - y) / (y + 0.1), (r - y) / (y + 0.1)];
}

// Average color of a 5x5 square at the tap. pixels: RGBA bytes.
export function sampleSeed(pixels, width, height, point) {
  const x0 = Math.max(0, Math.min(width - 5, Math.floor(point.x * width) - 2));
  const y0 = Math.max(0, Math.min(height - 5, Math.floor(point.y * height) - 2));
  const sum = [0, 0, 0];
  for (let y = y0; y < y0 + 5; y++) {
    for (let x = x0; x < x0 + 5; x++) {
      const i = (y * width + x) * 4;
      sum[0] += pixels[i];
      sum[1] += pixels[i + 1];
      sum[2] += pixels[i + 2];
    }
  }
  return sum.map((v) => v / (25 * 255));
}

// mask: Float32Array 0 to 1. pixels: RGBA bytes, same size as the mask.
// seed: the color at the tap. Returns [r, g, b] from 0 to 1, or null.
export function measureBody(mask, pixels, seed) {
  const seedTone = tone(seed[0], seed[1], seed[2]);
  const seedY = luma(seed[0], seed[1], seed[2]);
  const BINS = 64;
  const hist = new Uint32Array(BINS);
  const lumas = new Float32Array(mask.length).fill(-1);
  let count = 0;

  // Pass 1: brightness of every car pixel that has the paint tone.
  for (let i = 0; i < mask.length; i++) {
    if (mask[i] < 0.6) continue;
    const r = pixels[i * 4] / 255;
    const g = pixels[i * 4 + 1] / 255;
    const b = pixels[i * 4 + 2] / 255;
    const t = tone(r, g, b);
    if (Math.hypot(t[0] - seedTone[0], t[1] - seedTone[1]) > 0.4) continue;
    const y = luma(r, g, b);
    lumas[i] = y;
    hist[Math.min(BINS - 1, Math.floor(y * BINS))]++;
    count++;
  }
  if (count < 50) return null;

  // The usual paint brightness. Bright cars: look above the dark glass and tires.
  const share = seedY > 0.45 ? 0.75 : seedY > 0.2 ? 0.65 : 0.4;
  const target = count * share;
  let seen = 0;
  let bin = 0;
  while (bin < BINS - 1 && seen + hist[bin] < target) seen += hist[bin++];
  const usual = (bin + 0.5) / BINS;

  // Pass 2: average color of pixels near that brightness.
  const sum = [0, 0, 0];
  let near = 0;
  for (let i = 0; i < mask.length; i++) {
    if (lumas[i] < 0 || Math.abs(lumas[i] - usual) > 0.1) continue;
    sum[0] += pixels[i * 4];
    sum[1] += pixels[i * 4 + 1];
    sum[2] += pixels[i * 4 + 2];
    near++;
  }
  if (near === 0) return null;
  return sum.map((v) => v / (near * 255));
}
