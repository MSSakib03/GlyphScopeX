// A small Nastaliq, written stroke by stroke with the steep pen (65°) and a hand that presses: the shapes without dots are drawn,
// the letters with dots are put together from them. Coordinates are the middle of the pen, from right to left as the hand goes.
import * as opentype from 'opentype.js';
import { createFont, METRIC_PRESETS } from '../src/fontlab/engine/newFont.js';
import { setType } from '../src/fontlab/engine/fontTypes.js';
import { followAll } from '../src/fontlab/engine/follow.js';
import { makeJoiningForms } from '../src/fontlab/engine/joining.js';
import { buildLetters } from '../src/fontlab/engine/families.js';
import { addPiece, strokePiece } from '../src/fontlab/engine/live.js';
import { brushById } from '../src/fontlab/engine/brushSet.js';
import { withProposedSides } from '../src/fontlab/engine/sidesAfterStroke.js';
import { addNearForm } from '../src/fontlab/engine/nastaliq.js';

export const PEN = 84;
/** A shape and its form → its strokes. */
export const STROKES = {
  'ا': [[[40, 560], [44, 300], [40, 0]]], 'ا.fina': [[[150, 40], [70, 10], [44, 60], [40, 300], [36, 560]]],
  'ٮ': [[[540, 190], [510, 90], [330, 20], [130, 30], [20, 120]]], 'ٮ.init': [[[150, 220], [130, 130], [70, 60], [0, 30]]], 'ٮ.medi': [[[190, 130], [130, 70], [96, 120], [70, 50], [0, 10]]], 'ٮ.fina': [[[560, 190], [500, 80], [330, 20], [130, 30], [20, 120]]],
  'ح.init': [[[40, 170], [130, 215], [260, 175], [120, 90], [0, 20]]], 'ح.medi': [[[290, 260], [200, 170], [70, 170], [190, 100], [90, 20], [0, -10]]], 'ح.fina': [[[250, 330], [150, 240], [30, 230], [150, 160], [40, 10], [60, -160], [220, -230], [380, -180]]], 'ح': [[[40, 250], [130, 295], [260, 255], [80, 100], [50, -100], [180, -200], [380, -160]]],
  'س.init': [[[330, 200], [310, 110], [260, 80], [235, 150], [215, 80], [165, 70], [140, 140], [115, 60], [0, 10]]], 'س.medi': [[[390, 190], [325, 100], [260, 80], [235, 150], [215, 80], [165, 70], [140, 140], [115, 60], [0, 10]]], 'س.fina': [[[660, 220], [590, 120], [530, 100], [505, 170], [485, 90], [430, 80], [405, 150], [380, 0], [260, -130], [100, -110], [30, 40]]],
  'ں': [[[330, 200], [320, 60], [240, -90], [120, -110], [20, -20], [20, 70]]], 'ں.fina': [[[390, 230], [330, 120], [300, -40], [200, -120], [80, -90], [20, 60]]],
  'ر': [[[180, 170], [170, 70], [100, -40], [0, -110]]], 'ر.fina': [[[230, 220], [180, 120], [110, -20], [0, -110]]],
  'م.init': [[[170, 150], [100, 190], [50, 130], [110, 80], [60, 40], [0, 20]]], 'م.medi': [[[210, 170], [130, 110], [60, 130], [100, 60], [0, 0]]], 'م.fina': [[[230, 200], [140, 180], [70, 130], [130, 90], [70, 40], [40, -90], [30, -260]]],
  'ک.init': [[[100, 430], [120, 200], [90, 70], [0, 20]], [[360, 590], [230, 520], [100, 430]]], 'ک.medi': [[[230, 90], [140, 40], [0, 0]], [[100, 420], [120, 200], [100, 40]], [[360, 580], [230, 510], [100, 420]]], 'ک.fina': [[[620, 90], [520, 40], [330, 10], [130, 30], [20, 120]], [[500, 420], [520, 200], [500, 40]], [[760, 580], [630, 510], [500, 420]]],
  'ل.init': [[[110, 580], [120, 250], [90, 70], [0, 20]]], 'ل.medi': [[[230, 100], [140, 40], [0, 0]], [[110, 560], [122, 250], [110, 40]]], 'ل.fina': [[[430, 100], [350, 40], [300, -60], [180, -130], [60, -90], [20, 60]], [[330, 560], [340, 250], [330, 40]]],
  'ع.init': [[[190, 250], [90, 230], [70, 150], [190, 140], [90, 60], [0, 20]]], 'ع.medi': [[[250, 150], [160, 90], [70, 170], [190, 175], [100, 60], [0, 0]]], 'ع.fina': [[[280, 260], [190, 180], [90, 240], [200, 250], [80, 100], [40, -80], [160, -190], [340, -150]]],
  'ڡ.init': [[[150, 180], [90, 240], [40, 190], [110, 130], [70, 50], [0, 20]]], 'ڡ.medi': [[[210, 130], [130, 100], [70, 170], [130, 200], [130, 90], [60, 30], [0, 0]]], 'ٯ.fina': [[[380, 200], [290, 150], [230, 210], [290, 250], [310, 120], [280, -40], [180, -120], [70, -90], [20, 50]]],
  'ى.fina': [[[330, 230], [230, 190], [170, 110], [270, 60], [270, -60], [130, -120], [20, -40], [20, 50]]], 'ے.fina': [[[330, 210], [230, 190], [90, 120], [60, 40], [200, -20], [520, -40], [760, 10]]],
};
/** Shapes that stand before a certain letter: [shape, group, form] → strokes. */
export const NEAR = {
  'ٮ tall init': [[[70, 190], [66, 90], [0, 30]]], 'ٮ tall medi': [[[150, 110], [90, 60], [0, 20]]],
  'ٮ re init': [[[200, 160], [160, 90], [80, 110], [0, 90]]], 'ٮ re medi': [[[230, 130], [160, 80], [90, 110], [0, 90]]],
  'ٮ jeem init': [[[260, 240], [200, 150], [90, 100], [0, 80]]], 'ٮ meem init': [[[180, 230], [130, 150], [60, 130], [0, 100]]], 'ٮ ye medi': [[[200, 130], [140, 70], [80, 80], [0, 50]]], 'ٮ seen init': [[[110, 260], [90, 150], [40, 90], [0, 80]]],
};
const letters = 'ابپتٹثجچحخرزڑژسشعغفقکگلمنںیےٮٯڡى';
const penned = (pts) => { // the hand eases in and out and presses on the long strokes; places come 8 ms apart
  const out = []; let t = 0; for (let i = 1; i < pts.length; i++) { const p0 = pts[Math.max(0, i - 2)]; const p1 = pts[i - 1]; const p2 = pts[i]; const p3 = pts[Math.min(pts.length - 1, i + 1)]; const n = Math.max(4, Math.round(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / 12)); for (let k = i === 1 ? 0 : 1; k <= n; k++) { const u = k / n; const c = (a) => 0.5 * (2 * p1[a] + (p2[a] - p0[a]) * u + (2 * p0[a] - 5 * p1[a] + 4 * p2[a] - p3[a]) * u * u + (3 * p1[a] - p0[a] - 3 * p2[a] + p3[a]) * u ** 3); out.push({ x: c(0), y: c(1), t: (t += 8) }); } }
  return out.map((q, i) => ({ ...q, p: 0.42 + 0.22 * Math.sin((Math.PI * i) / Math.max(1, out.length - 1)) }));
};
export const inkOf = (p, gid, strokes, pen = PEN) => strokes.reduce((q, pts) => addPiece(q, gid, strokePiece({ line: penned(pts), size: pen, brush: brushById('nastaliq').brush || brushById('nastaliq') })), p);
/** The font as a person would have it after drawing. `type`: another type of the script, to compare; `near`: with the forms before certain letters. */
export const nastaliqFont = async (type = 'nastaliq', { near = true } = {}) => {
  let p = await createFont({ family: 'Step', upm: 1000, metrics: METRIC_PRESETS.latin, cps: [...`${letters} `].map(c => c.codePointAt(0)), opentype, parseCff: (b) => opentype.parse(b) }); p = setType(p, 'Arab', type);
  const step = (fn) => { p = followAll(p, fn(p)); }; const find = (n) => p.glyphs.findIndex(g => !g.removed && g.name === n); const nameOf = (c) => p.glyphs.find(g => g.unicodes.includes(c.codePointAt(0))).name;
  step(q => makeJoiningForms(q).project);
  const draw = (gid, strokes) => { step(q => ({ ...q, glyphs: q.glyphs.map((g, i) => (i === gid ? { ...g, components: [], contours: [] } : g)) })); step(q => inkOf(q, gid, strokes)); step(q => withProposedSides(q, [gid]).project); };
  Object.entries(STROKES).forEach(([k, strokes]) => { const [c, form] = k.split('.'); draw(find(form ? `${nameOf(c)}.${form}` : nameOf(c)), strokes); });
  step(q => buildLetters(q, [...letters].map(c => c.codePointAt(0))).project);
  if (near) Object.entries(NEAR).forEach(([k, strokes]) => { const [c, group, form] = k.split(' '); let gid; step((q) => { const made = addNearForm(q, { shape: c.codePointAt(0), group, form }); gid = made.gid; return made.project; }); draw(gid, strokes); });
  return p;
};
