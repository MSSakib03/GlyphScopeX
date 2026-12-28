// Stems: the strokes a letter is built of, found in plain outlines (FontLab 9's Stem tool). A stem
// is the ink between two facing edges; its edges can be moved together or apart without redrawing.
//
// `axis` is the direction the stem is measured in: 'x' for an upright stroke, 'y' for a level one.

import { explicitImplied, movingSet, nearestSegment, keyOf } from '../editorOps';
import { toSegments } from './contourOps';
import { exactBounds } from './outline';
import { perFont } from './perFont';

const r = Math.round;
const other = (axis) => (axis === 'x' ? 'y' : 'x');

// an outline segment by segment, with the box of its points: one outline is looked through many times
const flattened = new WeakMap();
const flat = (contours) => {
  const had = flattened.get(contours); if (had) return had;
  const segs = contours.flatMap(c => toSegments(c).map((s) => {
    let x0 = Infinity; let x1 = -Infinity; let y0 = Infinity; let y1 = -Infinity;
    for (const { x, y } of s.P) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    return { s, x: [x0, x1], y: [y0, y1], steps: 0, lines: null };
  }));
  segs.asked = { x: 0, y: 0 }; segs.rows = {}; flattened.set(contours, segs); return segs;
};
const ROWS = 32;
/** The segments that can reach the line at `v`: an outline that is asked often has them sorted into rows (or columns), each in their order. */
const near = (segs, o, v) => {
  if (segs.asked[o]++ < 4) return segs; let rows = segs.rows[o];
  if (!rows) {
    let lo = Infinity; let hi = -Infinity; for (const s of segs) { if (s[o][0] < lo) lo = s[o][0]; if (s[o][1] > hi) hi = s[o][1]; }
    rows = segs.rows[o] = { lo, hi, k: hi > lo ? (ROWS - 1) / (hi - lo) : 0, lists: Array.from({ length: ROWS }, () => []) };
    for (const s of segs) for (let i = Math.floor((s[o][0] - lo) * rows.k), till = Math.floor((s[o][1] - lo) * rows.k); i <= till; i++) rows.lists[i].push(s);
  }
  return v >= rows.lo && v <= rows.hi ? rows.lists[Math.floor((v - rows.lo) * rows.k)] : [];
};
const shares = new Map(); // steps → what each point of a curve gives at each of them: [of a cubic, of a quadratic]
const sharesOf = (steps) => {
  if (!shares.has(steps)) { const c = []; const q = []; for (let k = 0; k <= steps; k++) { const t = k / steps; const u = 1 - t; c.push(u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t); q.push(u * u, 2 * u * t, t * t); } shares.set(steps, [c, q]); }
  return shares.get(steps);
};
/** A segment as short lines, made when a line first comes near it. */
const linesOf = (seg, steps) => {
  if (seg.steps === steps) return seg.lines; const { kind, P } = seg.s; const x = []; const y = []; const [a, b, c, d] = P;
  if (kind === 'line') { x.push(a.x, b.x); y.push(a.y, b.y); } else if (kind === 'cubic') {
    const w = sharesOf(steps)[0]; for (let i = 0; i < w.length; i += 4) { x.push(w[i] * a.x + w[i + 1] * b.x + w[i + 2] * c.x + w[i + 3] * d.x); y.push(w[i] * a.y + w[i + 1] * b.y + w[i + 2] * c.y + w[i + 3] * d.y); }
  } else { const w = sharesOf(steps)[1]; for (let i = 0; i < w.length; i += 3) { x.push(w[i] * a.x + w[i + 1] * b.x + w[i + 2] * c.x); y.push(w[i] * a.y + w[i + 1] * b.y + w[i + 2] * c.y); } }
  seg.steps = steps; seg.lines = { x, y }; return seg.lines;
};

/** The ink a straight line passes through: [[from, to], …]. axis 'x' looks along the level line y = at. */
export const inkSpans = (contours, axis, at, steps = 24) => {
  const v = at + 0.07; // off the grid, so a line never runs along an edge
  const o = other(axis); const way = axis === 'x' ? 1 : -1; const hits = [];
  for (const s of near(flat(contours), o, v)) {
    if (s[o][0] > v || s[o][1] < v) continue;
    const lines = linesOf(s, steps); const A = lines[axis]; const B = lines[o];
    for (let k = 0; k + 1 < A.length; k++) {
      const d = B[k + 1] - B[k]; if (!d) continue;
      const u = (v - B[k]) / d; if (u >= 0 && u < 1) hits.push([A[k] + (A[k + 1] - A[k]) * u, Math.sign(d) * way]);
    }
  }
  // ink is where the outline winds round, so shapes that overlap or touch are one stretch
  const out = []; let wind = 0; let from = 0;
  hits.sort((a, b) => a[0] - b[0]).forEach(([p, turn]) => {
    const was = wind; wind += turn;
    if (!was) from = p;
    else if (!wind) { const last = out[out.length - 1]; if (last && from - last[1] <= 0.5) last[1] = p; else if (p - from > 0.5) out.push([from, p]); }
  });
  return out;
};

