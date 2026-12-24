// Letters that share a shape. ب ت ث پ ٹ are one bowl with other dots; á à ä are one a. The shared
// shape and the dot are each drawn once, and the letters are put together from them, in every
// joining form: redraw the bowl or the dot and every letter follows. Where the marks sit is worked
// out from the ink, and can be moved by hand (meta.built keeps how a letter is made).

import { replaceGlyphs } from './edits';
import { resolveContours, inkBounds, hasInk, uniName } from './project';
import { sourceOf, setSource } from './source';
import { lineHits } from './contourOps';
import { asLines, boundsOfContours, exactBounds, pointInPolygon, signedArea } from './outline';
import { addNamed, formsOf, joiningType, madeFrom, makeJoiningForms } from './joining';
import { scriptOf } from './scripts';
import { NUKTA, SPACING, drawnMark, letterOf, markStyle, placeOf, spotFor } from './accentSpots';
import { strokeWeight } from './conjunctBuilder';

const r = Math.round;
const hex = (cp) => cp.toString(16).toUpperCase().padStart(4, '0');

/** Arabic, Persian, Urdu, Pashto and Sindhi: the shapes that letters share, each a character of its own. */
const SHAPES = {
  beh: 0x066E, noon: 0x06BA, yeh: 0x0649, hah: 0x062D, dal: 0x062F, reh: 0x0631, seen: 0x0633, sad: 0x0635, tah: 0x0637,
  ain: 0x0639, feh: 0x06A1, qaf: 0x066F, kaf: 0x06A9, alef: 0x0627, waw: 0x0648, heh: 0x0647, goal: 0x06C1, barree: 0x06D2, gaf: 0x06AF,
};
/** The first and middle forms of these are written with another shape. */
const NARROW = { noon: 'beh', yeh: 'beh', qaf: 'feh' };
/**
 * letter → [shape, mark, how many, where] and, when its first and middle forms differ, [mark, how many, where];
 * then how the marks are grouped (true: one over the other, 'down': three with the point down) and a second mark [mark, how many, where]
 */
const LETTERS = {
  0x0628: ['beh', 'dot', 1, 'below'], 0x062A: ['beh', 'dot', 2, 'above'], 0x062B: ['beh', 'dot', 3, 'above'], 0x067E: ['beh', 'dot', 3, 'below'], 0x0679: ['beh', 'tah', 1, 'above'],
  0x067A: ['beh', 'dot', 2, 'above', null, true], 0x067B: ['beh', 'dot', 2, 'below', null, true], 0x067F: ['beh', 'dot', 4, 'above'], 0x0680: ['beh', 'dot', 4, 'below'],
  0x0646: ['noon', 'dot', 1, 'above'], 0x06BB: ['noon', 'tah', 1, 'above'], 0x06BA: ['noon', null, 0, 'above'],
  0x064A: ['yeh', 'dot', 2, 'below'], 0x06CC: ['yeh', null, 0, 'below', ['dot', 2, 'below']], 0x0649: ['yeh', null, 0, 'below'], 0x0626: ['yeh', 'hamza', 1, 'above'], 0x06D0: ['yeh', 'dot', 2, 'below', null, true],
  0x062C: ['hah', 'dot', 1, 'in', ['dot', 1, 'below']], 0x062E: ['hah', 'dot', 1, 'above'], 0x0686: ['hah', 'dot', 3, 'in', ['dot', 3, 'below']], 0x0685: ['hah', 'dot', 3, 'above'], 0x0681: ['hah', 'hamza', 1, 'above'],
  0x0630: ['dal', 'dot', 1, 'above'], 0x0688: ['dal', 'tah', 1, 'above'],
  0x0632: ['reh', 'dot', 1, 'above'], 0x0698: ['reh', 'dot', 3, 'above'], 0x0691: ['reh', 'tah', 1, 'above'],
  0x0634: ['seen', 'dot', 3, 'above'], 0x0636: ['sad', 'dot', 1, 'above'], 0x0638: ['tah', 'dot', 1, 'above'], 0x063A: ['ain', 'dot', 1, 'above'],
  0x0641: ['feh', 'dot', 1, 'above'], 0x06A4: ['feh', 'dot', 3, 'above'], 0x0642: ['qaf', 'dot', 2, 'above'],
  0x06AF: ['kaf', 'bar', 1, 'on'], 0x06AD: ['kaf', 'dot', 3, 'above'],
  0x0623: ['alef', 'hamza', 1, 'above'], 0x0625: ['alef', 'hamzabelow', 1, 'below'], 0x0622: ['alef', 'madda', 1, 'above'],
  // Pashto and Sindhi
  0x067C: ['beh', 'dot', 2, 'above', null, false, ['ring', 1, 'touch']], 0x067D: ['beh', 'dot', 3, 'above', null, 'down'], 0x06BC: ['noon', 'dot', 1, 'above', null, false, ['ring', 1, 'touch']],
  0x0683: ['hah', 'dot', 2, 'in', ['dot', 2, 'below']], 0x0684: ['hah', 'dot', 2, 'in', ['dot', 2, 'below'], true], 0x0687: ['hah', 'dot', 4, 'in', ['dot', 4, 'below']],
  0x0689: ['dal', 'ring', 1, 'touch'], 0x068A: ['dal', 'dot', 1, 'below'], 0x068C: ['dal', 'dot', 2, 'above'], 0x068D: ['dal', 'dot', 2, 'below'], 0x068F: ['dal', 'dot', 3, 'above', null, 'down'],
  0x0693: ['reh', 'ring', 1, 'touch'], 0x0696: ['reh', 'dot', 1, 'above', null, false, ['dot', 1, 'below']], 0x0699: ['reh', 'dot', 4, 'above'], 0x069A: ['seen', 'dot', 1, 'above', null, false, ['dot', 1, 'below']],
  0x06A6: ['feh', 'dot', 4, 'above'], 0x06AB: ['kaf', 'ring', 1, 'touch'], 0x06B1: ['gaf', 'dot', 2, 'above'], 0x06B3: ['gaf', 'dot', 2, 'below', null, true],
  0x0624: ['waw', 'hamza', 1, 'above'], 0x0629: ['heh', 'dot', 2, 'above'], 0x06C0: ['heh', 'hamza', 1, 'above'], 0x06C2: ['goal', 'hamza', 1, 'above'], 0x06C3: ['goal', 'dot', 2, 'above'], 0x06D3: ['barree', 'hamza', 1, 'above'],
};
/** The marks: each one glyph, drawn once. `from` is the letter a missing mark can start from, small. */
export const MARKS = {
  dot: { name: 'dot.nuqta', label: 'Dot (nuqta)', char: '◆' }, tah: { name: 'smalltah.mark', label: 'Small tah', char: 'ط', from: 0x0637, size: 0.42 },
  hamza: { cp: 0x0654, label: 'Hamza', char: 'ء', from: 0x0621, size: 0.6 }, hamzabelow: { cp: 0x0655, label: 'Hamza below', char: 'ء', from: 0x0621, size: 0.6 },
  madda: { cp: 0x0653, label: 'Madda', char: '~' }, bar: { name: 'gafbar.mark', label: 'Stroke of گ', char: '⟋' },
  ring: { name: 'ring.mark', label: 'Ring', char: '○' },
};
/** Letters built by setting a sign beside another letter, and those Unicode does not take apart. */
const BESIDE = {
  0x0986: [0x0985, 0x09BE, 'side'], 0x09B0: [0x09AC, 0x09BC, 'below'],
  0x0906: [0x0905, 0x093E, 'side'], 0x0913: [0x0905, 0x094B, 'side'], 0x0914: [0x0905, 0x094C, 'side'], 0x0911: [0x0905, 0x0949, 'side'],
  0x0A86: [0x0A85, 0x0ABE, 'side'], 0x0A93: [0x0A85, 0x0ACB, 'side'], 0x0A94: [0x0A85, 0x0ACC, 'side'], 0x0A91: [0x0A85, 0x0AC9, 'side'],
  0x0A06: [0x0A05, 0x0A3E, 'side'], 0x0B06: [0x0B05, 0x0B3E, 'side'],
};
// letters that lose their dot under a mark: i, j and the Ukrainian і
const DOTLESS = { 0x69: 0x131, 0x6A: 0x237, 0x456: 0x131 };

