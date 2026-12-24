// The line letters hang from (matra, shirorekha) and the signs that reach over a letter.
//
// Headline styles: none, broken between letters, wavy, double, thinner or thicker. The drawing a
// style was made from is kept in `meta.headed`, so another style starts from it, not from the last.
//
// Sign widths: the arch of ি or ী reaches over its letter; a narrow and a wide letter need
// different ones. Several widths of the sign are made and the font picks one by the letter beside it.

import { setOutline, addGlyph } from './edits';
import { setMeta, metaOf } from './source';
import { resolveContours } from './project';
import { combine } from './pathops';
import { exactBounds, correctDirections } from './outline';
import { inkSpans } from './stems';
import { SCRIPT_BY_ID, scriptOf, scriptOfName, isConsonant } from './scripts';
import { drawnInMasters } from './generators';
import { drawnSince, shapeKey } from './variants';

const r = Math.round;
export const LINED = new Set(['Beng', 'Deva', 'Guru']);
const inked = (g) => !g.removed && g.contours?.length;
const median = (l) => { const s = l.slice().sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };
const linedLetter = (g) => g.unicodes.some(cp => LINED.has(scriptOf(cp)) && /\p{L}/u.test(String.fromCodePoint(cp)));

const bandCache = new WeakMap();
// what each letter's outline says about it: most changes leave these letters as they are
const topsOf = new WeakMap();
const letterTops = (g, upm) => {
  const had = topsOf.get(g.contours); if (had && had.advance === g.advance && had.upm === upm) return had.seen;
  const seen = []; for (let k = 1; k < 10; k++) inkSpans(g.contours, 'y', (g.advance * k) / 10).forEach(([a, b]) => { if (b - a < upm * 0.2 && a > upm * 0.2) seen.push([a, b]); });
  topsOf.set(g.contours, { advance: g.advance, upm, seen }); return seen;
};
let lastBand = { upm: 0, tops: [], out: null };
/** Where the headline runs: { lo, hi, thick } from the letters drawn, or null without one. */
export const headlineBand = (p) => {
  if (bandCache.has(p.glyphs)) return bandCache.get(p.glyphs);
  const letters = []; for (const g of p.glyphs) { if (inked(g) && linedLetter(g)) letters.push(g); if (letters.length === 24) break; }
  const tops = letters.map(g => letterTops(g, p.upm)); const same = lastBand.upm === p.upm && lastBand.tops.length === tops.length && tops.every((t, i) => t === lastBand.tops[i]);
  if (same) { bandCache.set(p.glyphs, lastBand.out); return lastBand.out; }
  const seen = tops.flat();
  let out = null;
  if (seen.length) {
    const bins = new Map(); const step = p.upm / 100; seen.forEach(s => { const k = Math.round(s[1] / step); bins.set(k, (bins.get(k) || 0) + 1); });
    const [top, n] = [...bins].map(([k]) => [k, (bins.get(k - 1) || 0) + bins.get(k) + (bins.get(k + 1) || 0)]).sort((a, b) => b[1] - a[1])[0];
    const near = seen.filter(s => Math.abs(s[1] - top * step) <= step * 1.5);
    if (n >= letters.length * 2) { const lo = r(median(near.map(s => s[0]))); const hi = r(median(near.map(s => s[1]))); out = { lo, hi, thick: hi - lo }; }
  }
  lastBand = { upm: p.upm, tops, out }; bandCache.set(p.glyphs, out); return out;
};

