// Kerning worked out from the shapes (FontLab's Autokern, in the spirit of optical kerning): for
// each pair, the white between the facing sides is measured band by band, the closest part counts
// most. What a pair should have is read from the font's own rhythm, that is from the sides as they
// are set: each side carries a white of its own (measured against a straight wall), and two letters
// whose closest parts face each other (n n, H H, o o, H o) have exactly the sum of the two, so they
// get nothing. Only where the closest parts do not meet (A V, T o, L T) is there white to take out.
// Works for any script; in right-to-left scripts the first glyph of a pair stands on the right.

import { sideProfile } from './kernGroups';
import { kernFor, setKerns } from './kerning';

const r = Math.round;

/** The white between a left glyph's right side and a right glyph's left side, or null. */
export const pairGap = (leftProf, rightProf, { smear = 2 } = {}) => {
  const n = leftProf.right.length;
  const gaps = [];
  for (let i = 0; i < n; i++) {
    // a few bands up and down count too, so a diagonal meeting a corner is seen
    let best = Infinity;
    for (let j = Math.max(0, i - smear); j <= Math.min(n - 1, i + smear); j++) {
      const a = leftProf.right[i]; const b = rightProf.left[j];
      if (a === null || b === null) continue;
      best = Math.min(best, a + b + Math.abs(i - j) * 0.35 * (leftProf.step || 0));
    }
    if (Number.isFinite(best)) gaps.push(best);
  }
  if (gaps.length < 2) return null;
  gaps.sort((x, y) => x - y);
  const low = gaps.slice(0, Math.max(1, Math.ceil(gaps.length / 3)));
  const lowMean = low.reduce((s, v) => s + v, 0) / low.length;
  return 0.6 * gaps[0] + 0.4 * lowMean;
};

/** The share of the narrower letter's width that kerning may take or add at most. */
export const KERN_SHARE = 0.18;

const lowOf = (gaps) => { const g = gaps.slice().sort((x, y) => x - y); const low = g.slice(0, Math.max(1, Math.ceil(g.length / 3))); return 0.6 * g[0] + 0.4 * (low.reduce((s, v) => s + v, 0) / low.length); };
/**
 * A pair as the rhythm sees it: `gap` the white between the two (closest part first), `sides` the white the two
 * sides carry by themselves, `closest` the nearest the inks come, `tight` the nearest each side comes to its edge.
 * null when the two share no height.
 */
export const pairWhite = (leftProf, rightProf, { smear = 2 } = {}) => {
  const n = leftProf.right.length; const step = leftProf.step || 0; const joint = []; const A = []; const B = [];
  for (let i = 0; i < n; i++) {
    const a = leftProf.right[i]; if (a !== null) A.push(a);
    let near = Infinity; // the facing side, a few bands up and down counted too
    for (let j = Math.max(0, i - smear); j <= Math.min(n - 1, i + smear); j++) { const b = rightProf.left[j]; if (b !== null) near = Math.min(near, b + Math.abs(i - j) * 0.35 * step); }
    if (Number.isFinite(near)) { B.push(near); if (a !== null) joint.push(a + near); }
  }
  if (joint.length < 2 || !A.length || !B.length) return null;
  return { gap: lowOf(joint), sides: lowOf(A) + lowOf(B), closest: Math.min(...joint), tight: Math.min(...A) + Math.min(...B) };
};

/**
 * Kerning values for pairs of glyphs.
 * @param {Array<[number, number]>} pairs  glyph ids in reading order
 * @param opts {
 *   resolve(p, gid) → contours, bottom, top (font units),
 *   target?: a white to aim for in every pair, instead of the font's own rhythm,
 *   strength = 0.8, min = 1.5 % of the em (smaller values are left out),
 *   share = KERN_SHARE (no value is larger than this share of the narrower letter's width), max?: a limit in units as well,
 *   zeros = false (give measured pairs that need nothing as 0 instead of leaving them out),
 *   rtl?(gid) → boolean
 * }
 * A letter beside itself is the rhythm (its sides are what was set) and always gets 0.
 * @returns {{ left: number, right: number, value: number }[]}
 */
export const autoKernValues = (p, pairs, { resolve, bottom, top, target = null, strength = 0.8, min = null, max = null, share = KERN_SHARE, zeros = false, rtl = () => false } = {}) => {
  const bands = 40;
  const cache = new Map();
  const prof = (gid) => {
    if (!cache.has(gid)) {
      const cs = resolve(p, gid);
      const pr = cs?.length ? sideProfile(cs, p.glyphs[gid].advance, { bottom, top, bands }) : null;
      if (pr) pr.step = (top - bottom) / bands;
      cache.set(gid, pr);
    }
    return cache.get(gid);
  };
  // in right-to-left text the first glyph stands on the right
  const sided = (a, b) => { const A = prof(a); const B = prof(b); return !A || !B ? null : rtl(a) ? [B, A] : [A, B]; };
  const lo = min ?? Math.max(2, r(p.upm * 0.015));
  // the white of the font's rhythm: what a letter has beside itself, the middle one of the letters asked for
  const own = [...new Set(pairs.flat())].map((g) => { const s = sided(g, g); return s && pairWhite(s[0], s[1])?.sides; }).filter(v => typeof v === 'number').sort((x, y) => x - y);
  const usual = own.length ? own[Math.floor(own.length / 2)] : 0;
  const out = [];
  pairs.forEach(([a, b]) => {
    const s = sided(a, b); const w = s && pairWhite(s[0], s[1]);
    if (!w) return;
    let v = 0;
    if (a !== b) {
      if (target !== null) { v = (target - pairGap(s[0], s[1])) * strength; if (v > 0) v = Math.min(v * 0.5, p.upm * 0.03); } else {
        // white that the two sides do not account for is taken out, never beyond the nearest the sides were set to come
        const spare = Math.max(0, w.gap - w.sides);
        v = -Math.min(spare * strength, Math.max(0, w.closest - w.tight));
        // inks that touch, or come nearer than a quarter of the usual white, are moved apart to that
        const floor = usual * 0.25;
        if (!v && usual > 0 && w.closest < floor) v = floor - w.closest;
      }
      const cap = Math.min(max ?? Infinity, Math.floor(((Math.min(p.glyphs[a].advance, p.glyphs[b].advance) || p.upm) * share) / 5) * 5);
      v = Math.max(-cap, Math.min(cap, r(v / 5) * 5));
    }
    if (Math.abs(v) >= lo) out.push({ left: a, right: b, value: v }); else if (zeros) out.push({ left: a, right: b, value: 0 });
  });
  return out;
};

/**
 * Write the values (only pairs with no kerning yet, unless `replace`; a pair set to 0 by hand has
 * kerning). A value of 0 takes away what is there; those go first, so a group keeps what another
 * of its letters needs.
 */
export const applyAutoKern = (p, values, { replace = false } = {}) => setKerns(p, [...values.filter(v => !v.value), ...values.filter(v => v.value)], (q, { left, right, value }) => {
  const L = q.glyphs[left].name; const R = q.glyphs[right].name;
  const now = kernFor(q, L, R);
  return (value ? !replace && (now.key !== null || now.value) : !replace || !now.value) ? null : [L, R, value];
});
