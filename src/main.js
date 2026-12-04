// Wires the screen together.

import { startSource } from './camera.js';
import { freezeFrame, loadFile } from './photo.js';
import { getMode, setMode } from './modes.js';
import { showError, showHint, clearMessage } from './message.js';
import { showHelpOnFirstVisit } from './help.js';
import { openPanel, closePanel, getPicked, setPicked, setOnPick } from './panel.js';
import { createEngine } from './engine.js';
import { tapToPicture } from './fit.js';
import { setStatus, showRipple } from './status.js';
import { createDecals } from './decals.js';
import { createDecalBox } from './decalbox.js';
import { saveImage } from './save.js';
import { loadDebugConsole } from './debug.js';

const video = document.getElementById('video');
const view = document.getElementById('view');
const photo = document.getElementById('photo');
const empty = document.getElementById('empty');
const photoActions = document.getElementById('photo-actions');
const fileInput = document.getElementById('file');
const saveBtn = document.getElementById('save-btn');

let liveError = '';
let hasPhoto = false;
let modelReady = false;
let modelFailed = false;

const engine = createEngine(view, () => showHint('Tap the car again'));
// For tests and the debug console.
window.wrapcam = engine;

engine.ready.then(
  () => {
    modelReady = true;
  },
  (err) => {
    console.warn('model failed to load', err);
    modelFailed = true;
  },
);

// Stickers. They live on the photo only.
const decals = createDecals(showDecals);
const decalBox = createDecalBox(view, decals);
// For tests and the debug console.
window.wrapdecals = decals;

// Redraws the stickers and their frame.
function showDecals() {
  const inPhoto = getMode() === 'photo' && hasPhoto;
  engine.setDecals(inPhoto ? decals.draw : null);
  decalBox.setVisible(inPhoto);
}

function showLive() {
  setMode('live');
  syncPanel();
  video.hidden = false;
  view.hidden = false;
  empty.hidden = true;
  photoActions.hidden = true;
  engine.setSource(video, false);
  showDecals();
  if (liveError) showError(liveError);
  else clearMessage();
  video.play().catch(() => {});
}

function showPhoto() {
  // Freeze the live picture. Keep the old photo if there is no new frame.
  if (getMode() === 'live' && freezeFrame(video, photo)) {
    hasPhoto = true;
    // New picture: the old stickers do not fit it.
    decals.clear();
  }
  setMode('photo');
  syncPanel();
  video.pause();
  video.hidden = true;
  view.hidden = !hasPhoto;
  empty.hidden = hasPhoto;
  photoActions.hidden = false;
  saveBtn.hidden = !hasPhoto;
  engine.setSource(hasPhoto ? photo : null, true);
  showDecals();
  clearMessage();
}

// Shows the panel of the active tool, or hides it when no tool is active.
function syncPanel() {
  const active = document.querySelector('.tool.active');
  if (active) openPanel(active.dataset.tool);
  else closePanel();
}

function activateTool(name) {
  for (const tool of document.querySelectorAll('.tool')) {
    tool.classList.toggle('active', tool.dataset.tool === name);
  }
  syncPanel();
}

document.getElementById('tabs').addEventListener('click', (event) => {
  const tab = event.target.closest('.tab');
  if (!tab || tab.dataset.mode === getMode()) return;
  if (tab.dataset.mode === 'live') showLive();
  else showPhoto();
});

document.getElementById('tools').addEventListener('click', (event) => {
  const tool = event.target.closest('.tool');
  if (!tool) return;
  if (tool.classList.contains('locked')) {
    showHint('Take a photo to use this');
    return;
  }
  // Tap a tool to open its panel. Tap it again to close.
  activateTool(tool.classList.contains('active') ? null : tool.dataset.tool);
});

// Tap the car in the picture.
view.addEventListener('click', (event) => {
  const point = tapToPicture(event, view, getMode() === 'live');
  if (!point || decalBox.justPinched()) return;
  // Photo: a tap on a sticker picks it. A tap next to a picked sticker lets it go.
  if (getMode() === 'photo') {
    const hit = decals.hit(point, view.width, view.height);
    if (hit || decals.selected) {
      decals.select(hit);
      return;
    }
  }
  if (modelFailed) {
    showError('Could not load. Check the internet and open again.');
    return;
  }
  showRipple(event);
  engine.tap(point.x, point.y);
  // First tap: start with a color so the user sees the change.
  if (!getPicked('color')) setPicked('color', 'red');
  engine.setColor(getPicked('color').color);
  activateTool('color');
  if (modelReady) clearMessage();
  else showHint('Getting ready...');
});

setOnPick((tool, option) => {
  if (tool === 'decals') {
    if (!hasPhoto) {
      showHint('Pick a photo first');
      return;
    }
    // Put the sticker on the car, or in the middle of the picture.
    const at = engine.carPoint() || { x: 0.5, y: 0.5 };
    decals.add(option.id, at.x, at.y);
    showHint('Drag to move. Use the corner to turn and size.');
    return;
  }
  if (tool !== 'color') {
    showHint('Coming soon');
    return;
  }
  engine.setColor(option.color);
  if (!engine.hasCar()) showHint('Tap the car first');
});

document.getElementById('pick-btn').addEventListener('click', () => fileInput.click());

saveBtn.addEventListener('click', async () => {
  try {
    const result = await saveImage(view);
    if (result === 'saved') showHint('Saved');
  } catch (err) {
    console.warn('save failed', err);
    showError('Could not save the picture');
  }
});

fileInput.addEventListener('change', async () => {
  const file = fileInput.files[0];
  fileInput.value = '';
  if (!file) return;
  try {
    await loadFile(file, photo);
    hasPhoto = true;
    saveBtn.hidden = false;
    view.hidden = false;
    empty.hidden = true;
    // New picture: the old car is gone.
    engine.dropCar();
    engine.setSource(photo, true);
    decals.clear();
    showHint('Tap the car');
  } catch (err) {
    showError(err.message);
  }
});

// Tells the page how tall the buttons are, so the photo can sit above them.
const controls = document.getElementById('controls');
new ResizeObserver(() => {
  document.getElementById('app').style.setProperty('--controls-h', controls.offsetHeight + 'px');
}).observe(controls);
// The photo space changes with the buttons. Keep the sticker frame in place.
new ResizeObserver(() => decalBox.sync()).observe(document.getElementById('stage'));

// Keeps the status line at the top true.
function updateStatus() {
  if (modelFailed) setStatus('Could not load', 'bad');
  else if (getMode() === 'live' && liveError) setStatus('No camera', 'bad');
  else if (getMode() === 'photo' && !hasPhoto) setStatus('Pick a photo', 'idle');
  else if (!modelReady) setStatus('Loading...', 'busy');
  else if (!engine.hasCar()) setStatus('Tap the car', 'idle');
  else if (engine.stats.maskArea === 0) setStatus('Finding the car...', 'busy');
  else setStatus('Car found', 'ok');
}
setInterval(updateStatus, 150);

loadDebugConsole();
showLive();
showHelpOnFirstVisit();

startSource(video).catch((err) => {
  liveError = err.message;
  if (getMode() === 'live') showError(liveError);
});
