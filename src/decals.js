// The stickers and livery pieces placed on the photo: where they are, and how to draw them.

import { stickerUrl } from './stickers.js';

const MIN_SIZE = 0.04;
const MAX_SIZE = 1.5;

// onChange runs after every change, so the screen can redraw.
export function createDecals(onChange) {
  const list = [];
  const images = new Map();
  let selected = null;

  function imageFor(sticker) {
    if (!images.has(sticker)) {
      const img = new Image();
      img.onload = onChange;
      img.src = stickerUrl(sticker);
      images.set(sticker, img);
    }
    return images.get(sticker);
  }

  // Draws the stickers (paint false) or the livery pieces (paint true).
  function drawSet(ctx, width, height, paint) {
    ctx.clearRect(0, 0, width, height);
    for (const d of list) {
      if (Boolean(d.paint) !== paint) continue;
      const img = imageFor(d.sticker);
      if (!img.complete || !img.naturalWidth) continue;
      const w = d.size * width;
      const h = w / d.aspect;
      ctx.save();
      ctx.translate(d.x * width, d.y * height);
      ctx.rotate(d.angle);
      ctx.drawImage(img, -w / 2, -h / 2, w, h);
      ctx.restore();
    }
  }

  return {
    list,
    get selected() {
      return selected;
    },

    // x, y: the middle of the sticker in the picture, 0 to 1.
    // extra: other starting values. paint: true makes it a livery piece.
    add(sticker, x, y, extra) {
      // size: sticker width as a part of the picture width. angle: radians.
      const decal = { sticker, x, y, size: 0.22, angle: 0, aspect: sticker.width / sticker.height, ...extra };
      list.push(decal);
      selected = decal;
      onChange();
    },

    select(decal) {
      if (selected === decal) return;
      selected = decal;
      onChange();
    },

    remove(decal) {
      list.splice(list.indexOf(decal), 1);
      if (selected === decal) selected = null;
      onChange();
    },

    clear() {
      list.length = 0;
      selected = null;
      onChange();
    },

    // Takes all livery pieces off. Stickers stay.
    clearPaint() {
      for (let i = list.length - 1; i >= 0; i--) if (list[i].paint) list.splice(i, 1);
      if (selected && selected.paint) selected = null;
      onChange();
    },

    // Call after changing x, y, size or angle of a decal.
    changed(decal) {
      decal.x = Math.min(1, Math.max(0, decal.x));
      decal.y = Math.min(1, Math.max(0, decal.y));
      decal.size = Math.min(MAX_SIZE, Math.max(MIN_SIZE, decal.size));
      onChange();
    },

    // The top sticker under a point of the picture, or null.
    hit(point, width, height) {
      for (let i = list.length - 1; i >= 0; i--) {
        const d = list[i];
        const dx = (point.x - d.x) * width;
        const dy = (point.y - d.y) * height;
        const cos = Math.cos(-d.angle);
        const sin = Math.sin(-d.angle);
        const w = d.size * width;
        const h = w / d.aspect;
        if (Math.abs(dx * cos - dy * sin) <= w / 2 && Math.abs(dx * sin + dy * cos) <= h / 2) return d;
      }
      return null;
    },

    // Each draws on a clear canvas the size of the picture.
    draw: (ctx, width, height) => drawSet(ctx, width, height, false),
    drawPaint: (ctx, width, height) => drawSet(ctx, width, height, true),
  };
}
