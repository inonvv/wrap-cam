// Where the picture is on the screen, and where a tap is in the picture.

// canvas: the picture on screen. cover: true when the picture fills and crops.
// Returns the shown picture in screen units: { left, top, width, height }, or null.
export function pictureRect(canvas, cover) {
  const rect = canvas.getBoundingClientRect();
  if (!canvas.width || !rect.width) return null;
  const scaleX = rect.width / canvas.width;
  const scaleY = rect.height / canvas.height;
  const scale = cover ? Math.max(scaleX, scaleY) : Math.min(scaleX, scaleY);
  const width = canvas.width * scale;
  const height = canvas.height * scale;
  return {
    left: rect.left + (rect.width - width) / 2,
    top: rect.top + (rect.height - height) / 2,
    width,
    height,
  };
}

// Returns { x, y } from 0 to 1, or null when the tap is outside the picture.
export function tapToPicture(event, canvas, cover) {
  const shown = pictureRect(canvas, cover);
  if (!shown) return null;
  const x = (event.clientX - shown.left) / shown.width;
  const y = (event.clientY - shown.top) / shown.height;
  if (x < 0 || x > 1 || y < 0 || y > 1) return null;
  return { x, y };
}
