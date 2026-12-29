// Draw a letter twice, get five (F16): between two drawings of one letter lie others that the same hand could have made. They are
// blended from the two, some nearer the one and some the other, with a little shake of their own; the same letter always gives
// the same ones (the seed is its name). With the two drawings they are used in turn (variants.js, the `cycle` rule).

import { addGlyph, setOutline } from './edits';
import { metaOf, setMeta } from './source';
import { resolveContours } from './project';
import { drawPiece, livePieces, placedPiece, strokePiece, strokesOf } from './live';
import { matchContours } from './matchmaker';
import { handVary, rng, seedOf } from './warps';
import { cycleRule, drawnSince, putRule, shapeKey, summary } from './variants';
import { headlineBand } from './headline';
import { toolUnderDesigns } from './designs';

const lerp = (a, b, t) => a + (b - a) * t; const N = 40;
/** A line with N points evenly along it: { x, y, p, t }. */
const even = (line) => {
  const d = [0]; for (let i = 1; i < line.length; i++) d.push(d[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1])); const len = d[d.length - 1] || 1; let k = 0;
  return Array.from({ length: N }, (_, i) => { const at = (len * i) / (N - 1); while (k < d.length - 2 && d[k + 1] < at) k++; const f = d[k + 1] > d[k] ? (at - d[k]) / (d[k + 1] - d[k]) : 0; const [a, b] = [line[k], line[Math.min(k + 1, line.length - 1)]]; const v = (j, z = 0) => lerp(a[j] ?? z, b[j] ?? z, f); return { x: v(0), y: v(1), p: a[2] == null || b[2] == null ? null : v(2), t: v(3) }; });
};
const allStrokes = (g) => { const l = strokesOf(g); return l.length && l.every(x => !x.join) && livePieces(g).flatMap(x => x.idx).length === g.contours.length ? l.map(x => x.item) : null; };
/** Each stroke of the first with the one of the second it was meant as: in the order they were written, or by their places. */
const pairUp = (A, B) => {
  const mid = (it) => [it.line.reduce((s, q) => s + q[0], 0) / it.line.length, it.line.reduce((s, q) => s + q[1], 0) / it.line.length]; const far = (a, b) => { const [m, n] = [mid(a), mid(b)]; return Math.hypot(m[0] - n[0], m[1] - n[1]); }; const left = B.slice(); const byPlace = A.map((a) => { const j = left.reduce((best, b, k) => (far(a, b) < far(a, left[best]) ? k : best), 0); return left.splice(j, 1)[0]; });
  const sum = (l) => l.reduce((s, b, i) => s + far(A[i], b), 0); return sum(B) <= sum(byPlace) * 1.15 ? B : byPlace;
};
/**
 * A drawing between two: `t` 0 is the first, 1 the second. Strokes are blended as strokes, and stay live; outlines point by point.
 * @returns {{ contours, items?: object[], live?: object[] }|null}  `live`: the strokes as they are kept beside the outline. null: the two have nothing in common to blend (other strokes, other pieces)
 */
