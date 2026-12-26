// Letters written with the app's own brushes, for trying designs on: plain shapes that have what real letters have
// (stems, bowls, a headline, dots, loops), each as overlapping strokes the way a hand leaves them.
import { BRUSHES, paintStroke } from '../src/fontlab/engine/brushes.js';
import { strokePiece, placedPiece } from '../src/fontlab/engine/live.js';

const brush = (id) => BRUSHES.find(b => b.id === id);
export const line = (a, b, n = 16) => Array.from({ length: n + 1 }, (_, i) => ({ x: a[0] + ((b[0] - a[0]) * i) / n, y: a[1] + ((b[1] - a[1]) * i) / n }));
export const arc = (cx, cy, rx, ry, a0, a1, n = 28) => Array.from({ length: n + 1 }, (_, i) => { const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180; return { x: cx + rx * Math.cos(a), y: cy + ry * Math.sin(a) }; });
const dotAt = (x, y) => ({ b: 'round', size: 95, pts: line([x, y], [x + 1, y + 1], 2) });
const path = (...parts) => parts.flat().filter((p, i, l) => !i || Math.hypot(p.x - l[i - 1].x, p.y - l[i - 1].y) > 0.5);

// [character, advance, brush, size, strokes]
const LETTERS = {
  n: ['n', 600, 'round', 80, [line([150, 500], [150, 0]), path(arc(300, 330, 150, 170, 180, 0), line([450, 330], [450, 0]))]],
  o: ['o', 600, 'round', 80, [arc(300, 250, 200, 250, 90, 450, 48)]],
  i: ['i', 300, 'round', 80, [line([150, 500], [150, 0]), dotAt(150, 690)]],
  H: ['H', 700, 'round', 80, [line([150, 700], [150, 0]), line([550, 700], [550, 0]), line([150, 350], [550, 350])]],
  l: ['l', 300, 'round', 80, [line([150, 750], [150, 0])]],
  p: ['p', 600, 'round', 80, [line([150, 500], [150, -200]), arc(300, 250, 150, 230, 90, -270, 40)]],
  ba: ['ব', 600, 'slant', 90, [line([30, 520], [570, 520]), line([470, 520], [470, 0]), path(line([470, 400], [190, 250]), line([190, 250], [470, 90]))]],
  na: ['ন', 560, 'slant', 90, [line([30, 520], [530, 520]), line([440, 520], [440, 0]), path(line([440, 280], [260, 280]), arc(200, 280, 60, 60, 0, -300, 24))]],
  ka: ['ক', 640, 'slant', 90, [line([30, 520], [610, 520]), line([330, 520], [330, 0]), path(line([330, 400], [120, 260]), line([120, 260], [330, 120])), arc(330, 250, 220, 150, 90, -80, 24)]],
  bta: ['ত', 600, 'round', 70, [line([40, 535], [560, 535]), path(line([330, 535], [330, 330]), arc(330, 200, 150, 130, 90, -200, 30))]],
  ra: ['র', 520, 'round', 70, [line([40, 508], [480, 508]), line([400, 508], [400, 20]), path(line([400, 420], [180, 270]), line([180, 270], [400, 130])), { b: 'round', size: 80, pts: line([250, -90], [251, -89], 2) }]],
  beh: ['ب', 640, 'reed', 100, [path(line([570, 230], [560, 120]), arc(320, 120, 240, 100, 0, -180, 30), line([80, 120], [70, 220])), dotAt(320, -130)]],
  noon: ['ن', 520, 'reed', 100, [path(line([440, 260], [440, 60]), arc(260, 60, 180, 190, 0, -180, 30), line([80, 60], [70, 230])), dotAt(260, 330)]],
  alef: ['ا', 240, 'reed', 100, [line([120, 700], [120, 0])]],
  teh: ['ت', 640, 'reed', 100, [path(line([570, 230], [560, 120]), arc(320, 120, 240, 100, 0, -180, 30), line([80, 120], [70, 220])), dotAt(270, 330), dotAt(390, 330)]],
  pa: ['ப', 640, 'round', 70, [path(line([120, 480], [120, 60]), line([120, 60], [520, 60]), line([520, 60], [520, 480]))]],
  ta: ['ட', 640, 'round', 70, [path(line([120, 480], [120, 60]), line([120, 60], [540, 60])), arc(200, 330, 80, 80, 270, -90, 30)]],
  ga: ['గ', 620, 'round', 70, [path(line([110, 0], [110, 250]), arc(310, 250, 200, 180, 180, 0, 30), line([510, 250], [510, 0])), path(line([310, 430], [340, 520]), line([340, 520], [430, 540]))]],
  oo: ['ଠ', 620, 'round', 70, [arc(310, 250, 210, 250, 90, 450, 48)]],
  thai: ['บ', 600, 'round', 70, [path(arc(150, 430, 50, 50, 0, 360, 24), line([200, 430], [200, 60]), line([200, 60], [460, 60]), line([460, 60], [460, 480]))]],
  ten: ['十', 1000, 'round', 80, [line([90, 400], [910, 400]), line([500, 800], [500, -60])]],
  mouth: ['口', 1000, 'round', 80, [line([200, 680], [200, 40]), path(line([200, 680], [800, 680]), line([800, 680], [800, 40])), line([200, 80], [800, 80])]],
  ha: ['ハ', 1000, 'round', 80, [path(line([420, 640], [330, 330]), line([330, 330], [150, 60])), path(line([580, 640], [680, 330]), line([680, 330], [860, 60]))]],
  le: ['ለ', 620, 'broad', 90, [line([150, 600], [150, 0]), line([470, 600], [470, 0]), line([150, 600], [470, 600])]],
  he: ['ה', 620, 'reed', 100, [line([90, 520], [540, 520]), line([500, 520], [500, 0]), line([140, 330], [140, 0])]],
  alpha: ['ά', 620, 'round', 70, [arc(280, 250, 190, 250, 90, 450, 48), line([470, 500], [470, 0]), line([300, 620], [345, 760])]],
  en: ['н', 640, 'round', 80, [line([150, 500], [150, 0]), line([490, 500], [490, 0]), line([150, 250], [490, 250])]],
};

