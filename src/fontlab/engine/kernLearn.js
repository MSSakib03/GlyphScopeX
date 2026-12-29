// Kerning finished from a few pairs of one's own: a person kerns ten to thirty pairs by eye, and the other pairs get what
// that hand would have given them. Two things are read from the pairs made here:
//   how strongly this hand kerns: the values beside what the shapes alone ask for (autoKern.js), as one factor;
//   what it does differently for some shapes: the rest of each value goes to pairs whose facing sides look like
//   those of the pair it was set for (AV says more about AW than To does), the more alike the more of it.
// Nothing is guessed about a pair that looks like none of the examples: it gets the shapes' own answer at that strength.

import { sideProfile } from './kernGroups';
import { autoKernValues, KERN_SHARE } from './autoKern';
import { kernFor } from './kerning';
import { sourceOf } from './source';

const r = Math.round;
/** Fewer pairs than this say nothing about a hand. */
export const LEARN_LEAST = 6;

/** The pairs made in this project, as glyph ids: a pair with a class stands for the first letters of it, those with an exception of their own left out. */
export const ownPairs = (p) => {
  const { kerning = {}, groups = {} } = sourceOf(p); const id = new Map(); p.glyphs.forEach((g, i) => { if (!g.removed && !id.has(g.name)) id.set(g.name, i); });
  const members = (n) => (n.startsWith('@') ? (groups[n] || []).slice(0, 3) : [n]).map(x => id.get(x)).filter(x => x !== undefined);
  return Object.entries(kerning).flatMap(([key, value]) => { const [l, q] = key.split('|'); return members(l).flatMap(left => members(q).flatMap(right => (kernFor(p, p.glyphs[left].name, p.glyphs[right].name).key === key ? [{ left, right, value, key }] : []))); });
};

/**
 * Values for `pairs` learned from the pairs made here.
 * @param {[number, number][]} pairs  glyph ids in reading order
 * @param opts { resolve(p, gid) → contours, bottom, top, rtl?(gid) → boolean, script?(gid) → string: a pair is learned from only for pairs of its own script }
 * @returns {{ values: { left, right, value }[], strength: number, from: number, within: number|null }|null}
 *   strength: how strongly this hand kerns beside the shapes (1 = as much); from: pairs learned from; within: how far off the
 *   learned values are, in units, when each of the examples is worked out from the others. null with too few examples
 */
export const learnKern = (p, pairs, { resolve, bottom, top, rtl = () => false, script = () => '' }) => {
  const own = ownPairs(p); const keys = new Set(own.map(x => x.key)); if (keys.size < LEARN_LEAST) return null;
  const far = p.upm * 0.3; const cache = new Map();
  const prof = (gid) => { if (!cache.has(gid)) { const cs = resolve(p, gid); const q = cs?.length ? sideProfile(cs, p.glyphs[gid].advance, { bottom, top }) : null; cache.set(gid, q && { left: q.left.map(v => Math.min(far, v ?? far)), right: q.right.map(v => Math.min(far, v ?? far)) }); } return cache.get(gid); };
  const first = (g) => prof(g)?.[rtl(g) ? 'left' : 'right']; const second = (g) => prof(g)?.[rtl(g) ? 'right' : 'left']; // the sides that face each other
  const shape = new Map(); const id = (a, b) => a * 65536 + b;
  const ask = [...pairs, ...own.map(x => [x.left, x.right])];
  autoKernValues(p, ask, { resolve, bottom, top, rtl, strength: 1, min: 0, share: 1, zeros: true }).forEach(v => shape.set(id(v.left, v.right), v.value));
  const seen = own.filter(x => shape.has(id(x.left, x.right)) && first(x.left) && second(x.right)).map(x => ({ ...x, x: shape.get(id(x.left, x.right)) })); if (!seen.length) return null;
  const alike = new Map(); const soft = p.upm * 0.035;
  const near = (a, b, side) => { const k = `${side}${Math.min(a, b)}|${Math.max(a, b)}`; if (!alike.has(k)) { const A = (side === 'a' ? first : second)(a); const B = (side === 'a' ? first : second)(b); const d = A.reduce((s, v, i) => s + Math.abs(v - B[i]), 0) / A.length; alike.set(k, Math.exp(-((d / soft) ** 2))); } return alike.get(k); };
  const factor = (list) => { const xx = list.reduce((s, e) => s + e.x * e.x, 0); const xv = list.reduce((s, e) => s + e.x * e.value, 0); return xx > (p.upm * 0.03) ** 2 ? Math.max(0, Math.min(1.8, xv / xx)) : 0.8; };
  const guess = (a, b, list, k) => { let sum = 0; let all = 0.12; const sc = script(a); list.forEach((e) => { if (script(e.left) !== sc) return; const w = near(a, e.left, 'a') * near(b, e.right, 'b'); if (w < 1e-3) return; sum += w * (e.value - k * e.x); all += w; }); return k * (shape.get(id(a, b)) ?? 0) + sum / all; };
  const known = new Set(seen.map(e => script(e.left))); const strength = factor(seen); const least = Math.max(2, r(p.upm * 0.015));
  const values = pairs.flatMap(([a, b]) => {
    if (a === b || !known.has(script(a)) || script(a) !== script(b) || !shape.has(id(a, b)) || !first(a) || !second(b)) return [];
    const most = Math.floor(((Math.min(p.glyphs[a].advance, p.glyphs[b].advance) || p.upm) * KERN_SHARE * 1.4) / 5) * 5;
    const v = Math.max(-most, Math.min(most, r(guess(a, b, seen, strength) / 5) * 5)) || 0; return Math.abs(v) >= least ? [{ left: a, right: b, value: v }] : [];
  });
  const off = seen.length > 2 && keys.size > 2 ? seen.map((e) => { const rest = seen.filter(x => x.key !== e.key); return Math.abs(guess(e.left, e.right, rest, factor(rest)) - e.value); }) : [];
  return { values, strength, from: keys.size, within: off.length ? r(off.reduce((s, v) => s + v, 0) / off.length) : null };
};
