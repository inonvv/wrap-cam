// Runs the part-finding model (SlimSAM). Lives in the study worker.
// encode() reads the picture one time. masksAt() then answers taps fast.

import * as ort from 'onnxruntime-web/wasm';
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import mjsUrl from 'onnxruntime-web/ort-wasm-simd-threaded.mjs?url';


ort.env.wasm.wasmPaths = { wasm: wasmUrl, mjs: mjsUrl };
// More threads only work when the page is isolated (see the headers in vite.config.js).
ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;

import { SIDE } from './samsize.js';
const LOW = 256; // and answers with masks this big
const MEAN = [123.675, 116.28, 103.53];
const STD = [58.395, 57.12, 57.375];

let encoder = null;
let decoder = null;
let seen = null; // what the model remembers about the picture

export function makeSession(url) {
  return ort.InferenceSession.create(url, { executionProviders: ['wasm'] });
}

export function tensor(type, data, dims) {
  return new ort.Tensor(type, data, dims);
}

export async function loadSam() {
  if (!encoder) encoder = await makeSession('/models/sam_encoder.onnx');
  if (!decoder) decoder = await makeSession('/models/sam_decoder.onnx');
}

// image: ImageData, longest side SIDE or less.
export async function encode(image) {
  const { width, height, data } = image;
  const input = new Float32Array(3 * SIDE * SIDE);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const from = (y * width + x) * 4;
      const to = y * SIDE + x;
      for (let c = 0; c < 3; c++) input[c * SIDE * SIDE + to] = (data[from + c] - MEAN[c]) / STD[c];
    }
  }
  const out = await encoder.run({ pixel_values: tensor('float32', input, [1, 3, SIDE, SIDE]) });
  seen = { emb: out.image_embeddings, pos: out.image_positional_embeddings, width, height };
}

// points: [{ x, y }] from 0 to 1. Each point gets 3 masks: small, middle, big.
// Returns { scores, masks, width, height }. Mask k of point i starts at (i * 3 + k) * width * height.
// Mask values above 0 are inside.
export async function masksAt(points) {
  const n = points.length;
  const at = new Float32Array(n * 2);
  points.forEach((p, i) => {
    at[i * 2] = p.x * seen.width;
    at[i * 2 + 1] = p.y * seen.height;
  });
  const out = await decoder.run({
    input_points: tensor('float32', at, [1, n, 1, 2]),
    input_labels: tensor('int64', new BigInt64Array(n).fill(1n), [1, n, 1]),
    image_embeddings: seen.emb,
    image_positional_embeddings: seen.pos,
  });
  // Keep only the part of each mask that covers the picture, not the padding.
  const width = Math.round(seen.width / 4);
  const height = Math.round(seen.height / 4);
  const all = out.pred_masks.data;
  const masks = new Float32Array(n * 3 * width * height);
  for (let m = 0; m < n * 3; m++) {
    for (let y = 0; y < height; y++) {
      const row = all.subarray(m * LOW * LOW + y * LOW, m * LOW * LOW + y * LOW + width);
      masks.set(row, (m * height + y) * width);
    }
  }
  return { scores: out.iou_scores.data, masks, width, height };
}
