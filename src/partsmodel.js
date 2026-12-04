// Names the parts of the car (hood, door, glass, ...) with our trained model. Lives in the study worker.

import { makeSession, tensor } from './sam.js';
import { addMirrors } from './carparts.js';

export const NAMES = ['background', 'hood', 'door', 'bumper', 'trunk', 'glass', 'light', 'wheel', 'mirror'];
const SIZE = 384; // the model reads a square this big

let session = null;

export async function loadPartsModel() {
  if (!session) session = await makeSession('/models/car_parts.onnx');
}

// image: ImageData of the picture. found: from carparts.js.
// Returns { kind, names }. kind: a number from NAMES per pixel, same size as found.label.
// names: the name of each found part, or null when the model is not sure.
export async function nameParts(image, found) {
  // A square around the car, a little bigger than it. No squeeze, like the training pictures.
  const side = Math.max(found.box.w * image.width, found.box.h * image.height) * 1.12;
  const left = (found.box.x + found.box.w / 2) * image.width - side / 2;
  const top = (found.box.y + found.box.h / 2) * image.height - side / 2;

  const input = new Float32Array(3 * SIZE * SIZE);
  for (let y = 0; y < SIZE; y++) {
    const sy = Math.round(top + ((y + 0.5) / SIZE) * side);
    if (sy < 0 || sy >= image.height) continue;
    for (let x = 0; x < SIZE; x++) {
      const sx = Math.round(left + ((x + 0.5) / SIZE) * side);
      if (sx < 0 || sx >= image.width) continue;
      const from = (sy * image.width + sx) * 4;
      for (let c = 0; c < 3; c++) input[c * SIZE * SIZE + y * SIZE + x] = image.data[from + c] / 255;
    }
  }
  const out = (await session.run({ image: tensor('float32', input, [1, 3, SIZE, SIZE]) })).parts.data;

  const { width, height, label } = found;
  const kind = new Uint8Array(width * height);
  const scaleX = image.width / width;
  const scaleY = image.height / height;
  for (let y = 0; y < height; y++) {
    const my = Math.floor((((y + 0.5) * scaleY - top) / side) * SIZE);
    if (my < 0 || my >= SIZE) continue;
    for (let x = 0; x < width; x++) {
      const mx = Math.floor((((x + 0.5) * scaleX - left) / side) * SIZE);
      if (mx < 0 || mx >= SIZE) continue;
      let best = 0;
      for (let k = 1; k < NAMES.length; k++) {
        if (out[k * SIZE * SIZE + my * SIZE + mx] > out[best * SIZE * SIZE + my * SIZE + mx]) best = k;
      }
      kind[y * width + x] = best;
    }
  }
  // Mirrors that stick out of the car outline join the car here, now that we know what is a mirror.
  const own = found.count;
  addMirrors(found, kind, NAMES.indexOf('mirror'));
  const votes = Array.from({ length: found.count + 1 }, () => new Uint32Array(NAMES.length));
  for (let i = 0; i < kind.length; i++) votes[label[i]][kind[i]]++;
  const names = votes.map((v) => {
    const total = v.reduce((a, b) => a + b, 0);
    let best = 1;
    for (let k = 2; k < NAMES.length; k++) if (v[k] > v[best]) best = k;
    return total && v[best] > total * 0.5 ? NAMES[best] : null;
  });
  for (let n = own + 1; n <= found.count; n++) names[n] = 'mirror';
  return { kind, names };
}
