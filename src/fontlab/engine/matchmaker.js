// Make masters compatible (FontLab Matchmaker, Glyphs "Fix compatibility"): the same contours
// in the same order, each drawn the same way round and starting at the matching point, so a
// glyph can vary between them. Only reorders, reverses and rotates; never adds or moves points.

import { signedArea, reverseContour } from './outline';
import { fromSegments, ptAt, splitAny, toSegments } from './contourOps';

const kinds = (c) => c.map(p => (p.on ? 'o' : p.cubic ? 'c' : 'q')).join('');
const bbox = (cs) => { const pts = cs.flat(); const xs = pts.map(p => p.x); const ys = pts.map(p => p.y); return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) }; };
// positions inside the glyph's box, 0…1, so a bold and a light master can be compared
const rel = (p, b) => ({ x: (p.x - b.x0) / Math.max(1, b.x1 - b.x0), y: (p.y - b.y0) / Math.max(1, b.y1 - b.y0) });

/** Where a contour stands and how large it is, in the glyph's box: the inside of an o has the same middle as its outside. */
const place = (c, b) => { const own = bbox([c]); return [rel({ x: own.x0, y: own.y0 }, b), rel({ x: own.x1, y: own.y1 }, b)]; };
const apart = (a, b) => (Math.hypot(a[0].x - b[0].x, a[0].y - b[0].y) + Math.hypot(a[1].x - b[1].x, a[1].y - b[1].y)) / 2;

/** Rotate a contour so it starts at index k (a contour starts at an on-curve point). */
const rotate = (c, k) => [...c.slice(k), ...c.slice(0, k)];

/**
 * Match `other` to `ref` (both a glyph's contours). Returns { contours, changed } or null when
 * they can't be matched by reordering, reversing and rotating.
 */
export const matchContours = (ref, other) => {
  if (ref.length !== other.length) return null;
  const rb = bbox(ref); const ob = bbox(other);
  const refC = ref.map(c => place(c, rb));
  const othC = other.map(c => place(c, ob));
  // pair contours: same point count first, then nearest relative place and size (greedy, closest pairs first)
  const pairs = [];
  ref.forEach((rc, i) => other.forEach((oc, j) => {
    if (rc.length !== oc.length) return;
    pairs.push({ i, j, d: apart(refC[i], othC[j]) });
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
  const rb = bbox(ref); const ob = bbox(other); const refC = ref.map(c => place(c, rb)); const othC = other.map(c => place(c, ob)); const far = (i, j) => apart(refC[i], othC[j]);
  const pairs = ref.flatMap((_, i) => other.map((__, j) => ({ i, j, d: far(i, j) }))).filter(({ i, j }) => kinds(ref[i]) === kinds(other[j])).sort((a, b) => a.d - b.d);
  const to = new Array(ref.length).fill(-1); const used = new Set(); pairs.forEach(({ i, j }) => { if (to[i] < 0 && !used.has(j)) { to[i] = j; used.add(j); } });
  if (to.some(j => j < 0) || to.every((j, i) => j === i)) return null;
  const sum = (at) => ref.reduce((s, _, i) => s + far(i, at(i)), 0);
  return sum(i => to[i]) < sum(i => i) * 0.6 ? to.map(j => other[j]) : null;
};

const distance = (rc, rcb, c) => { const cb = bbox([c]); let d = 0; for (let q = 0; q < c.length; q++) { const a = rel(rc[q], rcb); const b = rel(c[q], cb); d += Math.hypot(a.x - b.x, a.y - b.y); } return d; };
/**
 * Contours that have the same points as those of `ref` one for one, but begin at another of them (a bar that starts at its
 * other corner would turn over between the two): each begun where its points lie as in `ref`. A glyph drawn the other way
 * round is turned first. Null when nothing is clearly wrong.
 */
export const sameStarts = (ref, other) => {
  if (!ref.length) return null;
  let from = other; const sized = ref.map((c, i) => [signedArea(c), signedArea(other[i])]).filter(([a, b]) => a && b);
  if (sized.length && sized.every(([a, b]) => (a < 0) !== (b < 0))) from = other.map(reverseContour);
  const out = from.map((c, i) => {
    const rc = ref[i]; const want = kinds(rc); const rcb = bbox([rc]); const now = kinds(c) === want ? distance(rc, rcb, c) : Infinity; let best = null;
    // (points of the default master and of this one never lie farther apart than this when they are the same ones)
    if (now < rc.length * 0.02) return c;
    for (let k = 1; k < c.length; k++) { const t = rotate(c, k); if (kinds(t) !== want) continue; const d = distance(rc, rcb, t); if (!best || d < best.d - 1e-9) best = { t, d }; }
    return best && best.d < now * 0.6 ? best.t : now < Infinity ? c : null;
  });
  return out.includes(null) || out.every((c, i) => c === other[i]) ? null : out;
};

/**
 * Whether a contour shrinks to little or turns over on the way from one outline to another with the same points, as they
 * stand for other places in it: halfway far less of it is left than either has. (A slit that closes in a heavier style
 * is no such thing: its points hardly move.)
 */
export const foldsBetween = (a, b) => {
  if (a === b || !a.length) return false; const known = folded.get(a) || folded.set(a, new WeakMap()).get(a);
  if (!known.has(b)) known.set(b, folding(a, b)); return known.get(b);
};
const folded = new WeakMap(); // (the pages of the Studio ask for every glyph after each change)
const folding = (a, b) => {
  const box = bbox(a); const least = 0.01 * (box.x1 - box.x0) * (box.y1 - box.y0);
  return a.some((c, i) => {
    const d = b[i]; const [A, B] = [signedArea(c), signedArea(d)]; const low = Math.min(Math.abs(A), Math.abs(B)); if (low <= least || distance(c, bbox([c]), d) < c.length * 0.25) return false;
    return [0.25, 0.5, 0.75].some(t => signedArea(c.map((p, k) => ({ x: p.x + (d[k].x - p.x) * t, y: p.y + (d[k].y - p.y) * t }))) * Math.sign(A) < low * 0.5);
  });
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
      const swapped = same ? sameOrder(g.contours, o.contours) : null; const begun = same ? sameStarts(g.contours, swapped || o.contours) : null;
      if (same && !swapped && !begun) return;
      const r = same ? { contours: begun || swapped, changed: true } : matchContours(g.contours, o.contours);
      if (!r || !r.changed) { left.add(g.name); return; }
      glyphs ||= p.glyphs.slice();
      glyphs[oi] = { ...o, contours: r.contours, edited: true, instructions: null };
      fixed.add(g.name);
    });
    return glyphs ? { ...p, glyphs } : p;
  });
  return { projects: next, fixed: [...fixed].filter(n => !left.has(n)), left: [...left] };
};