const index = (p) => { const name = new Map(); const cp = new Map(); p.glyphs.forEach((g, i) => { if (g.removed) return; if (!name.has(g.name)) name.set(g.name, i); g.unicodes.forEach(c => { if (!cp.has(c)) cp.set(c, i); }); }); return { name, cp }; };
const inked = (p, gid) => gid !== undefined && hasInk(p, p.glyphs[gid]);

/** How a character is put together: { base, mark, n, at } in characters, or null for one that is a shape of its own. */
export const recipeOf = (cp) => {
  const a = LETTERS[cp];
  if (a) return { shape: a[0], base: SHAPES[a[0]], mark: a[1], n: a[2], at: a[3], stacked: a[5] || false, narrow: a[4] ? { mark: a[4][0], n: a[4][1], at: a[4][2] } : null, also: a[6] ? { mark: a[6][0], n: a[6][1], at: a[6][2] } : null };
  if (BESIDE[cp]) return { base: BESIDE[cp][0], markCp: BESIDE[cp][1], n: 1, at: BESIDE[cp][2] };
  const parts = [...String.fromCodePoint(cp).normalize('NFD')];
  if (parts.length < 2 || !/\p{L}/u.test(parts[0]) || (cp >= 0xAC00 && cp <= 0xD7A3)) return null;
  const rest = [...parts.slice(0, -1).join('').normalize('NFC')]; const mark = drawnMark(cp, parts[parts.length - 1].codePointAt(0));
  if (rest.length !== 1 || !/\p{M}/u.test(parts[parts.length - 1])) return null;
  const base = rest[0].codePointAt(0); const at = placeOf(base, mark);
  return { base: (at === 'above' && DOTLESS[base]) || base, markCp: mark, n: 1, at };
};

/**
 * The families of a script among the characters `want` (the font's own when left out): one row
 * for each shared shape, with the letters made from it.
 * @returns {{ base: number, gid: number|undefined, drawn: boolean, letters: { cp, gid, how }[] }[]}
 */
export const familiesOf = (p, script, want = null) => {
  const at = index(p); const rows = new Map();
  const list = want || [...at.cp.keys()];
  list.filter(cp => scriptOf(cp) === script).sort((a, b) => a - b).forEach((cp) => {
    const how = recipeOf(cp);
    if (!how || how.base === cp) return;
    if (!rows.has(how.base)) rows.set(how.base, []);
    rows.get(how.base).push({ cp, gid: at.cp.get(cp), how });
  });
  // the shape under other letters' first and middle forms is needed too
  [...rows.values()].flat().forEach(({ how }) => { const n = SHAPES[NARROW[how.shape]]; if (n && !rows.has(n)) rows.set(n, []); });
  const order = Object.values(SHAPES);
  return [...rows].map(([base, letters]) => ({ base, gid: at.cp.get(base), drawn: inked(p, at.cp.get(base)), letters }))
    .sort((a, b) => (order.indexOf(a.base) - order.indexOf(b.base)) || a.base - b.base);
};

