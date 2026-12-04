// The choices shown in each tool panel.
// color: paint colors. icon: a short symbol shown above the name.

import { STICKERS } from './stickers.js';

export const OPTIONS = {
  color: [
    { id: 'red', name: 'Red', color: '#c1121f' },
    { id: 'orange', name: 'Orange', color: '#ea580c' },
    { id: 'yellow', name: 'Yellow', color: '#facc15' },
    { id: 'lime', name: 'Lime', color: '#84cc16' },
    { id: 'green', name: 'Green', color: '#15803d' },
    { id: 'teal', name: 'Teal', color: '#0d9488' },
    { id: 'sky', name: 'Sky', color: '#38bdf8' },
    { id: 'blue', name: 'Blue', color: '#1d4ed8' },
    { id: 'purple', name: 'Purple', color: '#7e22ce' },
    { id: 'pink', name: 'Pink', color: '#ec4899' },
    { id: 'white', name: 'White', color: '#f5f5f5' },
    { id: 'silver', name: 'Silver', color: '#a8a8a8' },
    { id: 'gray', name: 'Gray', color: '#4b5563' },
    { id: 'black', name: 'Black', color: '#111111' },
  ],
  rims: [
    { id: 'five', name: 'Five spoke', icon: '✶' },
    { id: 'multi', name: 'Multi spoke', icon: '✹' },
    { id: 'mesh', name: 'Mesh', icon: '❂' },
    { id: 'turbine', name: 'Turbine', icon: '✺' },
    { id: 'deep', name: 'Deep dish', icon: '◎' },
    { id: 'solid', name: 'Solid', icon: '●' },
    { id: 'chrome', name: 'Chrome', icon: '○' },
    { id: 'gold', name: 'Gold', icon: '✷' },
  ],
  livery: [
    { id: 'stripes', name: 'Race stripes', icon: '‖' },
    { id: 'side', name: 'Side stripe', icon: '═' },
    { id: 'twotone', name: 'Two tone', icon: '◒' },
    { id: 'checker', name: 'Checker', icon: '▚' },
    { id: 'flames', name: 'Flames', icon: '\u{1F525}' },
    { id: 'camo', name: 'Camo', icon: '░' },
    { id: 'carbon', name: 'Carbon', icon: '▓' },
    { id: 'numbers', name: 'Race number', icon: '①' },
  ],
  decals: STICKERS,
};
