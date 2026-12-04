// The tool panel: one row of choices that scrolls sideways.

import { OPTIONS } from './options.js';
import { stickerUrl } from './stickers.js';

const panel = document.getElementById('panel');

// Remembers the pick for each tool. Example: { color: 'red' }.
const picked = {};

function makeOption(tool, option) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'option';
  button.dataset.id = option.id;
  button.setAttribute('aria-pressed', String(picked[tool] === option.id));

  const icon = document.createElement('span');
  icon.className = 'option-icon';
  if (option.color) {
    icon.style.background = option.color;
  } else if (option.svg) {
    const img = document.createElement('img');
    img.src = stickerUrl(option);
    img.alt = '';
    icon.append(img);
  } else {
    icon.textContent = option.icon;
  }

  const name = document.createElement('span');
  name.className = 'option-name';
  name.textContent = option.name;

  button.append(icon, name);
  return button;
}

export function openPanel(tool) {
  panel.dataset.tool = tool;
  panel.replaceChildren(...OPTIONS[tool].map((option) => makeOption(tool, option)));
  panel.hidden = false;
  panel.scrollLeft = 0;
}

export function closePanel() {
  panel.hidden = true;
  delete panel.dataset.tool;
}

export function getPicked(tool) {
  return OPTIONS[tool].find((option) => option.id === picked[tool]) || null;
}

// Picks a choice from code. Example: the first color after a tap.
export function setPicked(tool, id) {
  picked[tool] = id;
}

// fn(tool, option) runs when the user picks a choice.
let onPick = () => {};
export function setOnPick(fn) {
  onPick = fn;
}

panel.addEventListener('click', (event) => {
  const button = event.target.closest('.option');
  if (!button) return;
  const tool = panel.dataset.tool;
  picked[tool] = button.dataset.id;
  for (const other of panel.querySelectorAll('.option')) {
    other.setAttribute('aria-pressed', String(other === button));
  }
  onPick(tool, getPicked(tool));
});
