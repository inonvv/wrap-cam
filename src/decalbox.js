// The frame around the chosen sticker. Fingers move, turn and size it.
// One finger on the frame: move. Corner dot: turn and size. Two fingers: turn and size.

import { pictureRect } from './fit.js';

export function createDecalBox(view, decals) {
  const box = document.getElementById('decal-box');
  const handle = document.getElementById('decal-handle');
  const remove = document.getElementById('decal-delete');

  const fingers = new Map(); // pointer id to { x, y }
  let visible = false;
  let move = null; // what the fingers are doing now
  let lastPinch = 0;

  function middle(decal) {
    const shown = pictureRect(view, false);
    return { x: shown.left + decal.x * shown.width, y: shown.top + decal.y * shown.height, shown };
  }

  // Puts the frame over the chosen sticker.
  function sync() {
    const decal = decals.selected;
    const shown = visible && decal ? pictureRect(view, false) : null;
    if (!shown) {
      box.hidden = true;
      return;
    }
    const width = decal.size * shown.width;
    box.style.width = width + 'px';
    box.style.height = width / decal.aspect + 'px';
    box.style.left = shown.left + decal.x * shown.width + 'px';
    box.style.top = shown.top + decal.y * shown.height + 'px';
    box.style.transform = `translate(-50%, -50%) rotate(${decal.angle}rad)`;
    box.hidden = false;
  }

  // Starts a move from the fingers that are down now.
  function begin(kind) {
    const decal = decals.selected;
    const points = [...fingers.values()];
    const start = { x: decal.x, y: decal.y, size: decal.size, angle: decal.angle };
    if (kind === 'drag') {
      move = { kind, start, from: { ...points[0] } };
    } else {
      // Turn and size: measured from an anchor. Corner: the sticker middle. Pinch: the other finger.
      const anchor = kind === 'corner' ? middle(decal) : points[1];
      const dx = points[0].x - anchor.x;
      const dy = points[0].y - anchor.y;
      move = { kind, start, length: Math.hypot(dx, dy) || 1, turn: Math.atan2(dy, dx) };
    }
  }

  function onMove(event) {
    if (!fingers.has(event.pointerId) || !move) return;
    fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const decal = decals.selected;
    if (!decal) return;
    const points = [...fingers.values()];

    if (move.kind === 'drag') {
      const { shown } = middle(decal);
      decal.x = move.start.x + (points[0].x - move.from.x) / shown.width;
      decal.y = move.start.y + (points[0].y - move.from.y) / shown.height;
    } else {
      const anchor = move.kind === 'corner' ? middle(decal) : points[1];
      if (!anchor) return;
      const dx = points[0].x - anchor.x;
      const dy = points[0].y - anchor.y;
      decal.size = (move.start.size * Math.hypot(dx, dy)) / move.length;
      decal.angle = move.start.angle + Math.atan2(dy, dx) - move.turn;
    }
    decals.changed(decal);
  }

  function onUp(event) {
    if (!fingers.delete(event.pointerId)) return;
    if (move && move.kind === 'pinch') lastPinch = Date.now();
    // One finger left after a pinch: keep moving with it.
    if (fingers.size === 1 && decals.selected) begin('drag');
    else move = null;
  }

  function down(event, kind) {
    if (!decals.selected) return;
    event.preventDefault();
    event.stopPropagation();
    fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (fingers.size === 2) begin('pinch');
    else if (fingers.size === 1) begin(kind);
  }

  box.addEventListener('pointerdown', (event) => down(event, 'drag'));
  handle.addEventListener('pointerdown', (event) => down(event, 'corner'));
  // A second finger next to the sticker also counts.
  view.addEventListener('pointerdown', (event) => {
    if (fingers.size === 1) down(event, 'pinch');
  });
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);

  remove.addEventListener('pointerdown', (event) => event.stopPropagation());
  remove.addEventListener('click', () => {
    if (decals.selected) decals.remove(decals.selected);
  });

  return {
    sync,
    // show: false hides the frame (Live mode).
    setVisible(show) {
      visible = show;
      sync();
    },
    // True right after a two finger move, so the lift is not read as a tap.
    justPinched() {
      return Date.now() - lastPinch < 400;
    },
  };
}
