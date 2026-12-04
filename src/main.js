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
import { studyCar } from './study.js';
import { createAutoStripes } from './autostripes.js';
import { showLayers } from './layers.js';
import { LIVERIES, placeLivery } from './livery.js';
import { loadDebugConsole } from './debug.js';

const video = document.getElementById('video');
const view = document.getElementById('view');
const photo = document.getElementById('photo');
const empty = document.getElementById('empty');
const photoActions = document.getElementById('photo-actions');
const fileInput = document.getElementById('file');
const saveBtn = document.getElementById('save-btn');
const recarBtn = document.getElementById('recar-btn');
const resetBtn = document.getElementById('reset-btn');

let liveError = '';
let hasPhoto = false;
let modelReady = false;
let modelFailed = false;
let studyId = 0; // the newest study. Older ones are ignored.
let studyPart = -1; // how far the study is, 0 to 1. -1: no study running.
let repick = false; // Photo: the next tap picks a new car.

// Test video mode skips the slow study, unless the link asks for it.
const params = new URLSearchParams(location.search);
const STUDY = !params.has('video') || params.get('study') === '1';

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

// Studies the car in the photo: finds its parts, so only paint gets painted.
async function startStudy(point) {
  if (!STUDY || !point) return;
  const id = ++studyId;
  studyPart = 0;
  // No rough paint while we wait: the first paint the user sees is the precise one.
  engine.setHold(true);
  try {
    // Give the quick outline a moment: the study uses it to know what the whole car is.
    await new Promise((done) => setTimeout(done, 400));
    for (let i = 0; i < 40 && !engine.roughMask() && id === studyId; i++) await new Promise((done) => setTimeout(done, 100));
    if (id !== studyId) return;
    const result = await studyCar(photo, point, engine.roughMask(), (value) => {
      if (id === studyId) studyPart = value;
    });
    if (id !== studyId) return;
    studyPart = -1;
    engine.setHold(false);
    if (!result) {
      showHint('Tap the car again');
      return;
    }
    engine.useStudy(result);
    autoStripes.setStudy(result.stripes, result.width, result.height);
    showDecals();
    showHint('Car ready. Pick a color or a livery below.');
  } catch (err) {
    if (id !== studyId) return;
    studyPart = -1;
    engine.setHold(false);
    console.warn('study failed', err);
    showError('Could not study the car. Try again.');
  }
}

function stopStudy() {
  studyId++;
  studyPart = -1;
  engine.setHold(false);
  autoStripes.setStudy(null);
  autoStripes.clear();
}

// Stickers and livery pieces. They live on the photo only.
const decals = createDecals(showDecals);
const autoStripes = createAutoStripes();
const decalBox = createDecalBox(view, decals);
// For tests and the debug console.
window.wrapdecals = decals;

// Is the paint on the car light? Then stripes must be dark to show.
function lightCar() {
  const picked = getPicked('color');
  const body = engine.stats.body || [0.5, 0.5, 0.5];
  const rgb = picked ? [1, 3, 5].map((i) => parseInt(picked.color.slice(i, i + 2), 16) / 255) : body;
  return rgb[0] * 0.299 + rgb[1] * 0.587 + rgb[2] * 0.114 > 0.55;
}

// The livery layer: the pieces the user placed, and the stripes the app laid out.
function drawLivery(ctx, width, height) {
  decals.drawPaint(ctx, width, height);
  autoStripes.draw(ctx, width, height, lightCar());
}

// Redraws the stickers, the livery and the frame.
function showDecals() {
  const inPhoto = getMode() === 'photo' && hasPhoto;
  engine.setDecals(inPhoto ? decals.draw : null);
  engine.setLivery(inPhoto ? drawLivery : null);
  decalBox.setVisible(inPhoto);
  showLayers(inPhoto ? layerItems() : []);
}

// Takes the color off the car.
function clearColor() {
  setPicked('color', null);
  engine.setColor(null);
}

// Everything the user put on the car, for the "On the car" row.
function layerItems() {
  const items = [];
  const color = engine.hasCar() && getPicked('color');
  if (color) items.push({ name: color.name, remove: () => { clearColor(); syncPanel(); showDecals(); } });
  for (const id of autoStripes.ids) {
    items.push({ name: LIVERIES.find((piece) => piece.id === id).name, remove: () => { autoStripes.remove(id); showDecals(); } });
  }
  for (const decal of decals.list) {
    items.push({ name: decal.sticker.name, select: () => decals.select(decal), remove: () => decals.remove(decal) });
  }
  return items;
}

function showLive() {
  setMode('live');
  stopStudy();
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
  stopStudy();
  if (hasPhoto) startStudy(engine.carPoint());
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
  // Photo: the car is picked one time. A stray tap must not start over.
  if (getMode() === 'photo' && engine.hasCar() && !repick) return;
  repick = false;
  showRipple(event);
  engine.tap(point.x, point.y);
  stopStudy();
  if (getMode() === 'photo') startStudy(point);
  // First tap: start with a color so the user sees the change.
  if (!getPicked('color')) setPicked('color', 'red');
  engine.setColor(getPicked('color').color);
  activateTool('color');
  showDecals();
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
    decals.add(option, at.x, at.y);
    showHint('Drag to move. Use the corner to turn and size.');
    return;
  }
  if (tool === 'livery') {
    if (option.id === 'none') {
      autoStripes.clear();
      decals.clearPaint();
      return;
    }
    if (option.auto) {
      if (studyPart >= 0) showHint('Wait, still studying the car');
      else if (!engine.stats.study) showHint('Tap the car first');
      else if (!autoStripes.can(option.id)) showHint(option.id === 'top' ? 'Top stripes need a photo that shows the hood' : 'Side stripe needs a photo that shows the doors');
      else {
        autoStripes.add(option.id);
        showDecals();
      }
      return;
    }
    // The paint needs the car, so the piece starts on it.
    const box = engine.carBox();
    if (!box) {
      showHint('Tap the car first');
      return;
    }
    const start = placeLivery(option, box, view.width / view.height);
    decals.add(option, start.x, start.y, { ...start, paint: true });
    showHint('Drag to move. Use the corner to turn and size.');
    return;
  }
  if (tool !== 'color') {
    showHint('Coming soon');
    return;
  }
  engine.setColor(option.color);
  // Stripes change between dark and light with the paint.
  showDecals();
  if (!engine.hasCar()) showHint('Tap the car first');
});

document.getElementById('pick-btn').addEventListener('click', () => fileInput.click());

recarBtn.addEventListener('click', () => {
  repick = true;
  showHint('Tap the car');
});

// Back to the photo as it was. The car stays picked.
resetBtn.addEventListener('click', () => {
  decals.clear();
  autoStripes.clear();
  clearColor();
  syncPanel();
  showDecals();
  showHint('All taken off');
});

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
    stopStudy();
    repick = false;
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
  recarBtn.hidden = resetBtn.hidden = !(getMode() === 'photo' && hasPhoto && engine.hasCar());
  if (modelFailed) setStatus('Could not load', 'bad');
  else if (getMode() === 'live' && liveError) setStatus('No camera', 'bad');
  else if (getMode() === 'photo' && !hasPhoto) setStatus('Pick a photo', 'idle');
  else if (!modelReady) setStatus('Loading...', 'busy');
  else if (!engine.hasCar()) setStatus('Tap the car', 'idle');
  else if (studyPart >= 0) setStatus(`Studying the car ${Math.round(studyPart * 100)}%`, 'busy');
  else if (engine.stats.study) setStatus('Car ready', 'ok');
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
