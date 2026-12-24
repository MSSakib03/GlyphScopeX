// Ornaments made from numbers: flowers, dividers, a frame, and swashes to go under a word. Each
// takes the weight of the font's own strokes and lands on its Unicode character, or in the private
// area when there is none, so it can be typed.

import { setOutline } from './edits';
import { addNamed } from './joining';
import { setMeta } from './source';
import { correctDirections, transformContours, makeMatrix, exactBounds } from './outline';
import { combine } from './pathops';
import { commonStems } from './stems';
import { paintStroke } from './brushes';
import { patternAlong } from './motifs';

const K = 0.5523; const TAU = Math.PI * 2;
const o = (x, y) => ({ x, y, on: true }); const c = (x, y) => ({ x, y, on: false, cubic: true });
const disc = (x, y, a, b = a) => [o(x, y + b), c(x + a * K, y + b), c(x + a, y + b * K), o(x + a, y), c(x + a, y - b * K), c(x + a * K, y - b), o(x, y - b), c(x - a * K, y - b), c(x - a, y - b * K), o(x - a, y), c(x - a, y + b * K), c(x - a * K, y + b)];
const petal = (len, wide, tip = 0) => [o(0, -len * 0.05), c(wide * 0.9, len * 0.2), c(wide * 1.1, len * 0.85), tip ? o(0, len) : o(0, len), c(-wide * 1.1, len * 0.85), c(-wide * 0.9, len * 0.2)];
const turn = (cs, deg, dx = 0, dy = 0) => transformContours(cs, makeMatrix({ rotate: deg, dx, dy }));
/** Shapes around the middle, made one by turning each in: overlapping ones must not count as holes in each other. */
const ring = (n, make, from = 0) => Array.from({ length: n }, (_, i) => correctDirections(turn(make(i), from + (360 * i) / n))).reduce((a, b) => combine(a, b, 'union'));
const join = (...lists) => { const all = lists.filter(l => l.length); return all.slice(1).reduce((a, b) => combine(a, correctDirections(b), 'union'), correctDirections(all[0])); };
const less = (a, b) => combine(a, correctDirections(b), 'difference');
const line = (fn, n = 60) => Array.from({ length: n + 1 }, (_, i) => { const [x, y] = fn(i / n); return { x, y, t: i * 8 }; });
const pen = (pts, size, over = {}) => paintStroke(pts, size, { id: 'orn', name: '', ratio: 100, angle: 0, start: 45, end: 45, cap: 100, thinning: 0, ...over }, { raw: pts, steadyBy: 0, tolerance: 1.2 });
const heart = (s) => [[o(0, -s), c(-s * 0.55, -s * 0.45), c(-s * 1.05, 0), c(-s * 1.05, s * 0.45)].slice(0, 3).concat([o(-s, s * 0.35), c(-s, s * 0.95), c(-s * 0.2, s * 1.05), o(0, s * 0.45), c(s * 0.2, s * 1.05), c(s, s * 0.95), o(s, s * 0.35), c(s * 1.05, 0), c(s * 0.55, -s * 0.45)])];