/** Arabic letters of other languages that a font's shapes could give, not in the font yet. */
export const moreLetters = (p) => { const at = index(p).cp; return Object.keys(LETTERS).map(Number).filter(cp => !at.has(cp)); };

// ---------------------------------------------------------------------------
// The marks
// ---------------------------------------------------------------------------

const markKey = (how) => (how.mark ? MARKS[how.mark] : null);
const findMark = (at, how) => {
  const m = markKey(how);
  if (m) return m.name ? at.name.get(m.name) : at.cp.get(m.cp);
  return at.cp.get(how.markCp) ?? at.cp.get(SPACING[how.markCp]);
};
/** A mark's name for a sentence. */
export const markLabel = (how) => markKey(how)?.label || String.fromCodePoint(0x25CC, how.markCp);

const DOTS = ['diamond', 'round', 'square'];
/** A dot: a diamond as a pen makes it, a round or a square one. `size` is its height. */
export const dotShape = (shape, size) => {
  const h = r(size / 2); const pt = (x, y, on = true) => ({ x: r(x), y: r(y), on });
  if (shape === 'square') return [[pt(-h, -h), pt(-h, h), pt(h, h), pt(h, -h)]];
  if (shape === 'round') { const k = h * 0.4142; return [[pt(0, h), pt(k, h, false), pt(h * 0.7071, h * 0.7071), pt(h, k, false), pt(h, 0), pt(h, -k, false), pt(h * 0.7071, -h * 0.7071), pt(k, -h, false), pt(0, -h), pt(-k, -h, false), pt(-h * 0.7071, -h * 0.7071), pt(-h, -k, false), pt(-h, 0), pt(-h, k, false), pt(-h * 0.7071, h * 0.7071), pt(-k, h, false)]]; }
  return [[pt(0, h), pt(h, 0), pt(0, -h), pt(-h, 0)]];
};
/** Which of the three shapes the font's dot is, or null for one drawn by hand. */
export const dotKind = (contours) => {
  const b = exactBounds(contours); if (!b || contours.length !== 1) return null; const cx = (b.xMin + b.xMax) / 2; const cy = (b.yMin + b.yMax) / 2;
  return DOTS.find((id) => { const [want] = dotShape(id, b.yMax - b.yMin); return want.length === contours[0].length && want.every((q, i) => Math.abs(q.x + cx - contours[0][i].x) <= 1.5 && Math.abs(q.y + cy - contours[0][i].y) <= 1.5 && !q.on === !contours[0][i].on); }) || null;
};
export { markStyle };
/** About how heavy the font's strokes are, for a dot to go with them. */
const penOf = (p) => { const w = p.glyphs.filter(g => !g.removed && g.contours?.length && g.unicodes.some(cp => scriptOf(cp) === 'Arab' && /\p{L}/u.test(String.fromCodePoint(cp)))).slice(0, 12).map(g => strokeWeight(g.contours)).sort((a, b) => a - b); return w[w.length >> 1] || p.upm * 0.08; };

/** The glyph of a mark, made when the font has none. A new dot is drawn, a small tah or hamza starts from its letter. */
export const ensureMark = (p, key) => {
  const m = MARKS[key]; const at = index(p); let gid = m.name ? at.name.get(m.name) : at.cp.get(m.cp); let q = p;
  if (gid === undefined) ({ project: q, gid } = addNamed(p, { name: m.name || uniName(m.cp), unicodes: m.cp ? [m.cp] : [], advance: m.cp ? 0 : r(p.upm * 0.3) }));
  if (inked(q, gid)) return { project: q, gid };
  let fresh = null;
  if (key === 'dot') { const size = Math.max(p.upm * 0.07, penOf(p) * 1.35); fresh = { contours: dotShape('diamond', size).map(c => c.map(pt => ({ ...pt, x: pt.x + r(p.upm * 0.15) }))), components: [] }; }
  if (key === 'ring') { const pen = penOf(p); const size = Math.max(p.upm * 0.12, pen * 2.2); const at15 = (cs) => cs.map(c => c.map(pt => ({ ...pt, x: pt.x + r(p.upm * 0.15) }))); fresh = { contours: [...at15(dotShape('round', size)), ...at15(dotShape('round', size * 0.5)).map(c => [c[0], ...c.slice(1).reverse()])], components: [] }; }
  const from = m.from ? at.cp.get(m.from) : undefined;
  if (inked(p, from)) { const b = inkBounds(p, from); fresh = { contours: [], components: [{ glyph: from, a: m.size, b: 0, c: 0, d: m.size, dx: r(-((b.xMin + b.xMax) / 2) * m.size + (m.cp ? 0 : p.upm * 0.15)), dy: 0 }] }; }
  return fresh ? { project: replaceGlyphs(q, new Map([[gid, { ...q.glyphs[gid], ...fresh, edited: true }]])), gid } : { project: q, gid };
};
/** Draw the dot again in another shape or size (without a shape the drawing it has is made larger or smaller); every letter follows. */
export const setDot = (p, { shape, size }) => {
  const { project, gid } = ensureMark(p, 'dot'); const g = project.glyphs[gid];
  if (!shape) {
    const cs = resolveContours(project, gid); const b = exactBounds(cs); if (!b || b.yMax <= b.yMin) return project; const k = size / (b.yMax - b.yMin); const cx = (b.xMin + b.xMax) / 2; const cy = (b.yMin + b.yMax) / 2;
    return replaceGlyphs(project, new Map([[gid, { ...g, contours: cs.map(c => c.map(pt => ({ ...pt, x: r(cx + (pt.x - cx) * k), y: r(cy + (pt.y - cy) * k) }))), components: [], edited: true, instructions: null, vars: null }]]));
  }
  return replaceGlyphs(project, new Map([[gid, { ...g, contours: dotShape(shape, size).map(c => c.map(pt => ({ ...pt, x: pt.x + r(g.advance / 2) }))), components: [], edited: true }]]));
};