const headIn = new WeakMap(); // contours → its headline in the last band asked for
/** The headline of one drawing: where it runs, and the columns where a stroke crosses or meets it. */
export const headlineIn = (contours, band) => {
  if (!band) return null;
  const had = headIn.get(contours); if (had && had.lo === band.lo && had.hi === band.hi) return had.head;
  const head = findHeadline(contours, band); headIn.set(contours, { lo: band.lo, hi: band.hi, head }); return head;
};
const findHeadline = (contours, band) => {
  const b = exactBounds(contours); if (!b) return null;
  const { lo, hi, thick } = band; const mid = (lo + hi) / 2; const step = Math.max(2, thick / 12); const cols = [];
  for (let x = b.xMin + step / 2; x < b.xMax; x += step) {
    const s = inkSpans(contours, 'y', x).find(([a, c]) => a <= mid && c >= mid); if (!s) { cols.push([x, 0]); continue; }
    cols.push([x, s[0] < lo - thick * 0.35 || s[1] > hi + thick * 0.35 ? 2 : 1]);
  }
  const on = cols.filter(c => c[1]); const flat = cols.filter(c => c[1] === 1);
  if (flat.length * step < Math.max(thick * 1.2, (b.xMax - b.xMin) * 0.2)) return null;
  const runs = (want) => { const out = []; cols.forEach(([x, k]) => { if (!want(k)) return; const last = out[out.length - 1]; if (last && x - last[1] < step * 1.6) last[1] = x + step / 2; else out.push([x - step / 2, x + step / 2]); }); return out; };
  return { x0: on[0][0] - step / 2, x1: on[on.length - 1][0] + step / 2, free: runs(k => k === 1), stems: runs(k => k === 2), above: (x) => inkSpans(contours, 'y', x).some(([a, c]) => a <= mid && c > hi + thick * 0.35) };
};

const box = (x0, y0, x1, y1) => [{ x: r(x0), y: r(y0), on: true }, { x: r(x0), y: r(y1), on: true }, { x: r(x1), y: r(y1), on: true }, { x: r(x1), y: r(y0), on: true }];
export const HEADLINE_STYLES = [
  { id: 'plain', name: 'As drawn', about: 'The headline of your drawing.' },
  { id: 'none', name: 'None', about: 'Letters without a headline.' },
  { id: 'broken', name: 'Broken', about: 'A gap after every letter.', amount: ['Gap', 5, 1, 20] },
  { id: 'wavy', name: 'Wavy', about: 'A wave that runs on from letter to letter.', amount: ['Height of the wave', 30, 10, 80] },
  { id: 'double', name: 'Double', about: 'Two thin lines with a gap.', amount: ['Gap', 30, 10, 60] },
  { id: 'weight', name: 'Thinner or thicker', about: 'Only the headline changes its weight.', amount: ['Weight %', 60, 20, 220] },
];

/** One drawing with its headline in another style. Needs PathKit. */
export const restyleHeadline = (contours, advance, band, style, amount) => {
  const h = headlineIn(contours, band); if (!h) return null;
  const { lo, hi, thick } = band; const pad = 3; const free = h.free.map(([a, b]) => [a <= h.x0 + 1 ? a - 40 : a, b >= h.x1 - 1 ? b + 40 : b]);
  const cut = (cs, boxes) => (boxes.length ? combine(cs, boxes, 'difference') : cs);
  const bare = () => cut(contours, free.map(([a, b]) => box(a, lo - pad, b, hi + pad)));
  let out;
  if (style === 'none') out = bare();
  else if (style === 'broken') {
    const gap = (advance * 0 + band.upm * amount) / 200; const spare = (x0, x1) => free.flatMap(([a, b]) => { const s = Math.max(a, x0); const e = Math.min(b, x1); return e > s ? [box(s, lo - pad, e, hi + pad)] : []; });
    out = cut(contours, [...spare(-1e4, gap), ...spare(advance - gap, 1e4)]);
  } else if (style === 'double') { const m = (lo + hi) / 2; const g = (thick * amount) / 200; out = cut(contours, free.map(([a, b]) => box(a, m - g, b, m + g))); }
  else if (style === 'weight') {
    const to = hi - (thick * amount) / 100;
    out = to < lo ? combine(contours, [box(h.x0, to, h.x1, hi)], 'union') : cut(contours, free.map(([a, b]) => box(a, lo - pad, b, to)));
  } else if (style === 'wavy') {
    const mid = (lo + hi) / 2; const amp = (thick * amount) / 100; const t = thick * 0.42; const n = Math.max(1, Math.round(advance / (thick * 4.2)));
    const joinL = h.x0 <= 2; const joinR = h.x1 >= advance - 2; const x0 = joinL ? Math.min(h.x0, 0) : h.x0; const x1 = joinR ? Math.max(h.x1, advance) : h.x1;
    const y = (x) => mid + amp * Math.sin((x / advance) * n * Math.PI * 2); const steps = Math.max(8, Math.ceil(((x1 - x0) / advance) * n * 4)); const dx = (x1 - x0) / steps;
    const slope = (x) => ((amp * n * Math.PI * 2) / advance) * Math.cos((x / advance) * n * Math.PI * 2);
    const edge = (d, from, to) => { const s = []; const dir = Math.sign(to - from); for (let k = 0; k < steps; k++) { const a = from + dir * dx * k; const b = a + dir * dx; s.push({ x: a, y: y(a) + d, on: true }, { x: a + (dir * dx) / 3, y: y(a) + d + (dir * dx * slope(a)) / 3, on: false, cubic: true }, { x: b - (dir * dx) / 3, y: y(b) + d - (dir * dx * slope(b)) / 3, on: false, cubic: true }); } s.push({ x: to, y: y(to) + d, on: true }); return s; };
    const strip = [...edge(t, x0, x1), ...edge(-t, x1, x0)].map(q => ({ ...q, x: r(q.x), y: r(q.y) }));
    // strokes that end in the headline end inside the wave
    const tops = h.stems.filter(([a, b]) => !h.above((a + b) / 2)).map(([a, b]) => box(a - 1, Math.min(y(a), y(b), y((a + b) / 2)), b + 1, hi + pad));
    out = combine(cut(bare(), tops), correctDirections([strip]), 'union');
  } else return null;
  return out?.length ? out : null;
};

