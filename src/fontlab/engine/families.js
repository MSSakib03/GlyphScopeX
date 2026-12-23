// Letters that share a shape. ب ت ث پ ٹ are one bowl with other dots; á à ä are one a. The shared
// shape and the dot are each drawn once, and the letters are put together from them, in every
// joining form: redraw the bowl or the dot and every letter follows. Where the marks sit is worked
// out from the ink, and can be moved by hand (meta.built keeps how a letter is made).

import { addGlyph, replaceGlyphs } from './edits';
import { resolveContours, inkBounds, hasInk, uniName } from './project';
import { sourceOf, setSource } from './source';
import { lineHits } from './contourOps';
import { exactBounds, signedArea } from './outline';
import { formsOf, joiningType, makeJoiningForms } from './joining';
import { scriptOf } from './scripts';
import { strokeWeight } from './conjunctBuilder';

const r = Math.round;
const hex = (cp) => cp.toString(16).toUpperCase().padStart(4, '0');

/** Arabic, Persian, Urdu, Pashto and Sindhi: the shapes that letters share, each a character of its own. */
const SHAPES = {
  beh: 0x066E, noon: 0x06BA, yeh: 0x0649, hah: 0x062D, dal: 0x062F, reh: 0x0631, seen: 0x0633, sad: 0x0635, tah: 0x0637,
  ain: 0x0639, feh: 0x06A1, qaf: 0x066F, kaf: 0x06A9, alef: 0x0627, waw: 0x0648, heh: 0x0647, goal: 0x06C1, barree: 0x06D2,
};
/** The first and middle forms of these are written with another shape. */
const NARROW = { noon: 'beh', yeh: 'beh', qaf: 'feh' };
/** letter → [shape, mark, how many, where] and, when its first and middle forms differ, [mark, how many, where] */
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
  0x0624: ['waw', 'hamza', 1, 'above'], 0x0629: ['heh', 'dot', 2, 'above'], 0x06C0: ['heh', 'hamza', 1, 'above'], 0x06C2: ['goal', 'hamza', 1, 'above'], 0x06C3: ['goal', 'dot', 2, 'above'], 0x06D3: ['barree', 'hamza', 1, 'above'],
};
/** The marks: each one glyph, drawn once. `from` is the letter a missing mark can start from, small. */
export const MARKS = {
  dot: { name: 'dot.nuqta', label: 'Dot (nuqta)', char: '◆' }, tah: { name: 'smalltah.mark', label: 'Small tah', char: 'ط', from: 0x0637, size: 0.42 },
  hamza: { cp: 0x0654, label: 'Hamza', char: 'ء', from: 0x0621, size: 0.6 }, hamzabelow: { cp: 0x0655, label: 'Hamza below', char: 'ء', from: 0x0621, size: 0.6 },
  madda: { cp: 0x0653, label: 'Madda', char: '~' }, bar: { name: 'gafbar.mark', label: 'Stroke of گ', char: '⟋' },
};
/** Letters built by setting a sign beside another letter, and those Unicode does not take apart. */
const BESIDE = {
  0x0986: [0x0985, 0x09BE, 'side'], 0x09B0: [0x09AC, 0x09BC, 'below'],
  0x0906: [0x0905, 0x093E, 'side'], 0x0913: [0x0905, 0x094B, 'side'], 0x0914: [0x0905, 0x094C, 'side'], 0x0911: [0x0905, 0x0949, 'side'],
  0x0A86: [0x0A85, 0x0ABE, 'side'], 0x0A93: [0x0A85, 0x0ACB, 'side'], 0x0A94: [0x0A85, 0x0ACC, 'side'], 0x0A91: [0x0A85, 0x0AC9, 'side'],
  0x0A06: [0x0A05, 0x0A3E, 'side'], 0x0B06: [0x0B05, 0x0B3E, 'side'],
};
const NUKTA = new Set([0x093C, 0x09BC, 0x0A3C, 0x0ABC, 0x0B3C]);
const BELOW = (cp) => NUKTA.has(cp) || (cp >= 0x316 && cp <= 0x319) || (cp >= 0x31C && cp <= 0x320) || (cp >= 0x323 && cp <= 0x333) || cp === 0x327 || cp === 0x328 || cp === 0x345 || cp === 0x0655 || (cp >= 0x05B0 && cp <= 0x05B8) || cp === 0x05BB;
const SPACING = { 0x300: 0x60, 0x301: 0xB4, 0x302: 0x2C6, 0x303: 0x2DC, 0x304: 0xAF, 0x306: 0x2D8, 0x307: 0x2D9, 0x308: 0xA8, 0x30A: 0x2DA, 0x30B: 0x2DD, 0x30C: 0x2C7, 0x327: 0xB8, 0x328: 0x2DB, 0x3099: 0x309B, 0x309A: 0x309C };

