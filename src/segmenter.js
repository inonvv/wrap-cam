// Finds the object under a tap point. Uses MediaPipe Interactive Segmenter.

import { InteractiveSegmenterLegacy } from '@mediapipe/tasks-vision';
import wasmLoaderPath from '@mediapipe/tasks-vision/vision_wasm_internal.js?url';
import wasmBinaryPath from '@mediapipe/tasks-vision/vision_wasm_internal.wasm?url';

const MODEL = '/models/magic_touch.tflite';

let segmenter = null;

function create(delegate) {
  return InteractiveSegmenterLegacy.createFromOptions(
    { wasmLoaderPath, wasmBinaryPath },
    {
      baseOptions: { modelAssetPath: MODEL, delegate },
      outputConfidenceMasks: true,
      outputCategoryMask: false,
    },
  );
}

// Loads the model. Tries the fast path first, then the slow safe path.
export async function loadSegmenter() {
  try {
    segmenter = await create('GPU');
  } catch (err) {
    console.warn('fast model path failed, using slow path', err);
    segmenter = await create('CPU');
  }
}

export function segmenterReady() {
  return segmenter !== null;
}

// image: a small canvas. point: { x, y } from 0 to 1.
// Returns { data, width, height } with values 0 to 1, or null.
export function segment(image, point) {
  let out = null;
  segmenter.segment(image, { keypoint: { x: point.x, y: point.y } }, (result) => {
    const masks = result.confidenceMasks || [];
    let best = -1;
    for (const mask of masks) {
      const data = mask.getAsFloat32Array();
      const px = Math.min(mask.width - 1, Math.floor(point.x * mask.width));
      const py = Math.min(mask.height - 1, Math.floor(point.y * mask.height));
      const atPoint = data[py * mask.width + px];
      // Keep the mask that covers the tap point.
      if (atPoint > best) {
        best = atPoint;
        // Copy: the model frees its data after this callback.
        out = { data: data.slice(), width: mask.width, height: mask.height };
      }
    }
  });
  return out;
}
