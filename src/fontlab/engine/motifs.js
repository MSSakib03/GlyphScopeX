// Patterns along a line: beads, leaves, rope, waves and the like, or a shape of one's own from a
// glyph, repeated along a stroke and bent with it. A pattern is a brush with a `motif`.
//
// A motif is drawn in a box one repeat wide (u: 0–1 along the line) and one brush wide (v: −½–½
// across it). `aspect`: how long a repeat is in brush widths. `rails` run through unbroken: the
// middle v at u and the thickness, both in brush widths.

import { fitLoop } from './curveFit';

const K = 0.5523;
const P = (x, y, on = true) => ({ x, y, on, ...(on ? {} : { cubic: true }) });
const oval = (cx, cy, rx, ry = rx, a = 0) => {
  const c = Math.cos(a); const s = Math.sin(a); const at = (x, y, on) => P(cx + c * x - s * y, cy + s * x + c * y, on);
  return [at(0, ry), at(rx * K, ry, false), at(rx, ry * K, false), at(rx, 0), at(rx, -ry * K, false), at(rx * K, -ry, false), at(0, -ry), at(-rx * K, -ry, false), at(-rx, -ry * K, false), at(-rx, 0), at(-rx, ry * K, false), at(-rx * K, ry, false)];
};
const back = (c) => [c[0], ...c.slice(1).reverse()];
/** A leaf from (x, y), `len` long and `wide` across, pointing at `deg`; x runs `asp` times as long as y. */
const leaf = (x, y, len, wide, deg, asp) => {
  const a = (deg * Math.PI) / 180; const c = Math.cos(a); const s = Math.sin(a); const at = (l, w, on) => P(x + (c * l - s * w) / asp, y + s * l + c * w, on);
  return [at(0, 0), at(len * 0.3, wide * 0.7, false), at(len * 0.75, wide * 0.55, false), at(len, 0), at(len * 0.75, -wide * 0.55, false), at(len * 0.3, -wide * 0.7, false)];
};
const TAU = Math.PI * 2;

export const MOTIFS = [
  { id: 'beads', name: 'Beads', aspect: 1.15, shapes: () => [oval(0.5, 0, 0.42, 0.48)] },
  { id: 'dashes', name: 'Dashes', aspect: 2.4, shapes: () => [[P(0.12, 0.5), P(0.88, 0.5), P(0.88, -0.5), P(0.12, -0.5)]] },
  { id: 'diamonds', name: 'Diamonds', aspect: 1.1, shapes: () => [[P(0.03, 0), P(0.5, 0.5), P(0.97, 0), P(0.5, -0.5)]] },
  { id: 'beaddiamond', name: 'Bead and diamond', aspect: 1.9, shapes: () => [[P(0.02, 0), P(0.32, 0.5), P(0.62, 0), P(0.32, -0.5)], oval(0.81, 0, 0.1, 0.19)] },
  { id: 'wave', name: 'Wave', aspect: 2.2, rails: [{ v: (u) => 0.36 * Math.sin(u * TAU), w: 0.28 }], shapes: () => [] },
  { id: 'braid', name: 'Braid', aspect: 2, rails: [{ v: (u) => 0.36 * Math.sin(u * TAU), w: 0.2 }, { v: (u) => -0.36 * Math.sin(u * TAU), w: 0.2 }], shapes: () => [oval(0.25, 0, 0.055, 0.11), oval(0.75, 0, 0.055, 0.11)] },
  { id: 'rope', name: 'Rope', aspect: 0.62, shapes: () => [[P(-0.32, -0.5), P(0.1, -0.5, false), P(0.05, 0.12, false), P(0.62, 0.5), P(1.12, 0.5), P(0.72, 0.2, false), P(0.85, -0.42, false), P(0.18, -0.5)]] },
  { id: 'chain', name: 'Chain', aspect: 1.35, shapes: () => [oval(0.5, 0, 0.56, 0.48), back(oval(0.5, 0, 0.38, 0.26))] },
  { id: 'leaves', name: 'Leaves', aspect: 1.1, rails: [{ v: () => 0, w: 0.09 }], shapes: () => [leaf(0.02, 0, 0.62, 0.2, 42, 1.1), leaf(0.5, 0, 0.62, 0.2, -42, 1.1)] },
  { id: 'vine', name: 'Vine', aspect: 2.6, rails: [{ v: (u) => 0.17 * Math.sin(u * TAU), w: 0.085 }], shapes: () => [leaf(0.2, 0.16, 0.46, 0.17, 48, 2.6), leaf(0.7, -0.16, 0.46, 0.17, -48, 2.6), oval(0.47, 0.3, 0.05, 0.13), oval(0.97, -0.3, 0.05, 0.13), leaf(0.3, 0.17, 0.3, 0.1, 5, 2.6), leaf(0.8, -0.17, 0.3, 0.1, -5, 2.6)] },
  { id: 'scallops', name: 'Scallops', aspect: 1, rails: [{ v: () => -0.36, w: 0.28 }], shapes: () => [[P(0, -0.4), P(0, 0.2, false), P(0.22, 0.5, false), P(0.5, 0.5), P(0.78, 0.5, false), P(1, 0.2, false), P(1, -0.4)]] },
  { id: 'teeth', name: 'Zigzag', aspect: 1, rails: [{ v: () => -0.36, w: 0.28 }], shapes: () => [[P(0, -0.4), P(0.5, 0.5), P(1, -0.4)]] },
  { id: 'stars', name: 'Stars', aspect: 1.2, shapes: () => [Array.from({ length: 10 }, (_, i) => { const r = i % 2 ? 0.2 : 0.5; const a = Math.PI / 2 - (i * Math.PI) / 5; return P(0.5 + (r * Math.cos(a)) / 1.2, r * Math.sin(a)); })] },
];
const byId = (id) => MOTIFS.find(m => m.id === id) || null;

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
/** Where a share of a line is and which way it runs, from a line of close points. */
const along = (pts) => {
  const s = [0]; for (let i = 1; i < pts.length; i++) s.push(s[i - 1] + dist(pts[i], pts[i - 1]));
  const total = s[s.length - 1];
  const at = (d) => { const q = Math.max(0, Math.min(total, d)); let lo = 0; let hi = s.length - 2; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (s[m] <= q) lo = m; else hi = m - 1; } const g = s[lo + 1] - s[lo] || 1; const t = (q - s[lo]) / g; return { x: pts[lo].x + (pts[lo + 1].x - pts[lo].x) * t, y: pts[lo].y + (pts[lo + 1].y - pts[lo].y) * t }; };
  /** The place at `d` along and `v` across; past an end it goes straight on. */
  const place = (d, v, soft) => {
    const p = at(d); const a = at(d - soft); const b = at(d + soft); const L = dist(a, b) || 1; const t = { x: (b.x - a.x) / L, y: (b.y - a.y) / L };
    const over = d < 0 ? d : d > total ? d - total : 0;
    return { x: p.x + t.x * over - t.y * v, y: p.y + t.y * over + t.x * v };
  };
  return { total, place };
};