// ---------------------------------------------------------------------------
// Where the marks go
// ---------------------------------------------------------------------------

/** Heights at which the ink over a place begins and ends, lowest first. */
const crossings = (contours, x) => lineHits(contours, { x: x + 0.17, y: -1e4 }, { x: x + 0.17, y: 1e4 }).map(h => h.y).sort((a, b) => a - b);

/** Centres of n marks of size w × h, about (0, 0). Three make a triangle that points away from the letter (or down, with 'down'). */
const cluster = (n, w, h, gap, at, stacked) => {
  const s = (w + gap) / 2; const v = (h + gap) / 2; const away = at === 'above' && stacked !== 'down' ? 1 : -1;
  if (n === 2) return stacked ? [[0, v], [0, -v]] : [[-s, 0], [s, 0]];
  if (n === 3) return [[-s, -v * away], [s, -v * away], [0, v * away]];
  if (n === 4) return [[-s, v], [s, v], [-s, -v], [s, -v]];
  return [[0, 0]];
};

/** The places with a rule of their own in Arabic and in projects from before accentSpots.js. */
const OLD_PLACES = new Set(['above', 'below', 'foot', 'touch', 'horn']);
const MARK_NAMES = new Set(Object.values(MARKS).map(m => m.name).filter(Boolean));
/** Arabic letters carry their dots in the bowl or over it, and an Indic nukta fits in beside the foot; every other letter takes a mark as accentSpots.js says. */
const inBowl = (p, built, at) => p.glyphs[at.name.get(built.mark)]?.unicodes.some(cp => NUKTA.has(cp)) || [built.base, built.base.split('.')[0], built.mark].some(n => MARK_NAMES.has(n) || p.glyphs[at.name.get(n)]?.unicodes.some(cp => scriptOf(cp) === 'Arab'));
/**
 * The components of a letter from its base and mark.
 * @param {{ base, mark, n, at, stacked, over, also, dx, dy, ref, ink }} built glyph names and places; `also` is a second mark { mark, n, at };
 *   `ink`: placed by accentSpots.js. A mark moved by hand before there was that (dx, dy without ink) is still counted from where it stood then.
 * @returns {{ components, advance }|null}
 */
export const layoutBuilt = (p, built, at = index(p)) => {
  const b = at.name.get(built.base); if (b === undefined || !inked(p, b)) return null;
  const part = (glyph, dx = 0, dy = 0) => ({ glyph, a: 1, b: 0, c: 0, d: 1, dx: r(dx), dy: r(dy) });
  const advance = p.glyphs[b].advance; const base = [part(b)];
  if (!built.n || !built.mark) return { components: base, advance };
  if (built.also) {
    const one = layoutBuilt(p, { ...built, also: null }, at); const two = one && layoutBuilt(p, { ...built, ...built.also, also: null, stacked: false }, at);
    return two && { ...one, components: [...one.components, ...two.components.slice(1)] };
  }
  const m = at.name.get(built.mark); if (m === undefined || !inked(p, m)) return null;
  const cs = resolveContours(p, b); const bb = exactBounds(cs); const mb = inkBounds(p, m); const nx = built.dx || 0; const ny = built.dy || 0;
  if (built.at === 'side') return { components: [...base, part(m, advance + nx, ny)], advance: advance + p.glyphs[m].advance + nx };
  // a stroke drawn over the shape itself keeps its place on it, from the shape's top left
  if (built.at === 'on') { const o = built.ref ? inkBounds(p, at.name.get(built.ref) ?? b) : bb; return { components: [...base, part(m, bb.xMin - (o || bb).xMin + nx, bb.yMax - (o || bb).yMax + ny)], advance }; }
  const old = ((nx || ny) && !built.ink) || inBowl(p, built, at);
  if (built.n === 1 && built.at !== 'in' && !(old && OLD_PLACES.has(built.at))) {
    const s = spotFor(p, { whole: cs, letter: letterOf(p, b, cs, at.cp), advance, mark: resolveContours(p, m), at: built.at });
    return s && { components: [part(b, s.by), part(m, s.dx + nx, s.dy + ny)], advance: s.advance };
  }
  const w = mb.xMax - mb.xMin; const h = mb.yMax - mb.yMin; const style = markStyle(p);
  const clear = p.upm * 0.1 * style.gap; const lap = p.upm * 0.01; const at0 = (x, y) => part(m, x + nx - (mb.xMin + mb.xMax) / 2, y + ny - (mb.yMin + mb.yMax) / 2);
  const across = (y) => lineHits(cs, { x: -1e4, y: y + 0.17 }, { x: 1e4, y: y + 0.17 }).map(q => q.x);
  if (built.at === 'horn') return { components: [...base, at0(bb.xMax + w * 0.2, bb.yMax)], advance };
  if (built.at === 'foot') { // hangs from the right foot
    const xs = across(bb.yMin + (bb.yMax - bb.yMin) * 0.04); const right = xs.length ? Math.max(...xs) : bb.xMax; const low = crossings(cs, right - Math.min(w, right - bb.xMin) * 0.3)[0] ?? bb.yMin;
    return { components: [...base, at0(right - w / 2, low + lap - h / 2)], advance };
  }
  if (built.at === 'touch') { const x = (bb.xMin + bb.xMax) / 2; return { components: [...base, at0(x, (crossings(cs, x)[0] ?? bb.yMin) + lap - h / 2)], advance }; }
  const spots = cluster(built.n, w, h, w * style.between, built.at, built.stacked);
  const half = Math.max(...spots.map(s => Math.abs(s[0]))) + w / 2; const tall = Math.max(...spots.map(s => Math.abs(s[1]))) + h / 2;
  // over the head of the letter, or the middle of a bowl
  let cx = (bb.xMin + bb.xMax) / 2;
  if (built.over === 'head') { const line = bb.yMax - (bb.yMax - bb.yMin) * 0.25; const xs = lineHits(cs, { x: -1e4, y: line + 0.17 }, { x: 1e4, y: line + 0.17 }).map(q => q.x); if (xs.length) cx = (Math.min(...xs) + Math.max(...xs)) / 2; }
  const ys = !old ? [] : [-1, -0.5, 0, 0.5, 1].map(k => crossings(cs, cx + k * half * 0.98)).filter(l => l.length);
  let cy;
  if (built.at === 'above') cy = (ys.length ? Math.max(...ys.map(l => l[l.length - 1])) : bb.yMax) + clear + tall;
  else if (built.at === 'below') cy = (ys.length ? Math.min(...ys.map(l => l[0])) : bb.yMin) - clear - tall;
  else { // inside: the widest opening over the middle
    const l = crossings(cs, cx); let best = null; for (let i = 1; i + 1 < l.length; i += 2) if (!best || l[i + 1] - l[i] > best[1] - best[0]) best = [l[i], l[i + 1]];
    // or under a roof with nothing below it (dalet)
    if (!(best && best[1] - best[0] > tall * 2) && l.length && l[0] - bb.yMin > tall * 2) best = [bb.yMin, l[0]];
    cy = best && best[1] - best[0] > tall * 2 ? (best[0] + best[1]) / 2 : bb.yMin - clear - tall;
  }
  const mx = (mb.xMin + mb.xMax) / 2; const my = (mb.yMin + mb.yMax) / 2;
  return { components: [...base, ...spots.map(([x, y]) => part(m, cx + x + nx - mx, cy + y + ny - my))], advance };
};

