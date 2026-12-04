// Livery pieces: stripes and wraps. Each one is a small vector drawing.
// A piece sits on the photo like a sticker, but the app paints it on like a color.

const WHITE = '#f5f5f5';
const BLACK = '#141414';

function svg(width, height, body) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${body}</svg>`;
}

function slashes() {
  let out = '';
  for (let i = 0; i < 3; i++) {
    const x = 50 + i * 55;
    out += `<polygon points="${x},0 ${x + 32},0 ${x - 18},160 ${x - 50},160" fill="${WHITE}"/>`;
  }
  return out;
}

function checker() {
  let out = '';
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 10; col++) {
      out += `<rect x="${col * 40}" y="${row * 40}" width="40" height="40" fill="${(row + col) % 2 ? WHITE : BLACK}"/>`;
    }
  }
  return out;
}

// The same "random" numbers every time, so the pattern is always the same.
function randomMaker(seed) {
  let n = seed;
  return () => {
    n = (n * 1664525 + 1013904223) % 4294967296;
    return n / 4294967296;
  };
}

function camo() {
  const random = randomMaker(7);
  const colors = ['#2f3b22', '#8a7a52', '#1f2618'];
  let out = '<rect width="400" height="200" fill="#5b6b3a"/>';
  for (let i = 0; i < 60; i++) {
    const at = [random() * 400, random() * 200].map(Math.round);
    const size = [14 + random() * 30, 10 + random() * 18].map(Math.round);
    out += `<ellipse cx="${at[0]}" cy="${at[1]}" rx="${size[0]}" ry="${size[1]}" fill="${colors[i % 3]}" transform="rotate(${Math.round(random() * 180)} ${at[0]} ${at[1]})"/>`;
  }
  return out;
}

const CARBON =
  '<defs><pattern id="w" width="12" height="12" patternUnits="userSpaceOnUse">' +
  '<rect width="12" height="12" fill="#1c1c1c"/><rect width="6" height="6" fill="#3a3a3a"/>' +
  '<rect x="6" y="6" width="6" height="6" fill="#3a3a3a"/></pattern></defs>' +
  '<rect width="400" height="200" fill="url(#w)"/>';

// "None" has no drawing: it takes all livery off.
// place: "low" starts on the low half of the car, "cover" starts over the whole car.
export const LIVERIES = [
  { id: 'none', name: 'None', icon: '✕' },
  // auto: the app lays these on the car by itself.
  { id: 'top', name: 'Top stripes', auto: true, width: 100, height: 100, svg: svg(100, 100, `<rect x="24" width="20" height="100" fill="${WHITE}"/><rect x="56" width="20" height="100" fill="${WHITE}"/>`) },
  { id: 'side', name: 'Side stripe', auto: true, width: 100, height: 100, svg: svg(100, 100, `<rect y="52" width="100" height="16" fill="${WHITE}"/>`) },
  { id: 'stripe', name: 'Stripe', width: 400, height: 40, svg: svg(400, 40, `<rect width="400" height="40" fill="${WHITE}"/>`) },
  {
    id: 'twin',
    name: 'Twin stripes',
    width: 400,
    height: 90,
    svg: svg(400, 90, `<rect width="400" height="35" fill="${WHITE}"/><rect y="55" width="400" height="35" fill="${WHITE}"/>`),
  },
  { id: 'slashes', name: 'Slashes', width: 200, height: 160, svg: svg(200, 160, slashes()) },
  { id: 'checker', name: 'Checker', width: 400, height: 80, svg: svg(400, 80, checker()) },
  { id: 'twotone', name: 'Two tone', width: 400, height: 100, place: 'low', svg: svg(400, 100, `<rect width="400" height="100" fill="${BLACK}"/>`) },
  { id: 'camo', name: 'Camo', width: 400, height: 200, place: 'cover', svg: svg(400, 200, camo()) },
  { id: 'carbon', name: 'Carbon', width: 400, height: 200, place: 'cover', svg: svg(400, 200, CARBON) },
];

// Where a new piece starts. box: the car in the picture, 0 to 1.
// pictureAspect: picture width / height. Returns x, y, size, aspect for a decal.
export function placeLivery(piece, box, pictureAspect) {
  const x = box.x + box.w / 2;
  if (piece.place === 'cover') {
    return { x, y: box.y + box.h / 2, size: box.w, aspect: (box.w * pictureAspect) / box.h };
  }
  if (piece.place === 'low') {
    return { x, y: box.y + box.h * 0.75, size: box.w, aspect: (box.w * pictureAspect) / (box.h * 0.5) };
  }
  return { x, y: box.y + box.h / 2, size: box.w * 0.7, aspect: piece.width / piece.height };
}
