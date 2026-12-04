// Live and Photo modes: banner, tabs, and locked tools.

const BANNERS = {
  live: 'Live: color and rims only',
  photo: 'Photo: all tools',
};

const app = document.getElementById('app');
const banner = document.getElementById('banner');
const tabs = document.querySelectorAll('.tab');
const photoOnlyTools = document.querySelectorAll('.tool.photo-only');

export function getMode() {
  return app.dataset.mode;
}

export function setMode(mode) {
  app.dataset.mode = mode;
  banner.textContent = BANNERS[mode];
  for (const tab of tabs) {
    tab.setAttribute('aria-selected', String(tab.dataset.mode === mode));
  }
  // Livery and decals work in Photo only.
  const locked = mode === 'live';
  for (const tool of photoOnlyTools) {
    tool.classList.toggle('locked', locked);
    if (locked) tool.classList.remove('active');
  }
}