/** t: the stroke weight; e: the em. Drawn around (0, 0). `wide` ones run from side to side. */
export const ORNAMENTS = [
  { id: 'rosette', name: 'Flower', cp: 0x273F, make: ({ e }) => less(join(ring(5, () => [petal(e * 0.36, e * 0.17)]), [disc(0, 0, e * 0.12)]), [disc(0, 0, e * 0.06)]) },
  { id: 'daisy', name: 'Daisy', cp: 0x273B, make: ({ e }) => less(join(ring(12, () => [petal(e * 0.36, e * 0.05)]), [disc(0, 0, e * 0.13)]), [disc(0, 0, e * 0.075)]) },
  { id: 'lotus', name: 'Lotus', cp: 0x2740, make: ({ e }) => join(...[[70, 0.8], [-70, 0.8], [38, 0.94], [-38, 0.94], [0, 1.05]].map(([a, k]) => turn(less([petal(e * 0.42 * k, e * 0.11)], []), a, 0, -e * 0.14))).concat(correctDirections([disc(0, -e * 0.24, e * 0.05)])) },
  { id: 'star8', name: 'Eight-point star', cp: 0x2734, make: ({ e, t }) => { const s = e * 0.25; const sq = (k) => [[o(-s * k, -s * k), o(-s * k, s * k), o(s * k, s * k), o(s * k, -s * k)]]; const star = (k) => join(sq(k), turn(sq(k), 45)); return join(less(star(1), star(1 - t / s * 0.45)), [disc(0, 0, s * 0.28)]); } },
  { id: 'heart', name: 'Leaf heart', cp: 0x2766, make: ({ e, t }) => join(heart(e * 0.2), pen(line(u => [Math.sin(u * 4.2) * e * 0.09 * u, e * (0.08 + 0.3 * u)]), t * 0.45, { start: 5, end: 60 })) },
  { id: 'fleuron', name: 'Leaf', cp: 0x2767, make: ({ e, t }) => join(...[-1, 1].map(s => turn([petal(e * 0.3, e * 0.09)], s * 58, 0, -e * 0.05)), [petal(e * 0.36, e * 0.08)], pen(line(u => [Math.sin(u * 3) * e * 0.05, -e * 0.32 * u]), t * 0.5, { end: 70 })) },
  { id: 'asterism', name: 'Three flowers', cp: 0x2042, make: ({ e }) => [[-0.22, -0.13], [0.22, -0.13], [0, 0.2]].flatMap(([x, y]) => turn(join(ring(6, () => [petal(e * 0.15, e * 0.045)])), 0, x * e, y * e)) },
  { id: 'paisley', name: 'Paisley', cp: 0x2741, make: ({ e, t }) => { const drop = (k) => [[o(0, -e * 0.3 * k), c(-e * 0.3 * k, -e * 0.3 * k), c(-e * 0.3 * k, e * 0.12 * k), o(-e * 0.02 * k, e * 0.12 * k), c(e * 0.1 * k, e * 0.12 * k), c(e * 0.12 * k, e * 0.24 * k), o(e * 0.02 * k, e * 0.36 * k), c(e * 0.34 * k, e * 0.26 * k), c(e * 0.34 * k, -e * 0.3 * k)]]; return join(less(drop(1), turn(drop(1 - (t * 2.2) / e), 0, 0, -e * 0.015)), turn(join(ring(5, () => [petal(e * 0.1, e * 0.04)])), 0, 0, -e * 0.09)); } },
  { id: 'vine', name: 'Vine divider', cp: 0xE180, wide: 2, make: ({ t, w }) => patternAlong(line(u => [(u - 0.5) * w, 0]), t * 2.6, { motif: 'vine', gap: 0 }) },
  { id: 'beads', name: 'Bead divider', cp: 0xE181, wide: 2, make: ({ e, t, w }) => join([[o(-w / 2, 0), o(-e * 0.16, t * 0.24), o(-e * 0.16, -t * 0.24)], [o(w / 2, 0), o(e * 0.16, -t * 0.24), o(e * 0.16, t * 0.24)]], [[o(0, t * 1.1), o(t * 1.1, 0), o(0, -t * 1.1), o(-t * 1.1, 0)]], [disc(e * 0.13, 0, t * 0.32), disc(-e * 0.13, 0, t * 0.32)]) },
  { id: 'curl', name: 'Curled divider', cp: 0xE182, wide: 2, make: ({ e, t, w }) => join(...[1, -1].map(s => pen(line(u => { const a = u * 1.6; const k = Math.max(0, 1 - u); return u < 0.55 ? [s * w * 0.5 * (1 - u / 0.55 * 0.78), Math.sin((u / 0.55) * Math.PI) * e * 0.05] : [s * (w * 0.11 + Math.cos((a - 0.88) * 7) * e * 0.12 * k * 2 - e * 0.108), Math.sin((a - 0.88) * 7) * e * 0.13 * k * 2]; }, 90), t * 0.7, { start: 60, end: 20 })), [disc(0, 0, t * 0.55)]) },
  { id: 'rope', name: 'Rope divider', cp: 0xE183, wide: 2, make: ({ t, w }) => patternAlong(line(u => [(u - 0.5) * w, 0]), t * 1.1, { motif: 'rope', gap: 0 }) },
  { id: 'corner', name: 'Frame corner', cp: 0xE184, make: ({ e, t }) => join(pen(line(u => [e * (-0.4 + 0.8 * u), e * 0.4]), t * 0.6, { start: 0, end: 60 }), pen(line(u => [-e * 0.4, e * (0.4 - 0.8 * u)]), t * 0.6, { start: 0, end: 60 }), pen(line(u => { const a = -Math.PI * 0.75 + u * 5.2; const k = e * 0.2 * (1 - u * 0.75); return [-e * 0.16 + Math.cos(a) * k, e * 0.16 + Math.sin(a) * k]; }, 80), t * 0.6, { start: 10, end: 20 }), [disc(-e * 0.4, e * 0.4, t * 0.7)]) },
  { id: 'edge', name: 'Frame side', cp: 0xE185, wide: 1, make: ({ e, t, w }) => join([[o(-w / 2 - 2, e * 0.4 - t * 0.3), o(-w / 2 - 2, e * 0.4 + t * 0.3), o(w / 2 + 2, e * 0.4 + t * 0.3), o(w / 2 + 2, e * 0.4 - t * 0.3)]], [disc(0, e * 0.4 - t * 1.2, t * 0.35)]) },
  { id: 'under', name: 'Underline swash', cp: 0xE186, wide: 2.4, low: true, make: ({ e, t, w }) => pen(line(u => [w * (u - 0.5), -e * 0.12 + Math.sin(u * Math.PI * 1.15 + 0.2) * e * 0.05 - u * u * e * 0.03], 80), t * 1.1, { start: 70, end: 80, ratio: 35, angle: 30 }) },
  { id: 'underloop', name: 'Underline with a loop', cp: 0xE187, wide: 2.4, low: true, make: ({ e, t, w }) => pen(line((u) => { const x = w * (u - 0.5); const l = Math.max(0, 1 - Math.abs(u - 0.5) / 0.14); const a = (u - 0.36) / 0.28 * TAU; return l > 0 ? [w * -0.14 + (u - 0.36) * w + Math.sin(a) * e * 0.24, -e * 0.12 - (1 - Math.cos(a)) * e * 0.08] : [x, -e * 0.12 + (u < 0.5 ? 1 : -1) * 0]; }, 140), t * 0.8, { start: 75, end: 75 }) },
];

