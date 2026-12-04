// Starts a study of the car in a photo and gives back the paint map.

import { SIDE } from './samsize.js';

let worker = null;
let lastId = 0;
const waiting = new Map(); // id to { resolve, reject, onProgress }

function getWorker() {
  if (!worker) {
    worker = new Worker(new URL('./studyworker.js', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }) => {
      const job = waiting.get(data.id);
      if (!job) return;
      if (data.type === 'progress') {
        job.onProgress(data.value);
        return;
      }
      waiting.delete(data.id);
      if (data.type === 'error') job.reject(new Error(data.message));
      else job.resolve(data.result);
    };
  }
  return worker;
}

// source: the photo canvas. tap: { x, y } on the car, 0 to 1. onProgress(0 to 1).
// rough: the quick outline of the car from the engine, or null.
// Resolves with the study result, or null when no car was found.
export function studyCar(source, tap, rough, onProgress) {
  // The model reads a picture with sides that divide by 4.
  const scale = SIDE / Math.max(source.width, source.height);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(4, Math.round((source.width * scale) / 4) * 4);
  canvas.height = Math.max(4, Math.round((source.height * scale) / 4) * 4);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);

  const id = ++lastId;
  return new Promise((resolve, reject) => {
    waiting.set(id, { resolve, reject, onProgress });
    getWorker().postMessage({ id, image, tap, rough }, [image.data.buffer]);
  });
}