/**
 * What a letter has of its own, kept in meta.built: the marks' places (dx, dy), and its room: how far all of it stands to the
 * right of where it would (`shift`), and how much wider it is (`wider`). In a Bold or Italic made from a font, `off` is how far each
 * mark is from where it would be put there. All that is made again keeps it.
 */
const ownKept = ({ dx, dy, shift, wider, off }) => ({ ...(dx ? { dx } : {}), ...(dy ? { dy } : {}), ...(shift ? { shift } : {}), ...(wider ? { wider } : {}), ...(off ? { off } : {}) });
const placeBuilt = (p, built, at) => {
  const lay = layoutBuilt(p, built, at); if (!lay) return null; const { shift = 0, wider = 0 } = built; const off = built.off?.length === lay.components.length - 1 ? built.off : null;
  return { components: shift || off ? lay.components.map((c, i) => { const [x, y] = (i && off?.[i - 1]) || [0, 0]; return { ...c, dx: c.dx + shift + x, dy: c.dy + y }; }) : lay.components, advance: Math.max(0, lay.advance + wider) };
};
const putBuilt = (p, gid, built, at) => {
  const lay = placeBuilt(p, built, at); if (!lay) return null;
  const g = p.glyphs[gid]; return { ...g, contours: [], components: lay.components, advance: lay.advance, edited: true, instructions: null, vars: null, meta: { ...(g.meta || {}), built: { ...built } } }; // (a new one each time: followBuilt tells a move by hand from this)
};
const own = (p, g) => !!g.contours?.length || (!!g.components?.length && !g.meta?.built && !(g.components.length === 1 && g.components.every(c => c.a === 1 && c.d === 1 && !c.dx && !c.dy))); // a plain copy of its letter is only a placeholder

/**
 * Put letters together from their shapes and marks, in every joining form. Letters drawn by hand
 * stay as they are unless `redo` (true, or a set of the glyph names to make again); what is not
 * drawn yet is reported in `waits`.
 * @returns {{ project, built: number, kept: string[], waits: string[] }}
 */