/** Whether a glyph can have a headline: by its character, or for a form or conjunct by the letters it is made from. */
const canHang = (byName) => (g) => {
  const lined = (cp) => LINED.has(scriptOf(cp)); if (g.unicodes.length) return g.unicodes.some(lined); if (g.name.startsWith('.')) return false;
  const text = metaOf(g).conjunct?.text; if (text) return [...text].some(c => lined(c.codePointAt(0)));
  const roots = g.name.split('.')[0].split('_').map(n => byName.get(n)).filter(x => x?.unicodes.length); if (roots.length) return roots.some(x => x.unicodes.some(lined));
  const id = scriptOfName(g.name); return !id || LINED.has(id) || (id === 'Latn' && !/^[A-Za-z]([._]|$)/.test(g.name)); // (a plain name, "kassa", reads as Latin; "a.ss01" is Latin)
};
const bareOf = new WeakMap(); // glyph → its drawing before the style
/** The drawing a glyph's headline style was made from, where the glyph stands now, or null: it has no style, or was drawn on since. */
export const headedBase = (g) => {
  const m = metaOf(g).headed; if (!m || !g.contours?.length) return null;
  if (!bareOf.has(g)) {
    const { x, y } = g.contours[0][0]; const dx = m.at ? x - m.at[0] : 0; const dy = m.at ? y - m.at[1] : 0; // (moved by its side bearings)
    bareOf.set(g, m.key !== keyOf(g.contours, dx, dy) ? null : dx || dy ? m.base.map(c => c.map(q => ({ ...q, x: q.x + dx, y: q.y + dy }))) : m.base);
  }
  return bareOf.get(g);
};
/** What is kept of a style with a glyph: `made`, drawn from `base`. */
export const headedMeta = ({ style, amount }, base, made) => ({ style, amount, base, key: keyOf(made), at: [made[0][0].x, made[0][0].y] });
const bareFonts = new WeakMap();
/** The font with every glyph as it was before its headline style. */
export const beforeHeadline = (p) => {
  if (!p.glyphs.some(g => g.meta?.headed)) return p;
  if (!bareFonts.has(p.glyphs)) bareFonts.set(p.glyphs, p.glyphs.map((g) => { const base = headedBase(g); return base ? { ...g, contours: base } : g; }));
  return { ...p, glyphs: bareFonts.get(p.glyphs) };
};
/** Give glyphs a headline style. @returns {{ project, changed: number }} */
export const setHeadline = (p, { style, amount, gids = null }) => {
  const kept = beforeHeadline(p).glyphs;
  const band = headlineBand({ ...p, glyphs: kept }); if (!band && style !== 'plain') return { project: p, changed: 0 };
  // a colour layer made from a glyph is no letter of its own: it is made again from what the glyph becomes (followColours)
  const layers = new Set(p.glyphs.flatMap(g => (g.removed ? [] : (g.meta?.colorLayers || []).flatMap(l => (l.made ? [l.glyph] : [])))));
  let q = p; let changed = 0; const want = gids && new Set(gids); const hangs = canHang(new Map(p.glyphs.flatMap(g => (g.removed ? [] : [[g.name, g]]))));
  kept.forEach((g, gid) => {
    const plain = style === 'plain' || layers.has(g.name); if (!inked(g) || (want && !want.has(gid)) || (!plain && !hangs(g))) return;
    if (plain) { if (g !== p.glyphs[gid]) { q = setMeta(setOutline(q, gid, { contours: g.contours }), [gid], { headed: undefined }); changed++; } return; }
    let made = null; try { made = restyleHeadline(g.contours, g.advance, { ...band, upm: p.upm }, style, amount); } catch { /* left as it is */ }
    if (!made) return;
    q = setOutline(q, gid, { contours: made }); q = setMeta(q, [gid], { headed: headedMeta({ style, amount }, g.contours, q.glyphs[gid].contours) }); changed++;
  });
  return { project: q, changed };
};
const keyOf = (cs, dx = 0, dy = 0) => { let h = 5381; (cs || []).forEach(c => c.forEach((q) => { h = (Math.imul(h, 33) ^ (r(q.x - dx) * 7 + r(q.y - dy))) >>> 0; })); return h; };
/** The style most glyphs have now. */
export const headlineNow = (p) => { const n = new Map(); p.glyphs.forEach(g => { const m = metaOf(g).headed; if (m) n.set(m.style, (n.get(m.style) || 0) + 1); }); return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] || 'plain'; };

