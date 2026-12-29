// The white between two letters as a thing that can be seen and dragged (S13): its shape, how it compares with the others of
// the line, and the two sides that change when it is made wider or narrower.

import { sideProfile, spacingZone } from '../fontlab/engine/spacing';
import { joiningType } from '../fontlab/engine/joining';
import { formsFrom } from '../fontlab/engine/ownForms';
import { headlineEnds, sidesByHand } from '../fontlab/engine/sidesAfterStroke';
import { kernFor } from '../fontlab/engine/kerning';
import { pairRtl } from './kernPairs';
import { sidesOf, setSideValue } from './sideLinks';
import { glyphOf, lettersOf } from './wordBank';

/** Font units for one pixel: a picture can be shown smaller than its box is wide. */
export const unitsInPixel = (svg) => { const m = svg?.getScreenCTM?.(); return m?.a ? 1 / m.a : 1; };
const median = (l) => { const s = l.slice().sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : 0; };
const joins = (p, i) => { const g = p.glyphs[i]; return formsFrom(p, i).length > 0 || /\.(init|medi|fina)$/.test(g.name) || (g.unicodes || []).some(c => 'DRC'.includes(joiningType(c))); };
/** Which of the two sides of a white can be changed: not one that joins its neighbour (0 beside the ink) and not one that follows another letter. */
const freeSide = (p, gid, f) => { const s = sidesOf(p, gid); return !s.links[f] && !s.links.w && (f === 'l' ? s.lsb : s.rsb) !== 0 && !headlineEnds(p, gid)?.[f === 'l' ? 'left' : 'right'].joins; };
/** Where the ink of a letter ends in the band where letters meet (a headline above it reaches further). */
const edge = (prof, f) => { const l = prof.rows.map(q => q[f]).filter(v => v !== null); return l.length ? (f === 'right' ? Math.max(...l) : Math.min(...l)) : f === 'right' ? prof.xMax : prof.xMin; };
/**
 * A line set letter by letter, with the whites between.
 * @returns {{ items: { gid, x }[], width, whites: { left, right, x0, x1, rows, area, by, free: { l, r } }[], why: string }}  `by`: per cent more or less than the usual white of the line
 */
export const whitesOfLine = (p, line) => {
  const none = { items: [], width: 0, whites: [], why: '' }; const ids = lettersOf(line).map(c => (/^\s+$/.test(c) ? -1 : glyphOf(p, c))); const real = ids.filter(i => i >= 0 && (p.glyphs[i].contours?.length || p.glyphs[i].components?.length)); if (real.length < 2) return none;
  if (real.some(i => joins(p, i))) return { ...none, why: 'These letters join each other, so there is no white between them to even out. Look at the joins on the Design page instead.' };
  const rtl = pairRtl(p, real[0], real[1]); const seq = rtl ? ids.slice().reverse() : ids; const z = spacingZone(p); const cap = p.upm * 0.12; const cache = new Map(); const prof = (g) => { if (!cache.has(g)) cache.set(g, sideProfile(p, g, z.bottom, z.top, 18)); return cache.get(g); };
  const items = []; const whites = []; let x = 0; let last = null;
  seq.forEach((gid) => {
    if (gid < 0) { x += p.upm * 0.25; last = null; return; } const g = p.glyphs[gid];
    if (last !== null) { const [a, b] = rtl ? [gid, last] : [last, gid]; x += kernFor(p, p.glyphs[a].name, p.glyphs[b].name).value || 0; }
    const L = last === null ? null : prof(last); const R = prof(gid); const lx = items.length ? items[items.length - 1].x : 0;
    if (L && R) { const rows = L.rows.map((q, i) => { const a = lx + Math.max(q.right ?? -Infinity, edge(L, 'right') - cap); const b = x + Math.min(R.rows[i].left ?? Infinity, edge(R, 'left') + cap); return { y: q.y, a, b }; }); const area = rows.reduce((s, q) => s + q.b - q.a, 0) / rows.length; whites.push({ left: last, right: gid, rows, area, x0: lx + edge(L, 'right'), x1: x + edge(R, 'left'), free: { l: freeSide(p, gid, 'l'), r: freeSide(p, last, 'r') } }); }
    items.push({ gid, x }); x += g.advance; last = gid;
  });
  const usual = median(whites.map(w => w.area)); whites.forEach((w) => { w.by = usual > 0 ? Math.round((w.area / usual - 1) * 100) : 0; });
  return { items, width: x, whites, why: '' };
};
/** The project with a white `d` units wider: half on each of the two sides, or all on the one that may change. */
export const widenWhite = (p, w, d) => {
  if (!d || (!w.free.l && !w.free.r)) return p; const both = w.free.l && w.free.r; const a = both ? Math.ceil(d / 2) : w.free.r ? d : 0; const b = d - a; let q = p;
  if (a) q = setSideValue(q, w.left, 'r', sidesOf(q, w.left).rsb + a); if (b) q = setSideValue(q, w.right, 'l', sidesOf(q, w.right).lsb + b);
  return sidesByHand(q, [...(a ? [w.left] : []), ...(b ? [w.right] : [])]); // (set by hand: no proposal takes it back)
};