export const buildLetters = (p, cps, { forms = true, redo = false } = {}) => {
  let q = p; const have = index(p).cp; const how = new Map();
  // a letter made from another made letter (ế from ê) comes after it, and brings it along when it is empty
  const want = (cp, asked) => { const h = recipeOf(cp); if (!h || how.has(cp) || (!asked && (h.base === cp || inked(p, have.get(cp))))) return; if (h.base !== cp) want(h.base, cps.includes(h.base)); how.set(cp, h); };
  cps.forEach(cp => want(cp, true));
  const add = (cp) => { if (!index(q).cp.has(cp)) q = addNamed(q, { name: uniName(cp), unicodes: [cp], advance: r(p.upm * 0.6) }).project; };
  const shapes = new Set(); how.forEach((h, cp) => { add(cp); shapes.add(h.base); if (h.shape && NARROW[h.shape] && joiningType(cp) === 'D') shapes.add(SHAPES[NARROW[h.shape]]); });
  shapes.forEach(add);
  const keys = new Set(); how.forEach((h) => { if (h.mark) keys.add(h.mark); if (h.narrow) keys.add(h.narrow.mark); if (h.also) keys.add(h.also.mark); }); keys.forEach((k) => { q = ensureMark(q, k).project; });
  if (forms) { const join = [...how.keys(), ...shapes].filter(cp => joiningType(cp) !== 'U'); if (join.length) q = makeJoiningForms(q, join).project; }
  const at = index(q); let built = 0; const grown = q !== p; q = { ...q, glyphs: q.glyphs.slice() }; const kept = []; const waits = new Set();
  how.forEach((h, cp) => {
    const letter = q.glyphs[at.cp.get(cp)].name;
    ['', ...(forms ? formsOf(cp) : [])].forEach((form) => {
      const gid = at.name.get(form ? `${letter}.${form}` : letter); if (gid === undefined) return;
      const slim = form === 'init' || form === 'medi'; const shape = slim && NARROW[h.shape] ? SHAPES[NARROW[h.shape]] : h.base; const use = slim && h.narrow ? { ...h, ...h.narrow } : h;
      const base = q.glyphs[at.cp.get(shape)].name; const baseName = form ? `${base}.${form}` : base;
      if (baseName === q.glyphs[gid].name) return; // the shape itself
      if (own(q, q.glyphs[gid]) && !(redo === true || (redo && redo.has(q.glyphs[gid].name)))) { kept.push(q.glyphs[gid].name); return; }
      const mark = use.n ? findMark(at, use) : undefined; const was = q.glyphs[gid].meta?.built;
      const second = use.also && { ...use.also, mark: MARKS[use.also.mark].name };
      const plan = { base: at.name.has(baseName) ? baseName : base, ...(use.n ? { mark: mark === undefined ? null : q.glyphs[mark].name, n: use.n } : {}), at: use.at, ...(use.stacked ? { stacked: use.stacked } : {}), ...(second ? { also: second } : {}), ...(h.shape && !['beh', 'noon', 'yeh'].includes(h.shape) ? { over: 'head' } : {}), ...(use.at === 'on' ? { ref: base } : {}), ...(was && was.at === use.at ? ownKept(was) : {}), ...(h.shape || (was && was.at === use.at && !was.ink && (was.dx || was.dy)) ? {} : { ink: true }) };
      if (!inked(q, at.name.get(plan.base))) { waits.add(String.fromCodePoint(shape)); return; }
      if (use.n && !inked(q, mark)) { waits.add(markLabel(use)); return; }
      const g = putBuilt(q, gid, plan, at); if (g) { q.glyphs[gid] = g; built++; } // at once, for the letters made from this one
    });
  });
  return { project: built || grown ? q : p, built, kept, waits: [...waits] };
};

/** The places where only one mark goes. */
export const ONE_MARK = ['side', 'corner', 'on'];
/** Any letter from any two glyphs: `to` and `base` are characters or glyph names. For shapes no table knows. A letter drawn by hand is only replaced with `redo` (`drawn` says so). */
export const buildOwn = (p, { to, base, mark, n = 1, at: where = 'above', redo = false }) => {
  let q = p; let at = index(q); const find = (t) => at.name.get(t) ?? ([...t].length === 1 ? at.cp.get(t.codePointAt(0)) : undefined);
  const b = find(base); const m = find(mark); if (b === undefined || m === undefined) return { project: p, error: `Not in the font: ${b === undefined ? base : mark}` };
  if (find(to) === undefined) { const made = addNamed(q, [...to].length === 1 ? { name: uniName(to.codePointAt(0)), unicodes: [to.codePointAt(0)] } : { name: to.replace(/[^A-Za-z0-9._]/g, '') || 'letter' }); q = made.project; at = index(q); at.name.set(to, made.gid); }
  const gid = find(to); if (madeFrom(q, b, gid) || madeFrom(q, m, gid)) return { project: p, error: 'A letter can’t be built from itself.' };
  if (own(q, q.glyphs[gid]) && !redo) return { project: p, drawn: true, error: `${to} is drawn by hand.` };
  const g = putBuilt(q, gid, { base: q.glyphs[b].name, mark: q.glyphs[m].name, n: ONE_MARK.includes(where) ? 1 : n, at: where, ink: true }, at);
  return g ? { project: replaceGlyphs(q, new Map([[gid, g]])), gid } : { project: p, error: 'Draw both parts first.' };
};

/** Move the marks of a letter by hand; `all` moves them on every letter with marks on the same side of the same shape. */
export const nudgeMarks = (p, gid, dx, dy, { all = false } = {}) => {
  const me = p.glyphs[gid]?.meta?.built; if (!me) return p;
  const at = index(p); const changes = new Map();
  p.glyphs.forEach((g, i) => { const b = g.meta?.built; if (!b || g.removed || !(i === gid || (all && b.base === me.base && b.at === me.at))) return; const n = putBuilt(p, i, { ...b, dx: r(dx) || undefined, dy: r(dy) || undefined }, at); if (n) changes.set(i, n); });
  return changes.size ? replaceGlyphs(p, changes) : p;
};
/** How far marks stand off the letters, and from each other, in the whole font. */
export const setMarkStyle = (p, patch) => rebuild(setSource(p, { settings: { ...sourceOf(p).settings, marks: { ...markStyle(p), ...patch } } }), () => true, p);