// --- sign widths --------------------------------------------------------------------------------------

/** Signs with an arch over the letter: before it in the glyph order (ি) or after it (ী). */
const ARCHED = [[0x09BF, 'before'], [0x093F, 'before'], [0x0A3F, 'before'], [0x0ABF, 'before'], [0x09C0, 'after'], [0x0940, 'after'], [0x0A40, 'after'], [0x0AC0, 'after']];

/** The letters and conjuncts a sign can stand by, with their widths. */
const hosts = (p, script) => {
  const made = new Set((p.rules || []).filter(x => x.kind === 'sub' && x.input?.length > 1).map(x => x.output));
  return p.glyphs.flatMap((g, i) => {
    if (g.removed || !g.advance || !(g.contours?.length || g.components?.length)) return [];
    const letter = g.unicodes.some(cp => scriptOf(cp) === script && (isConsonant(script, cp) || /\p{Lo}/u.test(String.fromCodePoint(cp))));
    return letter || (!g.unicodes.length && (made.has(g.name) || metaOf(g).conjunct)) ? [{ i, name: g.name, w: g.advance }] : [];
  });
};
/** How far a sign's arch reaches past its own width, and the stem it starts from. */
const archOf = (p, gid, side) => {
  const cs = resolveContours(p, gid); const b = exactBounds(cs); if (!b) return null; const g = p.glyphs[gid];
  const spans = inkSpans(cs, 'x', (b.yMin + b.yMax) * 0.4); if (!spans.length) return null;
  return side === 'before' ? { cs, reach: b.xMax - g.advance, pivot: spans[spans.length - 1][1], tip: b.xMax, stem: spans[0][1] - spans[0][0] } : { cs, reach: -b.xMin, pivot: spans[0][0], tip: b.xMin, stem: spans[0][1] - spans[0][0] };
};
/** The arch made to reach as far as `reach`; what is at its tip keeps its form. */
const reachTo = (a, side, by) => {
  const dir = side === 'before' ? 1 : -1; const len = Math.abs(a.tip - a.pivot); const hold = Math.min(a.stem * 1.3, len * 0.35); const room = len - hold; const k = (room + by) / room;
  return a.cs.map(c => c.map((q) => { const d = (q.x - a.pivot) * dir; if (d <= 0) return { ...q }; return { ...q, x: r(a.pivot + dir * (d <= room ? d * k : d + by)) }; }));
};
/**
 * Make `steps` widths of every arched sign in the font and the rules that pick them.
 * @returns {{ project, signs: string[], short: string[], made: number }} short: signs whose arch does not reach over the letter
 */
