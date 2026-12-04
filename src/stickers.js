// The sticker set. Each sticker is a small vector drawing made for this app.

const STAR = '100,10 122.3,69.3 185.6,72.2 136.1,111.7 152.9,172.8 100,138 47.1,172.8 63.9,111.7 14.4,72.2 77.7,69.3';

function svg(width, height, body) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${body}</svg>`;
}

// Black and white squares for the race flag.
function checkerSquares() {
  let out = '';
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 6; col++) {
      const fill = (row + col) % 2 ? '#fff' : '#111';
      out += `<rect x="${col * 40}" y="${row * 40}" width="40" height="40" fill="${fill}"/>`;
    }
  }
  return out;
}

// Three arrows in a row.
function chevrons() {
  let out = '';
  for (let i = 0; i < 3; i++) {
    const o = i * 70;
    out += `<polygon points="${10 + o},10 ${50 + o},10 ${90 + o},60 ${50 + o},110 ${10 + o},110 ${50 + o},60" fill="#e63946" stroke="#fff" stroke-width="5" stroke-linejoin="round"/>`;
  }
  return out;
}

export const STICKERS = [
  {
    id: 'star',
    name: 'Star',
    width: 200,
    height: 185,
    svg: svg(200, 185, `<polygon points="${STAR}" fill="#ffd60a" stroke="#111" stroke-width="7" stroke-linejoin="round"/>`),
  },
  {
    id: 'bolt',
    name: 'Bolt',
    width: 120,
    height: 200,
    svg: svg(120, 200, '<polygon points="70,5 15,110 55,110 40,195 108,80 66,80 90,5" fill="#ffb703" stroke="#111" stroke-width="7" stroke-linejoin="round"/>'),
  },
  {
    id: 'flames',
    name: 'Flames',
    width: 300,
    height: 120,
    svg: svg(
      300,
      120,
      '<defs><linearGradient id="f" x1="0" x2="1"><stop offset="0" stop-color="#ffb703"/><stop offset="1" stop-color="#d00000"/></linearGradient></defs>' +
        '<path d="M5,60 C5,20 60,5 110,18 C150,28 200,10 295,8 C240,30 215,38 190,46 C230,44 265,50 290,62 C255,64 225,70 195,76 C225,84 255,98 280,114 C215,104 160,98 110,104 C55,112 5,100 5,60 Z" fill="url(#f)"/>' +
        '<path d="M25,60 C25,38 60,28 105,36 C140,42 170,40 210,40 C180,50 160,56 140,60 C165,64 190,70 215,80 C170,80 140,82 105,86 C60,92 25,84 25,60 Z" fill="#ffe66d"/>',
    ),
  },
  {
    id: 'number',
    name: 'Race number',
    width: 200,
    height: 200,
    svg: svg(
      200,
      200,
      '<circle cx="100" cy="100" r="92" fill="#fff" stroke="#111" stroke-width="10"/>' +
        '<text x="100" y="140" font-family="Arial, Helvetica, sans-serif" font-size="112" font-weight="bold" text-anchor="middle" fill="#111">23</text>',
    ),
  },
  {
    id: 'stripes',
    name: 'Stripes',
    width: 300,
    height: 90,
    svg: svg(300, 90, '<rect x="0" y="6" width="300" height="32" fill="#fff"/><rect x="0" y="52" width="300" height="32" fill="#fff"/>'),
  },
  {
    id: 'checker',
    name: 'Race flag',
    width: 240,
    height: 160,
    svg: svg(
      240,
      160,
      `<defs><clipPath id="c"><rect width="240" height="160" rx="18"/></clipPath></defs><g clip-path="url(#c)">${checkerSquares()}</g>` +
        '<rect x="3" y="3" width="234" height="154" rx="16" fill="none" stroke="#111" stroke-width="6"/>',
    ),
  },
  {
    id: 'turbo',
    name: 'Turbo',
    width: 300,
    height: 100,
    svg: svg(
      300,
      100,
      '<rect x="4" y="4" width="292" height="92" rx="46" fill="#d90429" stroke="#fff" stroke-width="7"/>' +
        '<text x="150" y="71" font-family="Arial, Helvetica, sans-serif" font-size="60" font-weight="bold" font-style="italic" text-anchor="middle" fill="#fff">TURBO</text>',
    ),
  },
  {
    id: 'swoosh',
    name: 'Swoosh',
    width: 300,
    height: 120,
    svg: svg(300, 120, '<path d="M5,95 C80,20 190,0 295,25 C210,30 140,50 95,85 C150,70 200,68 250,78 C180,80 110,95 60,115 C45,100 25,95 5,95 Z" fill="#111"/>'),
  },
  {
    id: 'arrows',
    name: 'Arrows',
    width: 240,
    height: 120,
    svg: svg(240, 120, chevrons()),
  },
  {
    id: 'shield',
    name: 'Shield',
    width: 160,
    height: 200,
    svg: svg(
      160,
      200,
      '<path d="M80,6 L150,30 V100 C150,150 115,180 80,194 C45,180 10,150 10,100 V30 Z" fill="#1d4ed8" stroke="#fff" stroke-width="8" stroke-linejoin="round"/>' +
        `<polygon points="${STAR}" fill="#fff" transform="translate(30,46) scale(0.5)"/>`,
    ),
  },
];

// A link the browser can load as a picture.
export function stickerUrl(sticker) {
  return 'data:image/svg+xml;utf8,' + encodeURIComponent(sticker.svg);
}