/** The room a letter has of its own ({ shift, wider }): what is kept of it, or in projects from before that was kept, what it stands off its parts' places. */
const roomOf = (p, gid, at) => {
  const g = p.glyphs[gid]; const b = g?.meta?.built; const none = { shift: 0, wider: 0 }; if (!b || g.contours?.length || !g.components?.length) return none;
  if (b.shift || b.wider) return { shift: b.shift || 0, wider: b.wider || 0 };
  const lay = placeBuilt(p, b, at); const parts = lay?.components; if (parts?.length !== g.components.length) return none; const shift = g.components[0].dx - parts[0].dx;
  return g.components.every((c, i) => c.glyph === parts[i].glyph && c.dx === parts[i].dx + shift && c.dy === parts[i].dy) ? { shift, wider: g.advance - lay.advance } : none;
};
/** A font made from another in one go: its built letters stand as they are now, and from there they follow their parts. */
export const settleBuilt = (p) => {
  if (!p.glyphs.some(g => g.meta?.built && !g.removed)) return p; const at = index(p); let glyphs = null;
  p.glyphs.forEach((g, i) => {
    const b = g.meta?.built; if (!b || g.removed || g.contours?.length || !g.components?.length) return; const lay = layoutBuilt(p, b, at); if (lay?.components.length !== g.components.length || g.components.some((c, k) => c.glyph !== lay.components[k].glyph)) return;
    const shift = g.components[0].dx - lay.components[0].dx; const wider = g.advance - lay.advance; const off = g.components.slice(1).map((c, k) => [c.dx - lay.components[k + 1].dx - shift, c.dy - lay.components[k + 1].dy]);
    glyphs ||= p.glyphs.slice(); glyphs[i] = { ...g, meta: { ...g.meta, built: { ...b, shift: shift || undefined, wider: wider || undefined, off: off.some(([x, y]) => x || y) ? off : undefined } } };
  });
  return glyphs ? { ...p, glyphs } : p;
};
/** The font with letters made again. `was`: as it was before the change. */
const rebuild = (p, which, was) => {
  const at = index(p); let then = null; const q = { ...p, glyphs: p.glyphs.slice() }; const seen = new Set(); let changed = false;
  const redo = (i) => { // the letter it is made from first: its marks go on what that has become
    const g = q.glyphs[i]; const b = g?.meta?.built; if (!b || seen.has(i) || g.removed || g.contours?.length || !which(b)) return;
    seen.add(i); redo(at.name.get(b.base)); redo(at.name.get(b.mark));
    const room = b.shift || b.wider || was.glyphs[i]?.meta?.built !== b ? b : roomOf(was, i, then ||= index(was));
    const n = putBuilt(q, i, room !== b && (room.shift || room.wider) ? { ...b, shift: room.shift || undefined, wider: room.wider || undefined } : b, at); if (n && (n.advance !== g.advance || JSON.stringify(n.components) !== JSON.stringify(g.components))) { q.glyphs[i] = n; changed = true; }
  };
  p.glyphs.forEach((_, i) => redo(i));
  return changed ? q : p;
};
/**
 * How a built letter whose parts were changed by hand is made from now on: marks that were all moved
 * by the same amount keep that as their place; anything else (a part added, turned, taken away)
 * leaves the letter on its own (null). The letter moved as a whole is no change of its marks.
 * `room`: what it stands off the places its parts give it, from now on.
 */
const withRoom = (built, had, shift, wider) => ((built.shift || 0) === shift && (built.wider || 0) === wider && !((had.shift || had.wider) && !(built.shift || built.wider)) ? built : { ...built, shift: shift || undefined, wider: wider || undefined });
const partsMoved = (was, now, built) => {
  const same = was.length === now.length && now.length > 0 && now.every((c, i) => { const o = was[i]; return c.glyph === o.glyph && c.a === o.a && c.b === o.b && c.c === o.c && c.d === o.d; }); if (!same) return null;
  const by = now.map((c, i) => [c.dx - was[i].dx, c.dy - was[i].dy]); const [bx, by0] = by[0]; const marks = by.slice(1).map(([x, y]) => [x - bx, y - by0]); if (!marks.length) return built;
  const [x, y] = marks[0]; if (marks.some(m => m[0] !== x || m[1] !== y)) return null;
  return x || y ? { ...built, dx: r((built.dx || 0) + x) || undefined, dy: r((built.dy || 0) + y) || undefined } : built;
};
/** Whether the sides of a letter were set in the same step as those of its parts, and it did not only go along with its base (as setSpacing takes it). */
const spacedToo = (prev, next, was, g) => {
  const box = (p, i) => inkBounds(p, i); const by = g.components.map(({ glyph: i }) => { if (prev.glyphs[i] === next.glyphs[i]) return 0; const a = box(prev, i); const b = box(next, i); return a && b && Math.abs(b.xMax - b.xMin - a.xMax + a.xMin) < 0.01 && Math.abs(a.yMin - b.yMin) < 0.01 && Math.abs(a.yMax - b.yMax) < 0.01 ? r(b.xMin - a.xMin) : null; });
  if (by.includes(null) || was.components.length !== g.components.length) return false;
  const [d] = by; const i = g.components[0].glyph; const wide = prev.glyphs[i].advance;
  return g.advance !== (was.advance === wide ? next.glyphs[i].advance : was.advance + d) || g.components.some((c, k) => c.dx !== was.components[k].dx + (k ? d : 0));
};
/** After a change: letters whose shape or mark was redrawn get their marks set again; one redrawn by hand is on its own, and marks moved by hand stay where they were put, as do side bearings set by hand. */
export const followBuilt = (prev, next) => {
  if (!prev || prev.glyphs === next.glyphs || !next.glyphs.some(g => g.meta?.built && !g.removed)) return next;
  const changed = new Set(); let loose = null; const byHand = [];
  next.glyphs.forEach((g, i) => {
    const was = prev.glyphs[i]; if (was === g) return;
    if (!was || was.contours !== g.contours || was.components !== g.components || was.advance !== g.advance) changed.add(g.name);
    const free = () => { const { built: _b, ...meta } = g.meta; return { ...g, meta: Object.keys(meta).length ? meta : undefined }; };
    if (g.meta?.built && g.contours?.length) (loose = loose || new Map()).set(i, free());
    else if (g.meta?.built && was?.meta?.built === g.meta.built && (was.components !== g.components || was.advance !== g.advance) && !g.removed) byHand.push([i, was, g, free]);
  });
  // (a change to the whole font moves the parts too: then the marks are only set again)
  const [then, now] = byHand.length ? [index(prev), index(next)] : [];
  byHand.forEach(([i, was, g, free]) => {
    if (next.glyphs.length < prev.glyphs.length || !was.components?.length || !g.components?.length) return;
    const had = roomOf(prev, i, then); let built;
    if (g.components.some(c => changed.has(next.glyphs[c.glyph]?.name))) {
      if (!had.shift && !had.wider && !spacedToo(prev, next, was, g)) return; const lay = layoutBuilt(next, g.meta.built, now); if (!lay) return;
      built = withRoom(g.meta.built, had, g.components[0].dx - lay.components[0].dx, g.advance - lay.advance);
    } else {
      built = partsMoved(was.components, g.components, g.meta.built);
      built &&= withRoom(built, had, had.shift + g.components[0].dx - was.components[0].dx, had.wider + g.advance - was.advance);
    }
    if (built !== g.meta.built) (loose = loose || new Map()).set(i, built ? { ...g, meta: { ...g.meta, built } } : free());
  });
  let q = loose ? replaceGlyphs(next, loose) : next;
  if (!changed.size) return q;
  for (let i = 0, more = true; more && i < 6; i++) { more = false; q.glyphs.forEach((g) => { if (!changed.has(g.name) && g.components?.some(c => changed.has(q.glyphs[c.glyph]?.name))) { changed.add(g.name); more = true; } }); }
  return rebuild(q, b => changed.has(b.base) || changed.has(b.mark) || changed.has(b.ref) || changed.has(b.also?.mark), prev);
};

