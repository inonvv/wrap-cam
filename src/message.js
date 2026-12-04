// Shows errors and short hints on screen.

const box = document.getElementById('message');
let timer = 0;

// Error: stays until cleared.
export function showError(text) {
  clearTimeout(timer);
  box.textContent = text;
  box.classList.add('error');
  box.hidden = false;
}

// Hint: goes away after a short time.
export function showHint(text) {
  clearTimeout(timer);
  box.textContent = text;
  box.classList.remove('error');
  box.hidden = false;
  timer = setTimeout(clearMessage, 2500);
}

export function clearMessage() {
  clearTimeout(timer);
  box.hidden = true;
  box.textContent = '';
}