/** A shape of one's own, from a glyph, as a motif: its ink fills the box. */
export const motifFrom = (contours) => {
  const pts = (contours || []).flat(); if (!pts.length) return null;
  const x0 = Math.min(...pts.map(p => p.x)); const x1 = Math.max(...pts.map(p => p.x)); const y0 = Math.min(...pts.map(p => p.y)); const y1 = Math.max(...pts.map(p => p.y));
  const w = x1 - x0; const h = y1 - y0; if (!w || !h) return null;
  const quad = contours.map(c => c.map(p => ({ ...p, x: (p.x - x0) / w, y: (p.y - y0) / h - 0.5 })));
  return { aspect: (w / h) * 1.08, shapes: () => quad.map(c => c.map(p => ({ ...p, x: 0.04 + p.x * 0.92 }))) };
};

/**
 * A pattern along a line, not yet joined: `repeats`, the contours of each in order, and `rails`, a contour each.
 * @param size  how wide it is; `gap` (−50…200 %) room between repeats; `shapeOf(name)` contours of a glyph
 */
export const patternPieces = (points, size, { motif, gap = 0 }, { shapeOf = null } = {}) => {
  const m = String(motif).startsWith('glyph:') ? motifFrom(shapeOf?.(motif.slice(6))) || byId('beads') : byId(motif);
  const pts = points.filter((p, i) => i === 0 || dist(p, points[i - 1]) > 1e-6);
  if (!m || !pts.length || size <= 0) return { repeats: [], rails: [] };
  if (pts.length < 2 || dist(pts[0], pts[pts.length - 1]) < size * 0.05 && pts.length < 4) return { repeats: [m.shapes().map(c => c.map(p => ({ ...p, x: pts[0].x + (p.x - 0.5) * m.aspect * size, y: pts[0].y + p.y * size })))], rails: [] };
  const { total, place } = along(pts); const len = m.aspect * size; const step = Math.max(len * 0.2, len * (1 + gap / 100));
  const n = Math.max(1, Math.round(total / step)); const real = total / n; const own = gap > 0 ? (real * len) / step : real; const soft = Math.min(size * 0.35, total / 4);
  const repeats = [];
  for (let i = 0; i < n; i++) repeats.push(m.shapes().map(c => c.map(p => ({ ...p, ...place(i * real + (real - own) / 2 + p.x * own, p.y * size, soft) }))));
  const rails = (m.rails || []).map((q) => {
    const k = Math.max(8, n * 14); const side = (z) => Array.from({ length: k + 1 }, (_, i) => { const u = (i / k) * n; const e = 0.01; const dv = ((q.v(u + e) - q.v(u - e)) * size) / (2 * e * real); const w = (z * q.w * size * Math.hypot(1, dv)) / 2; return place(u * real, q.v(u) * size + w, soft); });
    const loop = [...side(1), ...side(-1).reverse()];
    return fitLoop(loop, { tolerance: Math.max(0.6, size * 0.01) }) || loop.map(p => ({ ...p, on: true }));
  });
  return { repeats, rails };
};
/** The same as one list of contours. */
export const patternAlong = (...args) => { const { repeats, rails } = patternPieces(...args); return [...repeats.flat(), ...rails]; };