/** The points of the edge that passes (x, y): the segment there and what runs on along the same line. */
const edgeKeys = (contours, x, y, axis, tol) => {
  const near = nearestSegment(contours, x, y);
  if (!near) return new Set();
  const c = contours[near.ci]; const n = c.length; const at = axis === 'x' ? x : y;
  const close = (i) => Math.abs(c[i][axis] - at) <= tol;
  const pts = near.seg.pts;
  const idx = new Set(near.seg.kind === 'line' ? pts : pts.filter(close));
  if (!idx.size) idx.add(near.t < 0.5 ? pts[0] : pts[pts.length - 1]);
  // carry on both ways while the outline stays on the edge
  [[pts[pts.length - 1], 1], [pts[0], -1]].forEach(([from, d]) => {
    if (!idx.has(from)) return;
    for (let k = 1; k < n; k++) { const i = (from + d * k + n * k) % n; if (!close(i)) break; idx.add(i); }
  });
  // a handle never moves without its point
  const on = [...idx].filter(i => c[i].on);
  return movingSet(contours, new Set((on.length ? on : [...idx]).map(i => keyOf(near.ci, i))));
};

/**
 * The stem at a point of the ink, or null. `contours` must be explicit (see `explicitContours`).
 * @returns {{ axis, lo, hi, width, at, loKeys: Set, hiKeys: Set } | null}
 */
export const stemAt = (contours, x, y) => {
  const span = (axis, at, v) => inkSpans(contours, axis, at).find(([a, b]) => v >= a && v <= b) || null;
  const h = span('x', y, x); const v = span('y', x, y);
  if (!h || !v) return null;
  const axis = h[1] - h[0] <= v[1] - v[0] ? 'x' : 'y';
  const [lo, hi] = axis === 'x' ? h : v;
  const width = hi - lo;
  const tol = Math.min(width * 0.25, 40);
  const at = axis === 'x' ? y : x;
  const P = (e) => (axis === 'x' ? [e, y] : [x, e]);
  const loKeys = edgeKeys(contours, ...P(lo), axis, tol);
  const hiKeys = new Set([...edgeKeys(contours, ...P(hi), axis, tol)].filter(k => !loKeys.has(k)));
  return loKeys.size && hiKeys.size ? { axis, lo, hi, width, at, loKeys, hiKeys } : null;
};

/** The same for a hand that aims at an edge: a place up to `reach` outside the ink still finds the stroke beside it. */
export const stemNear = (contours, x, y, reach = 0) => stemAt(contours, x, y) || (reach > 0 ? [0.35, 0.7, 1].flatMap(k => [[k, 0], [-k, 0], [0, k], [0, -k]]).reduce((got, [dx, dy]) => {
  if (got) return got; const st = stemAt(contours, x + dx * reach, y + dy * reach); if (!st) return null;
  const v = st.axis === 'x' ? x : y; return (v < st.lo || v > st.hi) && Math.min(Math.abs(v - st.lo), Math.abs(v - st.hi)) <= reach ? st : null; // (beside the stroke, not past its end)
}, null) : null);

/** Contours with the implied points written out, as the stem functions need them. */
export const explicitContours = (contours) => (contours.some(c => explicitImplied(c).length !== c.length) ? contours.map(explicitImplied) : contours);

/** Move a stem's two edges by dLo and dHi along its axis. */
export const moveEdges = (contours, stem, dLo, dHi) => {
  const a = stem.axis;
  return contours.map((c, ci) => c.map((p, pi) => {
    const k = keyOf(ci, pi); const d = stem.loKeys.has(k) ? dLo : stem.hiKeys.has(k) ? dHi : 0;
    return d ? { ...p, [a]: r(p[a] + d) } : p;
  }));
};

/** Give a stem another thickness; `from` says which side stays: 'centre' (both move), 'lo' or 'hi'. */
export const setStemWidth = (contours, stem, width, from = 'centre') => {
  const d = r(Math.max(1, width) - stem.width);
  if (!d) return contours;
  if (from === 'lo') return moveEdges(contours, stem, 0, d);
  if (from === 'hi') return moveEdges(contours, stem, -d, 0);
  const half = r(d / 2);
  return moveEdges(contours, stem, -half, d - half);
};