/** Where on a segment a point stands: { t, d }, d = how far off it is. */
const nearestOn = (seg, q) => {
  const off = (t) => { const w = ptAt(seg, t); return Math.hypot(w.x - q.x, w.y - q.y); };
  let t = 0; let d = Infinity; let step = 1 / 24;
  for (let k = 0; k <= 24; k++) { const e = off(k * step); if (e < d) { d = e; t = k * step; } }
  for (; step > 1e-4; step /= 2) for (const u of [t - step, t + step]) if (u > 0 && u < 1) { const e = off(u); if (e < d) { d = e; t = u; } }
  return { t, d };
};
const near = (a, b) => Math.abs(a.x - b.x) <= 1 && Math.abs(a.y - b.y) <= 1;
const alike = (a, b) => a.length === b.length && a.every((c, i) => kinds(c) === kinds(b[i]));
const kind = (q) => (q.on ? 'o' : q.cubic ? 'c' : 'q');
/**
 * A change that only gave an outline points on its curves, or took needless ones away, made in another
 * master too: the same points on the same part of the same curve. Null when the change did more than that.
 */
export const samePoints = (before, after, other) => {
  if (before.length !== after.length || !alike(before, other)) return null;
  const out = [];
  for (const [ci, now] of after.entries()) {
    if (alike([before[ci]], [now]) && now.every((q, i) => near(q, before[ci][i]))) { out.push(other[ci]); continue; }
    const was = toSegments(before[ci]); const there = toSegments(other[ci]);
    if (!was.length || was.length !== there.length) return null;
    const cuts = was.map(() => []);
    for (const q of now) {
      if (!q.on || was.some(s => near(s.P[0], q))) continue;
      let best = null; was.forEach((s, i) => { const e = nearestOn(s, q); if (!best || e.d < best.d) best = { i, ...e }; });
      if (best.d > 1) return null;
      cuts[best.i].push(best.t);
    }
    const cut = (segs) => fromSegments(segs.flatMap((s, i) => (cuts[i].length ? splitAny(s, cuts[i]) : [s])));
    const full = cut(was); const twin = cut(there); if (full.length !== twin.length) return null;
    // the points that are left, in their order round the contour
    const n = full.length; const fits = (q, i) => kind(q) === kind(full[i]) && near(q, full[i]);
    let got = null;
    for (let from = 0; from < n && !got; from++) {
      if (!fits(now[0], from)) continue;
      const take = []; let k = 0;
      for (const q of now) { while (k < n && !fits(q, (from + k) % n)) k++; if (k === n) break; take.push((from + k) % n); k++; }
      if (take.length === now.length) got = take;
    }
    if (!got) return null;
    out.push(got.map((i, k) => ({ ...now[k], x: Math.round(twin[i].x), y: Math.round(twin[i].y) })));
  }
  return out;
};
