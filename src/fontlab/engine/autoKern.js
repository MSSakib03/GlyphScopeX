// Kerning worked out from the shapes (FontLab's Autokern, in the spirit of optical kerning): for
// each pair, the white between the facing sides is measured band by band, the closest part counts
// most, and the pair is kerned so its white matches the white between two straight-sided letters.
// Works for any script; in right-to-left scripts the first glyph of a pair stands on the right.

import { sideProfile } from './kernGroups';
import { kernFor, setKern } from './kerning';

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

/**
 * Kerning values for pairs of glyphs.
 * @param {Array<[number, number]>} pairs  glyph ids in reading order
 * @param opts {
 *   resolve(p, gid) → contours, bottom, top (font units),
 *   target?: white to aim for (default: the gap of the reference pair, or the median gap),
 *   reference?: [gid, gid] two straight-sided letters (H H, n n, ন ন…),
 *   strength = 0.8, min = upm/100 (smaller values are left out), max = upm/4,
 *   zeros = false (give measured pairs that need nothing as 0 instead of leaving them out),
 *   rtl?(gid) → boolean
 * }
 * @returns {{ left: number, right: number, value: number }[]}
 */
export const autoKernValues = (p, pairs, { resolve, bottom, top, target = null, reference = null, strength = 0.8, min = null, max = null, zeros = false, rtl = () => false } = {}) => {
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
  const gapOf = (a, b) => { const A = prof(a); const B = prof(b); if (!A || !B) return null; return rtl(a) ? pairGap(B, A) : pairGap(A, B); };
  let aim = target;
  if (aim === null && reference) aim = gapOf(reference[0], reference[1]);
  if (aim === null) {
    const all = pairs.map(([a, b]) => gapOf(a, b)).filter(v => v !== null).sort((x, y) => x - y);
    aim = all.length ? all[Math.floor(all.length / 2)] : null;
  }
  if (aim === null) return [];
  const lo = min ?? Math.max(2, r(p.upm / 100)); const hi = max ?? r(p.upm / 4);
  const out = [];
  pairs.forEach(([a, b]) => {
    const gap = gapOf(a, b);
    if (gap === null) return;
    let v = (aim - gap) * strength;
    // closing a gap is trusted more than opening one (round against round is fine as it is)
    // and opened only a little: touching diagonals (A A, V V) read fine slightly close
    if (v > 0) v = Math.min(v * 0.5, p.upm * 0.03);
    v = Math.max(-hi, Math.min(hi, r(v / 5) * 5));
    if (Math.abs(v) >= lo) out.push({ left: a, right: b, value: v }); else if (zeros) out.push({ left: a, right: b, value: 0 });
  });
  return out;
};

/**
 * Write the values (only pairs with no kerning yet, unless `replace`; a pair set to 0 by hand has
 * kerning). A value of 0 takes away what is there; those go first, so a group keeps what another
 * of its letters needs.
 */
export const applyAutoKern = (p, values, { replace = false } = {}) => [...values.filter(v => !v.value), ...values.filter(v => v.value)].reduce((acc, { left, right, value }) => {
  const L = acc.glyphs[left].name; const R = acc.glyphs[right].name;
  const now = kernFor(acc, L, R);
  if (value ? !replace && (now.key !== null || now.value) : !replace || !now.value) return acc;
  return setKern(acc, L, R, value);
}, p);