// the widths of one glyph's straight stretches, kept per outline so only edited glyphs are measured again
const measured = new WeakMap();
const glyphStems = (contours, upm) => {
  if (measured.has(contours)) return measured.get(contours);
  const out = { x: new Set(), y: new Set() };
  const pts = contours.flat(); const step = upm * 0.02;
  if (pts.length) {
    ['x', 'y'].forEach((axis) => {
      const o = other(axis); const vals = pts.map(p => p[o]);
      const lo = Math.min(...vals); const hi = Math.max(...vals);
      [0.2, 0.35, 0.5, 0.65, 0.8].forEach((k) => {
        const at = lo + (hi - lo) * k;
        const here = inkSpans(contours, axis, at, 12); const next = inkSpans(contours, axis, at + step, 12);
        here.forEach(([a, b]) => {
          const w = b - a;
          if (w < upm * 0.012 || w > upm * 0.3) return;
          // both edges stay put a little further on: a stem, not a slice through a curve or a slant
          if (next.some(([c, d]) => Math.abs(c - a) < step * 0.3 && Math.abs(d - b) < step * 0.3)) out[axis].add(r(w));
        });
      });
    });
  }
  measured.set(contours, out);
  return out;
};

/** The stem widths the font uses most: { x: [{ w, n }], y: [{ w, n }] }, most used first (n = glyphs). */
export const commonStems = (p, { most = 5, glyphs = 120 } = {}) => stemsKept(p, `${most} ${glyphs} ${p.upm}`);
const stemsKept = perFont((p, key) => {
  const [most, glyphs] = key.split(' ').map(Number);
  const count = { x: new Map(), y: new Map() };
  p.glyphs.filter(g => !g.removed && g.contours?.length).slice(0, glyphs).forEach((g) => {
    const s = glyphStems(g.contours, p.upm);
    ['x', 'y'].forEach(a => s[a].forEach(w => count[a].set(w, (count[a].get(w) || 0) + 1)));
  });
  const tidy = (m) => {
    const out = []; const near = p.upm * 0.006;
    [...m].sort((a, b) => b[1] - a[1] || a[0] - b[0]).forEach(([w, n]) => { const hit = out.find(q => Math.abs(q.w - w) <= near); if (hit) hit.n += n; else out.push({ w, n }); });
    return out.filter(q => q.n > 1).sort((a, b) => b.n - a.n).slice(0, most);
  };
  return { x: tidy(count.x), y: tidy(count.y) };
});

/** The next thicker (dir 1) or thinner (-1) usual width; ten units on when there is none. */
export const nextStem = (list, width, dir) => {
  const ws = list.map(q => q.w).sort((a, b) => a - b);
  const hit = dir > 0 ? ws.find(w => w > width + 0.5) : ws.reverse().find(w => w < width - 0.5);
  return hit ?? Math.max(1, r(width) + 10 * dir);
};

/**
 * How thick the ink is all along the outline (FontLab's coloured quick measurement): at even steps,
 * the distance straight across to the opposite edge. The ends of strokes, where that distance is the
 * stroke's length, are left out.
 * @returns {{ rays: { x, y, nx, ny, w }[], min, max, step }}
 */
export const thicknessMap = (contours, step = 12) => {
  const lines = contours.filter(c => c.length > 2).map((c) => {
    const pts = [];
    toSegments(c).forEach((s) => {
      const n = s.kind === 'line' ? 1 : 10; const P = s.P;
      for (let k = 0; k < n; k++) {
        const t = k / n; const u = 1 - t;
        const at = (a) => (s.kind === 'line' ? P[0][a] : s.kind === 'quad' ? u * u * P[0][a] + 2 * u * t * P[1][a] + t * t * P[2][a] : u ** 3 * P[0][a] + 3 * u * u * t * P[1][a] + 3 * u * t * t * P[2][a] + t ** 3 * P[3][a]);
        pts.push({ x: at('x'), y: at('y') });
      }
    });
    return pts;
  });
  // (each edge as four numbers in a row: a whole font is looked at in this way)
  const E = new Float64Array(4 * lines.reduce((n, pts) => n + pts.length, 0)); let at4 = 0; lines.forEach(pts => pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]; E[at4++] = p.x; E[at4++] = p.y; E[at4++] = q.x; E[at4++] = q.y; }));
  const inside = (x, y) => { let hit = false; for (let i = 0; i < E.length; i += 4) { const ay = E[i + 1]; const by = E[i + 3]; if ((ay > y) !== (by > y) && x < ((E[i + 2] - E[i]) * (y - ay)) / (by - ay) + E[i]) hit = !hit; } return hit; };
  const across = (x, y, nx, ny) => {
    let best = Infinity;
    for (let i = 0; i < E.length; i += 4) {
      const ax = E[i]; const ay = E[i + 1]; const ex = E[i + 2] - ax; const ey = E[i + 3] - ay; const d = nx * ey - ny * ex;
      if (Math.abs(d) < 1e-9) continue;
      const u = ((ax - x) * ny - (ay - y) * nx) / d; if (!(u >= 0 && u <= 1)) continue;
      const t = ((ax - x) * ey - (ay - y) * ex) / d; if (t > 1 && t < best) best = t;
    }
    return best;
  };
  let rays = [];
  lines.forEach((pts) => {
    let left = step / 2; const mine = [];
    pts.forEach((a, i) => {
      const b = pts[(i + 1) % pts.length]; const len = Math.hypot(b.x - a.x, b.y - a.y);
      if (!len) return;
      const tx = (b.x - a.x) / len; const ty = (b.y - a.y) / len;
      let d = left;
      for (; d < len; d += step) {
        const x = a.x + tx * d; const y = a.y + ty * d;
        const side = inside(x + ty * 0.6, y - tx * 0.6) ? 1 : -1;
        const nx = ty * side; const ny = -tx * side;
        const w = across(x, y, nx, ny);
        if (Number.isFinite(w)) mine.push({ x, y, nx, ny, w });
      }
      left = d - len;
    });
    // where strokes meet the distance jumps from one ray to the next: that says nothing about a stroke
    const jump = (a, b) => Math.abs(a.w - b.w) > 0.3 * Math.min(a.w, b.w);
    rays.push(...mine.filter((q, i) => !(jump(q, mine[(i + 1) % mine.length]) && jump(q, mine[(i - 1 + mine.length) % mine.length]))));
  });
  if (!rays.length) return { rays, min: 0, max: 0, step };
  const ws = rays.map(q => q.w).sort((a, b) => a - b);
  const usual = ws[Math.floor(ws.length * 0.35)];
  rays = rays.filter(q => q.w <= usual * 3);
  const kept = rays.map(q => q.w).sort((a, b) => a - b);
  return { rays, min: kept[Math.floor(kept.length * 0.06)], max: kept[Math.floor((kept.length - 1) * 0.94)], step };
};

