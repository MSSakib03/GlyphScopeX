// Make masters compatible (FontLab Matchmaker, Glyphs "Fix compatibility"): the same contours
// in the same order, each drawn the same way round and starting at the matching point, so a
// glyph can vary between them. Only reorders, reverses and rotates; never adds or moves points.

import { signedArea, reverseContour } from './outline';

const centre = (c) => { let x = 0; let y = 0; c.forEach(p => { x += p.x; y += p.y; }); return { x: x / c.length, y: y / c.length }; };
const kinds = (c) => c.map(p => (p.on ? 'o' : p.cubic ? 'c' : 'q')).join('');
const bbox = (cs) => { const pts = cs.flat(); const xs = pts.map(p => p.x); const ys = pts.map(p => p.y); return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) }; };
// positions inside the glyph's box, 0…1, so a bold and a light master can be compared
const rel = (p, b) => ({ x: (p.x - b.x0) / Math.max(1, b.x1 - b.x0), y: (p.y - b.y0) / Math.max(1, b.y1 - b.y0) });

/** Rotate a contour so it starts at index k (a contour starts at an on-curve point). */
const rotate = (c, k) => [...c.slice(k), ...c.slice(0, k)];

/**
 * Match `other` to `ref` (both a glyph's contours). Returns { contours, changed } or null when
 * they can't be matched by reordering, reversing and rotating.
 */
export const matchContours = (ref, other) => {
  if (ref.length !== other.length) return null;
  const rb = bbox(ref); const ob = bbox(other);
  const refC = ref.map(c => rel(centre(c), rb));
  const othC = other.map(c => rel(centre(c), ob));
  // pair contours: same point count first, then nearest relative centre (greedy, closest pairs first)
  const pairs = [];
  ref.forEach((rc, i) => other.forEach((oc, j) => {
    if (rc.length !== oc.length) return;
    pairs.push({ i, j, d: Math.hypot(refC[i].x - othC[j].x, refC[i].y - othC[j].y) });
  }));
  pairs.sort((a, b) => a.d - b.d);
  const toOther = new Array(ref.length).fill(-1); const usedO = new Set();
  pairs.forEach(({ i, j }) => { if (toOther[i] < 0 && !usedO.has(j)) { toOther[i] = j; usedO.add(j); } });
  if (toOther.some(j => j < 0)) return null;
  let changed = toOther.some((j, i) => j !== i);
  const out = ref.map((rc, i) => {
    let c = other[toOther[i]];
    // same direction
    if (Math.sign(signedArea(rc)) !== Math.sign(signedArea(c)) && signedArea(c) !== 0) { c = reverseContour(c); changed = true; }
    const want = kinds(rc);
    // the rotation whose point kinds match and whose points sit closest to the reference's
    const rcb = bbox([rc]); const ccb = bbox([c]);
    let best = null;
    for (let k = 0; k < c.length; k++) {
      const r = rotate(c, k);
      if (kinds(r) !== want) continue;
      let d = 0;
      for (let q = 0; q < r.length; q++) { const a = rel(rc[q], rcb); const b = rel(r[q], ccb); d += Math.hypot(a.x - b.x, a.y - b.y); }
      if (!best || d < best.d - 1e-9) best = { k, d };
    }
    if (!best) return null;
    if (best.k) { c = rotate(c, best.k); changed = true; }
    return c;
  });
  if (out.some(c => !c)) return null;
  return { contours: out, changed };
};

/**
 * Contours of the same kind that stand in another order than in `ref` (a dot listed before its
 * stem), put in order by their places; null when the order is right already or not clearly wrong.
 */
const sameOrder = (ref, other) => {
  if (ref.length < 2) return null;
  const rb = bbox(ref); const ob = bbox(other); const refC = ref.map(c => rel(centre(c), rb)); const othC = other.map(c => rel(centre(c), ob)); const far = (i, j) => Math.hypot(refC[i].x - othC[j].x, refC[i].y - othC[j].y);
  const pairs = ref.flatMap((_, i) => other.map((__, j) => ({ i, j, d: far(i, j) }))).filter(({ i, j }) => kinds(ref[i]) === kinds(other[j])).sort((a, b) => a.d - b.d);
  const to = new Array(ref.length).fill(-1); const used = new Set(); pairs.forEach(({ i, j }) => { if (to[i] < 0 && !used.has(j)) { to[i] = j; used.add(j); } });
  if (to.some(j => j < 0) || to.every((j, i) => j === i)) return null;
  const sum = (at) => ref.reduce((s, _, i) => s + far(i, at(i)), 0);
  return sum(i => to[i]) < sum(i => i) * 0.6 ? to.map(j => other[j]) : null;
};

/**
 * Match every glyph that doesn't fit the default master, in every other master.
 * @param {object[]} projects   the masters
 * @returns {{ projects: object[], fixed: string[], left: string[] }}
 */
export const matchMasters = (projects, defaultIndex = 0) => {
  const base = projects[defaultIndex];
  const fixed = new Set(); const left = new Set();
  const next = projects.map((p, m) => {
    if (m === defaultIndex) return p;
    const at = new Map(p.glyphs.map((g, i) => [g.name, i]));
    let glyphs = null;
    base.glyphs.forEach((g) => {
      if (g.removed || g.components?.length || !g.contours.length) return;
      const oi = at.get(g.name);
      if (oi === undefined) return;
      const o = p.glyphs[oi];
      if (o.components?.length) return;
      const same = o.contours.length === g.contours.length && o.contours.every((c, i) => kinds(c) === kinds(g.contours[i]));
      const swapped = same ? sameOrder(g.contours, o.contours) : null;
      if (same && !swapped) return;
      const r = same ? { contours: swapped, changed: true } : matchContours(g.contours, o.contours);
      if (!r || !r.changed) { left.add(g.name); return; }
      glyphs ||= p.glyphs.slice();
      glyphs[oi] = { ...o, contours: r.contours, edited: true, instructions: null };
      fixed.add(g.name);
    });
    return glyphs ? { ...p, glyphs } : p;
  });
  return { projects: next, fixed: [...fixed].filter(n => !left.has(n)), left: [...left] };
};
