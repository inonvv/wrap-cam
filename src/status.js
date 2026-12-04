// The small status line at the top. Says what the app is doing now.

const box = document.getElementById('status');
const label = document.getElementById('status-text');

// state: "busy" (spinner), "idle" (waits for the user), "ok" (green), "bad" (red).
export function setStatus(text, state) {
  if (label.textContent !== text) label.textContent = text;
  if (box.dataset.state !== state) box.dataset.state = state;
}

// Shows a short ring where the user tapped.
export function showRipple(event) {
  const ring = document.createElement('div');
  ring.className = 'ripple';
  ring.style.left = event.clientX + 'px';
  ring.style.top = event.clientY + 'px';
  document.getElementById('app').appendChild(ring);
  ring.addEventListener('animationend', () => ring.remove());
}