/** Colour of a thickness between the thinnest (blue) and the thickest (red); one green when they are alike. */
export const thicknessHue = (w, min, max) => (max - min < Math.max(3, min * 0.05) ? 140 : r(220 - 220 * Math.max(0, Math.min(1, (w - min) / (max - min)))));

/** Work a value out once for each outline (a letter in twenty conjuncts is looked at once). */
export const perOutline = (fn) => { const kept = new WeakMap(); return (contours) => { if (!kept.has(contours)) kept.set(contours, fn(contours)); return kept.get(contours); }; };

/**
 * The upright strokes a letter begins and ends with: { left, right }, each [from, to] or null.
 * An upright stroke keeps its place over most of the rows between the headline and the foot; the one
 * a letter begins with may be short, as in দ and ছ, and stand only under the headline.
 */
export const outerStems = perOutline((contours) => {
  const b = exactBounds(contours);
  if (!b) return { left: null, right: null };
  const w = b.xMax - b.xMin; const h = b.yMax - b.yMin; const rows = 15;
  const near = 0.03 * w;
  const steadyIn = (from, to) => {
    const spans = Array.from({ length: rows }, (_, i) => inkSpans(contours, 'x', b.yMin + h * (from + ((to - from) * i) / (rows - 1))).filter(([lo, hi]) => hi - lo < 0.4 * w));
    const steady = [];
    spans.flat().forEach(([lo, hi]) => {
      if (steady.some(s => Math.abs(s[0] - lo) < near && Math.abs(s[1] - hi) < near)) return;
      const same = spans.filter(row => row.some(([a, c]) => Math.abs(a - lo) < near && Math.abs(c - hi) < near)).length;
      if (same >= rows * 0.5) steady.push([r(lo), r(hi)]);
    });
    return steady.sort((p, q) => p[0] - q[0]);
  };
  const begins = (s) => (s && s[0] - b.xMin < 0.3 * w && s[1] - b.xMin < 0.5 * w ? s : null);
  const steady = steadyIn(0.12, 0.74);
  const last = steady[steady.length - 1];
  return {
    left: begins(steady[0]) || begins(steadyIn(0.55, 0.85)[0]),
    right: last && b.xMax - last[1] < 0.3 * w && last[0] - b.xMin > 0.4 * w ? last : null,
  };
});

/** About how thick an outline's strokes are: a stroke's area is its width times its length, half its outline. */
export const strokeWeight = (contours) => {
  let area = 0; let around = 0;
  contours.forEach((c) => c.forEach((p, i) => { const q = c[(i + 1) % c.length]; area += p.x * q.y - q.x * p.y; around += Math.hypot(q.x - p.x, q.y - p.y); }));
  return around ? Math.abs(area) / around : 0;
};

/** The thickness of a letter's straight stems and bars, each once: { x: [upright ones], y: [level ones] }. */
export const evenStemWidths = (contours, upm) => { const s = glyphStems(contours, upm); return { x: [...s.x], y: [...s.y] }; };