// ---------------------------------------------------------------------------
// Taking a drawn letter apart
// ---------------------------------------------------------------------------

/** Contours in groups that touch: those that cross, and those that lie in another's ink (a hole lies in its shape, a dot in the hole does not). */
const touching = (contours) => {
  const lines = contours.map(asLines); const boxes = contours.map(c => boundsOfContours([c])); const area = contours.map(signedArea); const of = contours.map((_, i) => i);
  const apart = (a, b) => a.xMin > b.xMax || b.xMin > a.xMax || a.yMin > b.yMax || b.yMin > a.yMax;
  const side = (a, b, p) => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
  const cross = (A, B) => A.some((a, i) => { const b = A[(i + 1) % A.length]; return B.some((c, j) => { const d = B[(j + 1) % B.length]; return side(a, b, c) * side(a, b, d) <= 0 && side(c, d, a) * side(c, d, b) <= 0 && !apart(boundsOfContours([[a, b]]), boundsOfContours([[c, d]])); }); });
  const holds = (k, i) => pointInPolygon(lines[i][0].x, lines[i][0].y, lines[k]);
  const hole = contours.map((_, i) => contours.some((__, k) => k !== i && area[k] * area[i] < 0 && Math.abs(area[k]) > Math.abs(area[i]) && holds(k, i)));
  const lies = (i, k) => !hole[k] && holds(k, i) && !contours.some((_, h) => h !== i && h !== k && area[h] * area[k] < 0 && Math.abs(area[h]) < Math.abs(area[k]) && holds(h, i) && holds(k, h));
  contours.forEach((_, i) => contours.forEach((__, k) => {
    if (k <= i || of[i] === of[k] || apart(boxes[i], boxes[k]) || !(cross(lines[i], lines[k]) || lies(i, k) || lies(k, i))) return;
    const [to, from] = [of[i], of[k]]; of.forEach((o, x) => { if (o === from) of[x] = to; });
  }));
  return [...new Set(of)].map(o => contours.filter((_, i) => of[i] === o));
};
/**
 * The shape and the dots of a letter that is drawn already: the biggest piece (all contours that
 * touch, with its holes) is the shape, small loose pieces are its marks, each a list of contours.
 * null when it is one piece.
 */
export const splitLetter = (contours) => {
  const parts = touching(contours.filter(c => c.length > 2)); if (parts.length < 2) return null;
  const area = parts.map(cs => Math.abs(cs.reduce((sum, c) => sum + signedArea(c), 0))); const most = Math.max(...area);
  const marks = parts.filter((_, i) => area[i] < most * 0.35);
  return marks.length ? { shape: parts.filter((_, i) => area[i] >= most * 0.35).flat(), marks } : null;
};
/** Fill an undrawn shape (and the dot) from a letter of its family that is drawn. */
export const shapeFromLetter = (p, cp) => {
  const how = recipeOf(cp); const at = index(p); const gid = at.cp.get(cp); if (!how || !inked(p, gid)) return { project: p, done: false };
  const cut = splitLetter(resolveContours(p, gid)); if (!cut) return { project: p, done: false };
  let q = p; let b = at.cp.get(how.base); if (b === undefined) ({ project: q, gid: b } = addNamed(q, { name: uniName(how.base), unicodes: [how.base] }));
  if (inked(q, b)) return { project: p, done: false };
  q = replaceGlyphs(q, new Map([[b, { ...q.glyphs[b], contours: cut.shape, components: [], advance: p.glyphs[gid].advance, edited: true }]]));
  if (how.mark === 'dot' && cut.marks.length === how.n && !inked(p, at.name.get(MARKS.dot.name))) {
    const { project, gid: d } = ensureMark(q, 'dot'); const m = cut.marks[0]; const mb = exactBounds(m); const dx = r(project.glyphs[d].advance / 2 - (mb.xMin + mb.xMax) / 2); const dy = -r((mb.yMin + mb.yMax) / 2);
    q = replaceGlyphs(project, new Map([[d, { ...project.glyphs[d], contours: m.map(c => c.map(pt => ({ ...pt, x: pt.x + dx, y: pt.y + dy }))), components: [] }]]));
  }
  return { project: q, done: true };
};

/** Name of a shape for the page: its character, or U+ when a system font may not have it. */
export const shapeName = (cp) => `${String.fromCodePoint(cp)} U+${hex(cp)}`;