/** One letter as a glyph: its strokes as contours, and the strokes themselves kept with it (so that a pen can write them again). */
export const letter = (id) => {
  const [ch, advance, b, size, strokes] = LETTERS[id]; const contours = []; const live = [];
  strokes.forEach((one) => { const pts = one.pts || one; const made = paintStroke(pts, one.size || size, brush(one.b || b)); if (!made.length) return; const item = strokePiece({ line: pts, size: one.size || size, brush: brush(one.b || b) }); live.push(placedPiece(item, made)); contours.push(...made); });
  return { name: `uni${ch.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}`, unicodes: [ch.codePointAt(0)], advance, contours, components: [], meta: { live } };
};
/** A small font of such letters. `metrics`: { ascender, descender, xHeight, capHeight } */
export const fontOf = (ids, script, metrics = { ascender: 800, descender: -200, xHeight: 500, capHeight: 700 }) => ({
  upm: 1000, glyphs: [{ name: '.notdef', unicodes: [], advance: 500, contours: [], components: [] }, ...ids.map(letter)], rules: [],
  os2: { sTypoAscender: metrics.ascender, sTypoDescender: metrics.descender, sxHeight: metrics.xHeight, sCapHeight: metrics.capHeight },
  design: { settings: { scripts: [script] } },
});
export const FONTS = {
  Latn: () => fontOf(['n', 'o', 'i', 'H', 'p'], 'Latn'), Beng: () => fontOf(['ba', 'na', 'ka', 'bta', 'ra'], 'Beng', { ascender: 850, descender: -300, xHeight: 520, capHeight: 650 }),
  Arab: () => fontOf(['beh', 'noon', 'alef', 'teh'], 'Arab', { ascender: 850, descender: -400, xHeight: 450, capHeight: 700 }), Taml: () => fontOf(['pa', 'ta'], 'Taml'),
  Telu: () => fontOf(['ga'], 'Telu'), Orya: () => fontOf(['oo'], 'Orya'), Thai: () => fontOf(['thai'], 'Thai'), Hani: () => fontOf(['ten', 'mouth'], 'Hani', { ascender: 880, descender: -120, xHeight: 500, capHeight: 733 }),
  Kana: () => fontOf(['ha'], 'Kana', { ascender: 880, descender: -120, xHeight: 500, capHeight: 733 }), Ethi: () => fontOf(['le'], 'Ethi', { ascender: 800, descender: -200, xHeight: 600, capHeight: 700 }),
  Hebr: () => fontOf(['he'], 'Hebr', { ascender: 800, descender: -250, xHeight: 550, capHeight: 650 }), Grek: () => fontOf(['alpha'], 'Grek'), Cyrl: () => fontOf(['en'], 'Cyrl'),
};