const PRIVATE = [0xE000, 0xF8FF];
/** The glyph of an ornament in a font, or -1. In the private area a character says nothing, so there it is known by its name. */
export const ornamentGid = (p, it) => p.glyphs.findIndex(g => !g.removed && (it.cp < PRIVATE[0] ? g.unicodes.includes(it.cp) : g.name === `orn.${it.id}` || (g.unicodes.includes(it.cp) && g.meta?.tags?.includes('ornament'))));
/** Its character, or another free private one when the font has a glyph of its own there. */
const codeFor = (p, it) => { const used = new Set(p.glyphs.flatMap(g => (g.removed ? [] : g.unicodes))); let cp = it.cp; if (cp >= PRIVATE[0]) while (used.has(cp) && cp < PRIVATE[1]) cp++; return cp; };

/** An ornament's contours, standing on the baseline (dividers in the middle of the small letters). */
export const drawOrnament = (p, id) => {
  const it = ORNAMENTS.find(x => x.id === id); if (!it) return null;
  const e = p.upm; const t = Math.max(e * 0.03, Math.min(e * 0.09, commonStems(p, { glyphs: 30 }).x[0]?.w || e * 0.055)); const w = e * (it.wide || 1);
  const raw = it.make({ e, t, w }); const b = exactBounds(raw); if (!b) return null;
  const side = it.wide === 1 ? 0 : e * 0.05; const dx = it.wide === 1 ? w / 2 : side - b.xMin; const mid = (p.os2?.sCapHeight || e * 0.68) / 2; const dy = it.low ? 0 : mid - (it.wide ? 0 : (b.yMin + b.yMax) / 2);
  return { contours: raw.map(k => k.map(q => ({ ...q, x: Math.round(q.x + dx), y: Math.round(q.y + dy) }))), advance: Math.round(it.wide === 1 ? w : b.xMax - b.xMin + side * 2) };
};
/** Put ornaments in the font (one that is drawn already stays, unless `again`). Needs PathKit. */
export const addOrnaments = (p, ids, { again = false } = {}) => {
  let q = p; let made = 0; const gids = [];
  ids.forEach((id) => {
    const it = ORNAMENTS.find(x => x.id === id); let gid = ornamentGid(q, it);
    if (gid >= 0 && q.glyphs[gid].contours.length && !again) { gids.push(gid); return; }
    const d = drawOrnament(q, id); if (!d) return;
    if (gid < 0) ({ project: q, gid } = addNamed(q, { name: `orn.${it.id}`, unicodes: [codeFor(q, it)], advance: d.advance }));
    q = setOutline(q, gid, { contours: d.contours }); q = { ...q, glyphs: q.glyphs.map((g, i) => (i === gid ? { ...g, advance: d.advance } : g)) }; q = setMeta(q, [gid], { tags: ['ornament'] }); made++; gids.push(gid);
  });
  return { project: q, made, gids };
};