export const between = (p, a, b, t) => {
  const [g, h] = [p.glyphs[a], p.glyphs[b]]; const A = allStrokes(g); const B = allStrokes(h);
  if (A && B && A.length === B.length) {
    const items = pairUp(A, B).map((s, i) => { const [m, n] = [even(A[i].line), even(s.line)]; const back = Math.hypot(m[0].x - n[N - 1].x, m[0].y - n[N - 1].y) + Math.hypot(m[N - 1].x - n[0].x, m[N - 1].y - n[0].y) < Math.hypot(m[0].x - n[0].x, m[0].y - n[0].y) + Math.hypot(m[N - 1].x - n[N - 1].x, m[N - 1].y - n[N - 1].y); const o = back ? n.slice().reverse().map((q, k) => ({ ...q, t: n[k].t })) : n; return strokePiece({ line: m.map((q, k) => ({ x: lerp(q.x, o[k].x, t), y: lerp(q.y, o[k].y, t), t: lerp(q.t, o[k].t, t), ...(q.p !== null && o[k].p !== null ? { p: lerp(q.p, o[k].p, t) } : {}) })), size: lerp(A[i].size, s.size, t), brush: A[i].brush, steadyBy: A[i].steady || 0 }); });
    const made = items.map(it => drawPiece(p, it)); if (made.every(c => c.length)) return { contours: made.flat(), items, live: items.map((it, i) => placedPiece(it, made[i])) };
  }
  const [x, y] = [resolveContours(p, a), resolveContours(p, b)]; if (!x.length || x.length !== y.length) return null; const same = (l) => l.every((c, i) => c.length === x[i].length && c.every((q, k) => !!q.on === !!x[i][k].on)); const o = matchContours(x, y)?.contours || y; if (!o || !same(o)) return null;
  return { contours: x.map((c, i) => c.map((q, k) => ({ ...q, x: Math.round(lerp(q.x, o[i][k].x, t)), y: Math.round(lerp(q.y, o[i][k].y, t)) }))) };
};
export const secondName = (g) => `${g.name}.var1`;
/** The second drawing of a letter made by hand, or −1. */
export const secondOf = (p, gid) => { const name = secondName(p.glyphs[gid]); const i = p.glyphs.findIndex(g => !g.removed && g.name === name); if (i < 0) return -1; const g = p.glyphs[i]; return g.contours?.length && (metaOf(g).madeAs === undefined || drawnSince(g)) ? i : -1; };
/** An empty second glyph for a letter, to be drawn. */
export const beginSecond = (p, gid) => { const g = p.glyphs[gid]; const name = secondName(g); const i = p.glyphs.findIndex(x => !x.removed && x.name === name); if (i >= 0) return { project: metaOf(p.glyphs[i]).madeAs !== undefined && !drawnSince(p.glyphs[i]) ? setMeta(setOutline(p, i, { contours: [] }), [i], { madeAs: undefined, live: undefined }) : p, gid: i }; const q = addGlyph(p, { name, advance: g.advance, contours: [] }); return { project: setMeta(q, [q.glyphs.length - 1], { tags: ['another form'] }), gid: q.glyphs.length - 1 }; };
const PLACES = [0.5, 0.22, 0.78, 0.36, 0.64];
/**
 * Forms between the two drawings of these letters, and all of them used in turn.
 * @returns {{ project, made: number, letters: string[], apart: string[] }}  `apart`: letters whose two drawings cannot be blended
 */
export const fiveFromTwo = (p, gids, o) => toolUnderDesigns(p, d => fiveMade(d, gids, o));
const fiveMade = (p, gids, { count = 3 } = {}) => {
  let q = p; let made = 0; const letters = []; const apart = []; const sets = new Map((cycleRule(p)?.sets || []).map(s => [s[0], s])); const line = headlineBand(p); const still = line ? [[line.lo, line.hi]] : [];
  gids.forEach((gid) => {
    const g = q.glyphs[gid]; const two = secondOf(q, gid); if (two < 0) return; const rand = rng(seedOf(g.name, 7)); const names = [];
    for (let k = 0; k < count; k++) {
      const t = PLACES[k % PLACES.length] + (rand() - 0.5) * 0.16; const got = between(q, gid, two, t); if (!got) { apart.push(g.name); return; } const advance = Math.round(lerp(g.advance, q.glyphs[two].advance, t)); const name = `${g.name}.var${k + 2}`; const id = q.glyphs.findIndex(x => !x.removed && x.name === name);
      names.push(name); if (id >= 0 && q.glyphs[id].contours?.length && drawnSince(q.glyphs[id])) continue; // changed by hand: it stays
      const cs = got.live ? got.contours : handVary(got.contours, advance, { amount: 9, seed: seedOf(g.name, k + 2), still }); let i = id; if (id < 0) { q = addGlyph(q, { name, advance, contours: cs }); i = q.glyphs.length - 1; } else { q = setOutline(q, id, { contours: cs }); q = { ...q, glyphs: q.glyphs.map((x, j) => (j === id ? { ...x, advance } : x)) }; }
      q = setMeta(q, [i], { tags: ['another form'], madeAs: shapeKey(cs), live: got.live }); made++;
    }
    letters.push(g.name); const [a, b, ...more] = names; sets.set(g.name, [g.name, a, secondName(g), b, ...more].filter(Boolean)); // (the two that were drawn stand apart in the turn)
  });
  const list = [...sets.values()]; return { project: list.length && letters.length ? putRule(q, x => x.kind === 'cycle', { kind: 'cycle', feature: 'calt', sets: list, ...summary(list.map(s => s[0])) }) : q, made, letters, apart };
};