export const makeSignWidths = (p, { steps = 4 } = {}) => {
  let q = p; const signs = []; const short = []; let made = 0; const inMasters = drawnInMasters(p);
  ARCHED.forEach(([cp, side]) => {
    const gid = p.glyphs.findIndex(g => !g.removed && g.unicodes.includes(cp)); if (gid < 0) return;
    const ch = String.fromCodePoint(cp); const g = p.glyphs[gid]; const a = archOf(p, gid, side); if (!a) return;
    const list = hosts(p, scriptOf(cp)); if (list.length < 3) return;
    if (a.reach < p.upm * 0.12) { short.push(ch); return; }
    const usual = median(list.map(x => x.w)); const lo = Math.min(...list.map(x => x.w)); const hi = list.map(x => x.w).sort((x, y) => x - y)[Math.floor(list.length * 0.97)];
    if (hi - lo < p.upm * 0.08) return;
    const cases = [];
    for (let k = 0; k < steps; k++) {
      const from = lo + ((hi - lo) * k) / steps; const to = lo + ((hi - lo) * (k + 1)) / steps;
      const near = list.filter(x => (k === 0 || x.w >= from) && (k === steps - 1 || x.w < to)); if (!near.length) continue;
      const by = r((a.reach * median(near.map(x => x.w))) / usual - a.reach);
      if (Math.abs(by) < p.upm * 0.015) continue; // the sign as drawn fits these
      if (a.reach + by < a.stem) continue;
      const name = `${g.name}.wide${k + 1}`; const contours = reachTo(a, side, by); const old = q.glyphs.findIndex(x => x.name === name && !x.removed);
      if (old >= 0 && drawnSince(q.glyphs[old])) { cases.push({ to: name, near: near.map(x => x.name) }); continue; }
      if (old >= 0) q = setOutline(q, old, { contours }); else q = addGlyph(q, { name, advance: g.advance, contours });
      const id = old >= 0 ? old : q.glyphs.length - 1; q = setMeta(q, [id], { tags: ['sign width'], madeAs: shapeKey(contours) }); made++;
      q = inMasters(q, id, gid, (m) => { const there = archOf(m, gid, side); return there && { contours: reachTo(there, side, by), advance: m.glyphs[gid].advance }; });
      cases.push({ to: name, near: near.map(x => x.name) });
    }
    if (!cases.length) return;
    signs.push(ch);
    q = { ...q, rules: [...(q.rules || []).filter(x => !(x.kind === 'fit' && x.sign === g.name)), { kind: 'fit', feature: 'psts', side, sign: g.name, input: [g.name], output: cases.map(c => c.to).join(' '), cases }] };
  });
  return { project: q, signs, short, made };
};
export const signScripts = (p) => ARCHED.filter(([cp]) => p.glyphs.some(g => !g.removed && g.unicodes.includes(cp))).map(([cp]) => SCRIPT_BY_ID[scriptOf(cp)]?.name).filter((n, i, l) => l.indexOf(n) === i);
/** Subtables of a 'fit' rule, as formSubtables gives them. Marks between the two are stepped over. */
export const fitSubtables = (p, rule, at) => {
  const sign = at.get(rule.sign); if (sign === undefined) return [];
  const marks = p.glyphs.flatMap((g, i) => (!g.removed && !g.unicodes.length && i !== sign && /reph|phala|rakar|\.below|\.above|blwf|pstf|rphf/i.test(g.name) ? [i] : []));
  return rule.cases.flatMap((c) => {
    const near = c.near.map(n => at.get(n)).filter(x => x !== undefined); const to = at.get(c.to); if (!near.length || to === undefined) return [];
    return [[], ...(marks.length ? [[marks]] : [])].map(gap => ({ backtrack: rule.side === 'after' ? [near, ...gap] : [], input: [[sign]], lookahead: rule.side === 'before' ? [...gap, near] : [], map: new Map([[sign, to]]) }));
  });
};
