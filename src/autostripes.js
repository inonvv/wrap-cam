// Stripes the app lays on the car by itself, from the studied photo.
// Draws them into the livery layer. The shader then paints them on.

const DARK = '#141414';
const LIGHT = '#f5f5f5';

function clipCanvas(layout, width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const image = new ImageData(width, height);
  for (let i = 0; i < layout.clip.length; i++) image.data[i * 4 + 3] = layout.clip[i];
  canvas.getContext('2d').putImageData(image, 0, 0);
  return canvas;
}

export function createAutoStripes() {
  let layouts = {}; // id ("top", "side") to { quads, clip canvas }
  const on = new Set();
  const scratch = document.createElement('canvas');

  return {
    // stripes: from the study result. width, height: size of its masks.
    setStudy(stripes, width, height) {
      layouts = {};
      for (const id of ['top', 'side']) {
        if (stripes && stripes[id]) layouts[id] = { quads: stripes[id].quads, clip: clipCanvas(stripes[id], width, height) };
      }
    },
    clear() {
      on.clear();
    },
    can(id) {
      return Boolean(layouts[id]);
    },
    add(id) {
      on.add(id);
    },
    remove(id) {
      on.delete(id);
    },
    get ids() {
      return [...on];
    },
    get count() {
      return on.size;
    },
    // lightCar: true when the car paint is light, so the stripes must be dark.
    draw(ctx, width, height, lightCar) {
      for (const id of on) {
        const layout = layouts[id];
        if (!layout) continue;
        scratch.width = width;
        scratch.height = height;
        const s = scratch.getContext('2d');
        s.fillStyle = lightCar ? DARK : LIGHT;
        for (const quad of layout.quads) {
          s.beginPath();
          quad.forEach(([x, y], i) => (i ? s.lineTo(x * width, y * height) : s.moveTo(x * width, y * height)));
          s.fill();
        }
        // Keep the stripe on its panel.
        s.globalCompositeOperation = 'destination-in';
        s.drawImage(layout.clip, 0, 0, width, height);
        ctx.drawImage(scratch, 0, 0);
      }
    },
  };
}