const index = (p) => { const name = new Map(); const cp = new Map(); p.glyphs.forEach((g, i) => { if (g.removed) return; if (!name.has(g.name)) name.set(g.name, i); g.unicodes.forEach(c => { if (!cp.has(c)) cp.set(c, i); }); }); return { name, cp }; };
const inked = (p, gid) => gid !== undefined && hasInk(p, p.glyphs[gid]);

/** How a character is put together: { base, mark, n, at } in characters, or null for one that is a shape of its own. */
export const recipeOf = (cp) => {
  const a = LETTERS[cp];
  if (a) return { shape: a[0], base: SHAPES[a[0]], mark: a[1], n: a[2], at: a[3], stacked: !!a[5], narrow: a[4] ? { mark: a[4][0], n: a[4][1], at: a[4][2] } : null };
  if (BESIDE[cp]) return { base: BESIDE[cp][0], markCp: BESIDE[cp][1], n: 1, at: BESIDE[cp][2] };
  const parts = [...String.fromCodePoint(cp).normalize('NFD')];
  if (parts.length < 2 || !/\p{L}/u.test(parts[0]) || (cp >= 0xAC00 && cp <= 0xD7A3)) return null;
  const rest = [...parts.slice(0, -1).join('').normalize('NFC')]; const mark = parts[parts.length - 1].codePointAt(0);
  if (rest.length !== 1 || !/\p{M}/u.test(parts[parts.length - 1])) return null;
  return { base: rest[0].codePointAt(0), markCp: mark, n: 1, at: mark === 0x3099 || mark === 0x309A ? 'corner' : BELOW(mark) ? 'below' : 'above' };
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

/** A dot: a diamond as a pen makes it, a round or a square one. `size` is its height. */
export const dotShape = (shape, size) => {
  const h = r(size / 2); const pt = (x, y, on = true) => ({ x: r(x), y: r(y), on });
  if (shape === 'square') return [[pt(-h, -h), pt(-h, h), pt(h, h), pt(h, -h)]];
  if (shape === 'round') { const k = h * 0.4142; return [[pt(0, h), pt(k, h, false), pt(h * 0.7071, h * 0.7071), pt(h, k, false), pt(h, 0), pt(h, -k, false), pt(h * 0.7071, -h * 0.7071), pt(k, -h, false), pt(0, -h), pt(-k, -h, false), pt(-h * 0.7071, -h * 0.7071), pt(-h, -k, false), pt(-h, 0), pt(-h, k, false), pt(-h * 0.7071, h * 0.7071), pt(-k, h, false)]]; }
  return [[pt(0, h), pt(h, 0), pt(0, -h), pt(-h, 0)]];
};
export const markStyle = (p) => ({ gap: 0.5, between: 0.15, ...(sourceOf(p).settings?.marks || {}) });
/** About how heavy the font's strokes are, for a dot to go with them. */
const penOf = (p) => { const w = p.glyphs.filter(g => !g.removed && g.contours?.length && g.unicodes.some(cp => scriptOf(cp) === 'Arab' && /\p{L}/u.test(String.fromCodePoint(cp)))).slice(0, 12).map(g => strokeWeight(g.contours)).sort((a, b) => a - b); return w[w.length >> 1] || p.upm * 0.08; };

/** The glyph of a mark, made when the font has none. A new dot is drawn, a small tah or hamza starts from its letter. */
export const ensureMark = (p, key) => {
  const m = MARKS[key]; const at = index(p); let gid = m.name ? at.name.get(m.name) : at.cp.get(m.cp); let q = p;
  if (gid === undefined) { q = addGlyph(p, { name: m.name || uniName(m.cp), unicodes: m.cp ? [m.cp] : [], advance: m.cp ? 0 : r(p.upm * 0.3) }); gid = q.glyphs.length - 1; }
  if (inked(q, gid)) return { project: q, gid };
  let fresh = null;
  if (key === 'dot') { const size = Math.max(p.upm * 0.07, penOf(p) * 1.35); fresh = { contours: dotShape('diamond', size).map(c => c.map(pt => ({ ...pt, x: pt.x + r(p.upm * 0.15) }))), components: [] }; }
  const from = m.from ? at.cp.get(m.from) : undefined;
  if (inked(p, from)) { const b = inkBounds(p, from); fresh = { contours: [], components: [{ glyph: from, a: m.size, b: 0, c: 0, d: m.size, dx: r(-((b.xMin + b.xMax) / 2) * m.size + (m.cp ? 0 : p.upm * 0.15)), dy: 0 }] }; }
  return fresh ? { project: replaceGlyphs(q, new Map([[gid, { ...q.glyphs[gid], ...fresh, edited: true }]])), gid } : { project: q, gid };
};
/** Draw the dot again in another shape or size; every letter follows. */
export const setDot = (p, { shape, size }) => { const { project, gid } = ensureMark(p, 'dot'); const g = project.glyphs[gid]; return replaceGlyphs(project, new Map([[gid, { ...g, contours: dotShape(shape, size).map(c => c.map(pt => ({ ...pt, x: pt.x + r(g.advance / 2) }))), components: [], edited: true }]])); };

// ---------------------------------------------------------------------------
// Where the marks go
// ---------------------------------------------------------------------------

/** Heights at which the ink over a place begins and ends, lowest first. */
const crossings = (contours, x) => lineHits(contours, { x: x + 0.17, y: -1e4 }, { x: x + 0.17, y: 1e4 }).map(h => h.y).sort((a, b) => a - b);

/** Centres of n marks of size w × h, about (0, 0). Three make a triangle that points away from the letter. */
const cluster = (n, w, h, gap, at, stacked) => {
  const s = (w + gap) / 2; const v = (h + gap) / 2; const away = at === 'above' ? 1 : -1;
  if (n === 2) return stacked ? [[0, v], [0, -v]] : [[-s, 0], [s, 0]];
  if (n === 3) return [[-s, -v * away], [s, -v * away], [0, v * away]];
  if (n === 4) return [[-s, v], [s, v], [-s, -v], [s, -v]];
  return [[0, 0]];
};

/**
 * The components of a letter from its base and mark.
 * @param {{ base, mark, n, at, stacked, over, dx, dy, ref }} built glyph names and places
 * @returns {{ components, advance }|null}
 */
export const layoutBuilt = (p, built, at = index(p)) => {
  const b = at.name.get(built.base); if (b === undefined || !inked(p, b)) return null;
  const part = (glyph, dx = 0, dy = 0) => ({ glyph, a: 1, b: 0, c: 0, d: 1, dx: r(dx), dy: r(dy) });
  const advance = p.glyphs[b].advance; const base = [part(b)];
  if (!built.n || !built.mark) return { components: base, advance };
  const m = at.name.get(built.mark); if (m === undefined || !inked(p, m)) return null;
  const cs = resolveContours(p, b); const bb = exactBounds(cs); const mb = inkBounds(p, m); const nx = built.dx || 0; const ny = built.dy || 0;
  if (built.at === 'side') return { components: [...base, part(m, advance + nx, ny)], advance: advance + p.glyphs[m].advance + nx };
  // a stroke drawn over the shape itself keeps its place on it, from the shape's top left
  if (built.at === 'on') { const o = built.ref ? inkBounds(p, at.name.get(built.ref) ?? b) : bb; return { components: [...base, part(m, bb.xMin - (o || bb).xMin + nx, bb.yMax - (o || bb).yMax + ny)], advance }; }
  const w = mb.xMax - mb.xMin; const h = mb.yMax - mb.yMin; const style = markStyle(p);
  if (built.at === 'corner') return { components: [...base, part(m, advance - p.upm * 0.03 - mb.xMax + nx, Math.max(bb.yMax, p.upm * 0.8) - mb.yMax + ny)], advance };
  const spots = cluster(built.n, w, h, w * style.between, built.at, built.stacked);
  const half = Math.max(...spots.map(s => Math.abs(s[0]))) + w / 2; const tall = Math.max(...spots.map(s => Math.abs(s[1]))) + h / 2;
  // over the head of the letter, or the middle of a bowl
  let cx = (bb.xMin + bb.xMax) / 2;
  if (built.over === 'head') { const line = bb.yMax - (bb.yMax - bb.yMin) * 0.25; const xs = lineHits(cs, { x: -1e4, y: line + 0.17 }, { x: 1e4, y: line + 0.17 }).map(q => q.x); if (xs.length) cx = (Math.min(...xs) + Math.max(...xs)) / 2; }
  const ys = [-1, -0.5, 0, 0.5, 1].map(k => crossings(cs, cx + k * half * 0.98)).filter(l => l.length);
  const clear = p.upm * 0.1 * style.gap;
  let cy;
  if (built.at === 'above') cy = (ys.length ? Math.max(...ys.map(l => l[l.length - 1])) : bb.yMax) + clear + tall;
  else if (built.at === 'below') cy = (ys.length ? Math.min(...ys.map(l => l[0])) : bb.yMin) - clear - tall;
  else { // inside: the widest opening over the middle
    const l = crossings(cs, cx); let best = null; for (let i = 1; i + 1 < l.length; i += 2) if (!best || l[i + 1] - l[i] > best[1] - best[0]) best = [l[i], l[i + 1]];
    cy = best && best[1] - best[0] > tall * 2 ? (best[0] + best[1]) / 2 : bb.yMin - clear - tall;
  }
  const mx = (mb.xMin + mb.xMax) / 2; const my = (mb.yMin + mb.yMax) / 2;
  return { components: [...base, ...spots.map(([x, y]) => part(m, cx + x + nx - mx, cy + y + ny - my))], advance };
};

const putBuilt = (p, gid, built, at) => {
  const lay = layoutBuilt(p, built, at); if (!lay) return null;
  const g = p.glyphs[gid]; return { ...g, contours: [], components: lay.components, advance: lay.advance, edited: true, instructions: null, vars: null, meta: { ...(g.meta || {}), built } };
};
const own = (p, g) => !!g.contours?.length || (!!g.components?.length && !g.meta?.built && !g.components.every(c => c.a === 1 && c.d === 1 && !c.dx && !c.dy)); // a plain copy of its letter is only a placeholder

/**
 * Put letters together from their shapes and marks, in every joining form. Letters drawn by hand
 * stay as they are unless `redo`; what is not drawn yet is reported in `waits`.
 * @returns {{ project, built: number, kept: string[], waits: string[] }}
 */
export const buildLetters = (p, cps, { forms = true, redo = false } = {}) => {
  let q = p; const how = new Map(cps.map(cp => [cp, recipeOf(cp)]).filter(([, h]) => h));
  const add = (cp) => { if (!index(q).cp.has(cp)) q = addGlyph(q, { unicodes: [cp], advance: r(p.upm * 0.6) }); };
  const shapes = new Set(); how.forEach((h, cp) => { add(cp); shapes.add(h.base); if (h.shape && NARROW[h.shape] && joiningType(cp) === 'D') shapes.add(SHAPES[NARROW[h.shape]]); });
  shapes.forEach(add);
  const keys = new Set(); how.forEach((h) => { if (h.mark) keys.add(h.mark); if (h.narrow) keys.add(h.narrow.mark); else if (h.shape === 'yeh' && h.mark) keys.add(h.mark); }); keys.forEach((k) => { q = ensureMark(q, k).project; });
  if (forms) { const join = [...how.keys(), ...shapes].filter(cp => joiningType(cp) !== 'U'); if (join.length) q = makeJoiningForms(q, join).project; }
  const at = index(q); const changes = new Map(); const kept = []; const waits = new Set();
  how.forEach((h, cp) => {
    const letter = q.glyphs[at.cp.get(cp)].name;
    ['', ...(forms ? formsOf(cp) : [])].forEach((form) => {
      const gid = at.name.get(form ? `${letter}.${form}` : letter); if (gid === undefined) return;
      const slim = form === 'init' || form === 'medi'; const shape = slim && NARROW[h.shape] ? SHAPES[NARROW[h.shape]] : h.base; const use = slim && h.narrow ? { ...h, ...h.narrow } : h;
      const base = q.glyphs[at.cp.get(shape)].name; const baseName = form ? `${base}.${form}` : base;
      if (baseName === q.glyphs[gid].name) return; // the shape itself
      if (own(q, q.glyphs[gid]) && !redo) { kept.push(q.glyphs[gid].name); return; }
      const mark = use.n ? findMark(at, use) : undefined; const was = q.glyphs[gid].meta?.built;
      const built = { base: at.name.has(baseName) ? baseName : base, ...(use.n ? { mark: mark === undefined ? null : q.glyphs[mark].name, n: use.n } : {}), at: use.at, ...(use.stacked ? { stacked: true } : {}), ...(h.shape && !['beh', 'noon', 'yeh'].includes(h.shape) ? { over: 'head' } : {}), ...(use.at === 'on' ? { ref: base } : {}), ...(was && was.at === use.at ? { ...(was.dx ? { dx: was.dx } : {}), ...(was.dy ? { dy: was.dy } : {}) } : {}) };
      if (!inked(q, at.name.get(built.base))) { waits.add(String.fromCodePoint(shape)); return; }
      if (use.n && !inked(q, mark)) { waits.add(markLabel(use)); return; }
      const g = putBuilt(q, gid, built, at); if (g) changes.set(gid, g);
    });
  });
  return { project: changes.size || q !== p ? replaceGlyphs(q, changes) : p, built: changes.size, kept, waits: [...waits] };
};

/** Any letter from any two glyphs: `to` and `base` are characters or glyph names. For shapes no table knows. */
export const buildOwn = (p, { to, base, mark, n = 1, at: where = 'above' }) => {
  let q = p; let at = index(q); const find = (t) => at.name.get(t) ?? ([...t].length === 1 ? at.cp.get(t.codePointAt(0)) : undefined);
  const b = find(base); const m = find(mark); if (b === undefined || m === undefined) return { project: p, error: `Not in the font: ${b === undefined ? base : mark}` };
  if (find(to) === undefined) { q = addGlyph(q, [...to].length === 1 ? { unicodes: [to.codePointAt(0)] } : { name: to.replace(/[^A-Za-z0-9._]/g, '') || 'letter' }); at = index(q); at.name.set(to, q.glyphs.length - 1); }
  const gid = find(to); if (gid === b || gid === m) return { project: p, error: 'A letter can’t be built from itself.' };
  const g = putBuilt(q, gid, { base: q.glyphs[b].name, mark: q.glyphs[m].name, n, at: where }, at);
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
export const setMarkStyle = (p, patch) => rebuild(setSource(p, { settings: { ...sourceOf(p).settings, marks: { ...markStyle(p), ...patch } } }), () => true);

const rebuild = (p, which) => {
  const at = index(p); const changes = new Map();
  p.glyphs.forEach((g, i) => { const b = g.meta?.built; if (!b || g.removed || g.contours?.length || !which(b)) return; const n = putBuilt(p, i, b, at); if (n && (n.advance !== g.advance || JSON.stringify(n.components) !== JSON.stringify(g.components))) changes.set(i, n); });
  return changes.size ? replaceGlyphs(p, changes) : p;
};
/** After a change: letters whose shape or mark was redrawn get their marks set again; one redrawn by hand is on its own. */
export const followBuilt = (prev, next) => {
  if (!prev || prev.glyphs === next.glyphs || !next.glyphs.some(g => g.meta?.built && !g.removed)) return next;
  const changed = new Set(); let loose = null;
  next.glyphs.forEach((g, i) => {
    const was = prev.glyphs[i]; if (was === g) return;
    if (!was || was.contours !== g.contours || was.components !== g.components || was.advance !== g.advance) changed.add(g.name);
    if (g.meta?.built && g.contours?.length) { loose = loose || new Map(); const { built: _b, ...meta } = g.meta; loose.set(i, { ...g, meta: Object.keys(meta).length ? meta : undefined }); }
  });
  let q = loose ? replaceGlyphs(next, loose) : next;
  if (!changed.size) return q;
  for (let i = 0, more = true; more && i < 6; i++) { more = false; q.glyphs.forEach((g) => { if (!changed.has(g.name) && g.components?.some(c => changed.has(q.glyphs[c.glyph]?.name))) { changed.add(g.name); more = true; } }); }
  return rebuild(q, b => changed.has(b.base) || changed.has(b.mark) || changed.has(b.ref));
};

// ---------------------------------------------------------------------------
// Taking a drawn letter apart
// ---------------------------------------------------------------------------

/**
 * The shape and the dots of a letter that is drawn already: the biggest piece (with its holes) is
 * the shape, small loose pieces are its marks. null when it is one piece.
 */
export const splitLetter = (contours) => {
  const box = contours.map(c => exactBounds([c])); const area = contours.map(c => Math.abs(signedArea(c))); if (contours.length < 2) return null;
  const top = area.indexOf(Math.max(...area)); const inside = (a, b) => a.xMin >= b.xMin && a.xMax <= b.xMax && a.yMin >= b.yMin && a.yMax <= b.yMax;
  const loose = contours.map((_, i) => i).filter(i => i !== top && area[i] < area[top] * 0.35 && !(signedArea(contours[i]) * signedArea(contours[top]) < 0 && inside(box[i], box[top])));
  return loose.length ? { shape: contours.filter((_, i) => !loose.includes(i)), marks: loose.map(i => contours[i]) } : null;
};
/** Fill an undrawn shape (and the dot) from a letter of its family that is drawn. */
export const shapeFromLetter = (p, cp) => {
  const how = recipeOf(cp); const at = index(p); const gid = at.cp.get(cp); if (!how || !inked(p, gid)) return { project: p, done: false };
  const cut = splitLetter(resolveContours(p, gid)); if (!cut) return { project: p, done: false };
  let q = p; let b = at.cp.get(how.base); if (b === undefined) { q = addGlyph(q, { unicodes: [how.base] }); b = q.glyphs.length - 1; }
  if (inked(q, b)) return { project: p, done: false };
  q = replaceGlyphs(q, new Map([[b, { ...q.glyphs[b], contours: cut.shape, components: [], advance: p.glyphs[gid].advance, edited: true }]]));
  if (how.mark === 'dot' && cut.marks.length === how.n && !inked(p, at.name.get(MARKS.dot.name))) {
    const { project, gid: d } = ensureMark(q, 'dot'); const m = cut.marks[0]; const mb = exactBounds([m]); const dx = r(project.glyphs[d].advance / 2 - (mb.xMin + mb.xMax) / 2); const dy = -r((mb.yMin + mb.yMax) / 2);
    q = replaceGlyphs(project, new Map([[d, { ...project.glyphs[d], contours: [m.map(pt => ({ ...pt, x: pt.x + dx, y: pt.y + dy }))], components: [] }]]));
  }
  return { project: q, done: true };
};

/** Name of a shape for the page: its character, or U+ when a system font may not have it. */
export const shapeName = (cp) => `${String.fromCodePoint(cp)} U+${hex(cp)}`;
