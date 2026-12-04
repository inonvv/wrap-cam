// Runs the picture: finds the tapped car on small frames, draws full-size frames.

import { createRenderer } from './renderer.js';
import { createTracker } from './tracker.js';
import { loadSegmenter, segmenterReady, segment } from './segmenter.js';
import { sampleSeed, measureBody } from './bodycolor.js';

const LIVE_SIDE = 320; // the model sees live frames this big
const STILL_SIDE = 512; // and photos this big

function sizeOf(source) {
  return source.videoWidth
    ? { width: source.videoWidth, height: source.videoHeight }
    : { width: source.width, height: source.height };
}

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

// view: the canvas on screen. onLost: called when the car is lost.
export function createEngine(view, onLost) {
  const renderer = createRenderer(view);
  const tracker = createTracker();
  const decalLayer = document.createElement('canvas');
  const small = document.createElement('canvas');
  const smallCtx = small.getContext('2d', { willReadFrequently: true });

  let source = null;
  let still = false;
  let dirty = false; // photo mode: the mask needs one new run
  let color = null;
  let seed = [0.5, 0.5, 0.5]; // color at the tap
  let body = seed; // old paint color
  let needSeed = false;
  const stats = { maskArea: 0 };

  function dropCar() {
    tracker.clear();
    renderer.setMask(null);
    stats.maskArea = 0;
  }

  function findCar() {
    const { width, height } = sizeOf(source);
    if (!width) return;
    // A photo can wait, so it gets a sharper mask than live frames.
    const scale = (still ? STILL_SIDE : LIVE_SIDE) / Math.max(width, height);
    small.width = Math.round(width * scale);
    small.height = Math.round(height * scale);
    smallCtx.drawImage(source, 0, 0, small.width, small.height);
    const pixels = smallCtx.getImageData(0, 0, small.width, small.height).data;
    if (needSeed) {
      seed = sampleSeed(pixels, small.width, small.height, tracker.point);
      body = seed;
      needSeed = false;
    }

    const found = segment(small, tracker.point);
    dirty = false;
    if (!found) return;
    const result = tracker.update(found.data, found.width, found.height, still);
    if (result.lost) {
      dropCar();
      onLost();
      return;
    }
    if (result.mask) renderer.setMask(result.mask, found.width, found.height);
    stats.maskArea = tracker.area;
    stats.maskSize = [found.width, found.height, small.width, small.height];

    // Old paint color, from the whole car. Live: change it slowly, no flicker.
    if (found.width === small.width && found.height === small.height) {
      const measured = measureBody(found.data, pixels, seed);
      if (measured) {
        body = still ? measured : body.map((v, i) => v + (measured[i] - v) * 0.25);
      }
      stats.body = body;
      stats.seed = seed;
    }
  }

  function findLoop() {
    if (source && tracker.point && segmenterReady() && (!still || dirty)) {
      try {
        findCar();
      } catch (err) {
        console.warn('find car failed', err);
        dirty = false;
      }
    }
    setTimeout(findLoop, still ? 100 : 30);
  }

  function drawLoop() {
    if (source) {
      const { width, height } = sizeOf(source);
      if (width) renderer.draw(source, width, height, color, body);
    }
    requestAnimationFrame(drawLoop);
  }

  findLoop();
  drawLoop();

  return {
    stats,
    // Resolves when the model is ready.
    ready: loadSegmenter(),
    // el: video or canvas. isStill: true for a photo.
    setSource(el, isStill) {
      source = el;
      still = isStill;
      dirty = true;
      tracker.restart();
    },
    // x, y: tap position in the picture, 0 to 1.
    tap(x, y) {
      tracker.tap(x, y);
      needSeed = true;
      dirty = true;
    },
    dropCar,
    // Where the car is in the picture, or null.
    carPoint() {
      return tracker.point;
    },
    // draw(ctx, width, height) paints the stickers. null hides them.
    setDecals(draw) {
      if (!draw || !view.width) {
        renderer.setDecals(null);
        return;
      }
      decalLayer.width = view.width;
      decalLayer.height = view.height;
      draw(decalLayer.getContext('2d'), view.width, view.height);
      renderer.setDecals(decalLayer);
    },
    hasCar() {
      return tracker.point !== null;
    },
    // hex: like "#c1121f".
    setColor(hex) {
      color = hexToRgb(hex);
    },
  };
}
