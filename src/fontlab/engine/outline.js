// Outline helpers: bounds, transforms, direction, cubic → quadratic, SVG paths.
// A contour is [{ x, y, on, cubic? }]; off-curve points of a cubic segment carry cubic: true.

import { cubicToQuadratic } from './cu2qu';

export const IDENTITY = [1, 0, 0, 1, 0, 0]; // [a, b, c, d, e, f]: x' = a·x + c·y + e, y' = b·x + d·y + f

export const multiply = (m, n) => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
];

export const applyPoint = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

/** A matrix for: scale (sx, sy) and rotate (degrees) about (ox, oy), then move (dx, dy). */
export const makeMatrix = ({ sx = 1, sy = 1, rotate = 0, skewX = 0, ox = 0, oy = 0, dx = 0, dy = 0 } = {}) => {
  const r = (rotate * Math.PI) / 180;
  const cos = Math.cos(r); const sin = Math.sin(r);
  const k = Math.tan((skewX * Math.PI) / 180);
  let m = [1, 0, 0, 1, -ox, -oy];
  m = multiply([sx, 0, 0, sy, 0, 0], m);
  m = multiply([1, 0, k, 1, 0, 0], m);
  m = multiply([cos, sin, -sin, cos, 0, 0], m);
  m = multiply([1, 0, 0, 1, ox + dx, oy + dy], m);
  return m.map(v => (Math.abs(v) < 1e-12 ? 0 : v));
};

export const isIdentity = (m) => m.every((v, i) => Math.abs(v - IDENTITY[i]) < 1e-9);
export const flipsOrientation = (m) => m[0] * m[3] - m[1] * m[2] < 0;

export const transformContours = (contours, m) => {
  const [a, b, c, d, e, f] = m; const out = contours.map(k => k.map(p => ({ ...p, x: a * p.x + c * p.y + e, y: b * p.x + d * p.y + f })));
  return flipsOrientation(m) ? out.map(reverseContour) : out;
};

/** Reverse a contour's direction, keeping the first point first. */
export const reverseContour = (c) => (c.length < 2 ? c : [c[0], ...c.slice(1).reverse()]);

/** Signed area (positive = counter-clockwise in a y-up system), using on- and off-curve points. */
export const signedArea = (c) => {
  let a = 0;
  for (let i = 0; i < c.length; i++) { const p = c[i]; const q = c[(i + 1) % c.length]; a += p.x * q.y - q.x * p.y; }
  return a / 2;
};

/** A contour turned to the TrueType direction of an outer edge (clockwise), or of a hole. */
export const directed = (c, outer) => ((signedArea(c) < 0) === outer ? c : reverseContour(c));

export const boundsOfContours = (contours) => {
  let xMin = Infinity; let yMin = Infinity; let xMax = -Infinity; let yMax = -Infinity;
  contours.forEach(c => c.forEach(p => {
    if (p.x < xMin) xMin = p.x; if (p.x > xMax) xMax = p.x;
    if (p.y < yMin) yMin = p.y; if (p.y > yMax) yMax = p.y;
  }));
  return Number.isFinite(xMin) ? { xMin, yMin, xMax, yMax } : null;
};

/** A contour that begins on the curve: one of handles only gets the point midway between its last and first. */
const fromOn = (c) => {
  const start = c.findIndex(p => p.on); const z = c[c.length - 1];
  return start >= 0 ? [...c.slice(start), ...c.slice(0, start)] : [{ x: (c[0].x + z.x) / 2, y: (c[0].y + z.y) / 2, on: true }, ...c];
};

/** Bounds of the drawn curves (tighter than the control points when curves bulge less). */
export const exactBounds = (contours) => {
  let xMin = Infinity; let yMin = Infinity; let xMax = -Infinity; let yMax = -Infinity;
  const add = (x, y) => { if (x < xMin) xMin = x; if (x > xMax) xMax = x; if (y < yMin) yMin = y; if (y > yMax) yMax = y; };
  const quadExt = (a, b, c, axis) => {
    const den = a[axis] - 2 * b[axis] + c[axis];
    if (Math.abs(den) < 1e-9) return;
    const t = (a[axis] - b[axis]) / den;
    if (t > 0 && t < 1) { const u = 1 - t; add(u * u * a.x + 2 * u * t * b.x + t * t * c.x, u * u * a.y + 2 * u * t * b.y + t * t * c.y); }
  };
  const cubicExt = (p0, p1, p2, p3, axis) => {
    const a = -p0[axis] + 3 * p1[axis] - 3 * p2[axis] + p3[axis];
    const b = 2 * (p0[axis] - 2 * p1[axis] + p2[axis]);
    const c = p1[axis] - p0[axis];
    const roots = Math.abs(a) < 1e-9 ? (Math.abs(b) < 1e-9 ? [] : [-c / b]) : (() => { const d = b * b - 4 * a * c; if (d < 0) return []; const s = Math.sqrt(d); return [(-b + s) / (2 * a), (-b - s) / (2 * a)]; })();
    roots.forEach(t => { if (t > 0 && t < 1) { const u = 1 - t; add(u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x, u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y); } });
  };
  // a curve reaches no further than its handles: one that lies within what was found already is passed over
  const inside = (q) => q.x >= xMin && q.x <= xMax && q.y >= yMin && q.y <= yMax;
  contours.forEach(c => {
    if (!c.length) return;
    const pts = c[0].on ? c : fromOn(c); const n = pts.length;
    for (let i = 0; i < n;) {
      const p = pts[i];
      add(p.x, p.y);
      const q = pts[(i + 1) % n];
      if (q.on) { i++; continue; }
      if (q.cubic) { const r = pts[(i + 2) % n]; const e = pts[(i + 3) % n]; add(e.x, e.y); if (!inside(q) || !inside(r)) { cubicExt(p, q, r, e, 'x'); cubicExt(p, q, r, e, 'y'); } i += 3; continue; }
      // run of quadratic off-curve points with implied on-curve points between them
      let j = i + 1; let prev = p;
      while (j < i + n && !pts[j % n].on) {
        const off = pts[j % n]; const nx = pts[(j + 1) % n];
        const end = nx.on ? nx : { x: (off.x + nx.x) / 2, y: (off.y + nx.y) / 2 };
        add(end.x, end.y);
        if (!inside(off)) { quadExt(prev, off, end, 'x'); quadExt(prev, off, end, 'y'); }
        prev = end; j++;
      }
      i = j;
    }
  });
  return Number.isFinite(xMin) ? { xMin, yMin, xMax, yMax } : null;
};

/** Replace cubic segments with quadratic splines (TrueType can only store quadratics). */
export const toQuadratic = (contours, tolerance = 1) => contours.map(c => {
  if (!c.some(p => p.cubic)) return c;
  // Start from an on-curve point
  const start = c.findIndex(p => p.on);
  if (start < 0) return c.map(p => ({ x: p.x, y: p.y, on: false }));
  const pts = [...c.slice(start), ...c.slice(0, start)];
  const out = [];
  const n = pts.length;
  for (let i = 0; i < n;) {
    const p = pts[i];
    out.push({ x: p.x, y: p.y, on: true });
    let j = i + 1;
    const offs = [];
    while (j < i + n + 1 && !pts[j % n].on) { offs.push(pts[j % n]); j++; }
    const end = pts[j % n];
    if (offs.length === 2 && offs.every(o => o.cubic)) {
      const spline = cubicToQuadratic([[p.x, p.y], [offs[0].x, offs[0].y], [offs[1].x, offs[1].y], [end.x, end.y]], tolerance);
      spline.slice(1, -1).forEach(([x, y]) => out.push({ x, y, on: false }));
    } else offs.forEach(o => out.push({ x: o.x, y: o.y, on: false }));
    i = j;
  }
  return out;
});

/** SVG path data (y up, as in the font; flip with a transform when drawing). */
export const contoursToPath = (contours, digits = 1) => {
  const k = 10 ** digits; const f = (v) => (Number.isInteger(v) ? v : (Math.sign(v) * Math.round(Math.abs(v) * k)) / k); // (toFixed is many times slower)
  let d = '';
  contours.forEach(c => {
    if (!c.length) return;
    let start = c.findIndex(p => p.on);
    let pts;
    if (start < 0) {
      // every point is off-curve: start between the first two
      const a = c[0]; const b = c[1 % c.length];
      pts = [{ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, on: true }, ...c.slice(1), c[0]];
      start = 0;
    } else pts = [...c.slice(start), ...c.slice(0, start)];
    const first = pts[0];
    d += `M${f(first.x)} ${f(first.y)}`;
    const n = pts.length;
    for (let i = 1; i <= n;) {
      const p = pts[i % n];
      if (p.on) { if (i < n) d += `L${f(p.x)} ${f(p.y)}`; i++; continue; }
      if (p.cubic) {
        const q = pts[(i + 1) % n]; const e = pts[(i + 2) % n];
        d += `C${f(p.x)} ${f(p.y)} ${f(q.x)} ${f(q.y)} ${f(e.x)} ${f(e.y)}`;
        i += 3; continue;
      }
      const next = pts[(i + 1) % n];
      if (next.on) { d += `Q${f(p.x)} ${f(p.y)} ${f(next.x)} ${f(next.y)}`; i += 2; }
      else { d += `Q${f(p.x)} ${f(p.y)} ${f((p.x + next.x) / 2)} ${f((p.y + next.y) / 2)}`; i++; }
    }
    d += 'Z';
  });
  return d;
};

/** opentype.js path commands → contours (CFF outlines are cubic). */
export const commandsToContours = (commands) => {
  const contours = [];
  let cur = null;
  const close = () => {
    if (cur && cur.length) {
      const a = cur[0]; const b = cur[cur.length - 1];
      if (cur.length > 1 && b.on && Math.abs(a.x - b.x) < 1e-9 && Math.abs(a.y - b.y) < 1e-9) cur.pop();
      contours.push(cur);
    }
    cur = null;
  };
  commands.forEach(cmd => {
    if (cmd.type === 'M') { close(); cur = [{ x: cmd.x, y: cmd.y, on: true }]; }
    else if (cmd.type === 'L') cur?.push({ x: cmd.x, y: cmd.y, on: true });
    else if (cmd.type === 'C') cur?.push({ x: cmd.x1, y: cmd.y1, on: false, cubic: true }, { x: cmd.x2, y: cmd.y2, on: false, cubic: true }, { x: cmd.x, y: cmd.y, on: true });
    else if (cmd.type === 'Q') cur?.push({ x: cmd.x1, y: cmd.y1, on: false }, { x: cmd.x, y: cmd.y, on: true });
    else if (cmd.type === 'Z') close();
  });
  close();
  return contours;
};

export const pointCount = (outline) => (outline.components?.length ? outline.components.length : outline.contours.reduce((s, c) => s + c.length, 0));

/** "3:4,12,5" — contour lengths, to tell whether variation deltas still fit an edited outline. */
export const structureKey = (outline) => (outline.components?.length ? `c${outline.components.length}` : outline.contours.map(c => c.length).join(','));

export const pointInPolygon = (x, y, poly) => {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]; const b = poly[j];
    if ((a.y > y) !== (b.y > y) && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
};

/** A contour as short straight lines, for measuring. */
export const asLines = (contour) => {
  if (contour.length < 2) return contour;
  const c = contour.some(p => p.on) ? contour : fromOn(contour); const n = c.length; const first = c.findIndex(p => p.on);
  const out = []; let prev = c[first];
  for (let k = 1; k <= n;) {
    const p = c[(first + k) % n]; out.push(prev);
    if (p.on) { prev = p; k++; continue; }
    const q = c[(first + k + 1) % n]; const a = prev; let end; let used;
    if (p.cubic) {
      end = c[(first + k + 2) % n]; used = 3;
      for (let j = 1; j < 10; j++) { const t = j / 10; const u = 1 - t; const A = u * u * u; const B = 3 * u * u * t; const C = 3 * u * t * t; const D = t * t * t; out.push({ x: A * a.x + B * p.x + C * q.x + D * end.x, y: A * a.y + B * p.y + C * q.y + D * end.y }); }
    } else {
      end = q.on ? q : { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }; used = q.on ? 2 : 1;
      for (let j = 1; j < 10; j++) { const t = j / 10; const u = 1 - t; const A = u * u; const B = 2 * u * t; const D = t * t; out.push({ x: A * a.x + B * p.x + D * end.x, y: A * a.y + B * p.y + D * end.y }); }
    }
    prev = end; k += used;
  }
  return out;
};
const TENTHS = Array.from({ length: 9 }, (_, i) => { const t = (i + 1) / 10; const u = 1 - t; return [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t, u * u, 2 * u * t, t * t]; });
/** The same as numbers one after the other (x, y, x, y, …), for the places that look through many. */
export const asNumbers = (contour) => {
  if (contour.length < 2) return contour.flatMap(q => [q.x, q.y]);
  const c = contour.some(p => p.on) ? contour : fromOn(contour); const n = c.length; const first = c.findIndex(p => p.on); const out = [];
  let ax = c[first].x; let ay = c[first].y;
  for (let k = 1; k <= n;) {
    const p = c[(first + k) % n]; out.push(ax, ay);
    if (p.on) { ax = p.x; ay = p.y; k++; continue; }
    const q = c[(first + k + 1) % n]; let ex; let ey;
    if (p.cubic) {
      ({ x: ex, y: ey } = c[(first + k + 2) % n]); k += 3;
      for (let j = 0; j < 9; j++) { const w = TENTHS[j]; out.push(w[0] * ax + w[1] * p.x + w[2] * q.x + w[3] * ex, w[0] * ay + w[1] * p.y + w[2] * q.y + w[3] * ey); }
    } else {
      ex = q.on ? q.x : (p.x + q.x) / 2; ey = q.on ? q.y : (p.y + q.y) / 2; k += q.on ? 2 : 1;
      for (let j = 0; j < 9; j++) { const w = TENTHS[j]; out.push(w[4] * ax + w[5] * p.x + w[6] * ex, w[4] * ay + w[5] * p.y + w[6] * ey); }
    }
    ax = ex; ay = ey;
  }
  return out;
};
/** Whether a place lies in a polygon of such numbers, or not more than one unit off its line. */
const inOrOn = (x, y, v, seen) => {
  let inside = false; const n = v.length;
  for (let i = 0, j = n - 2; i < n; j = i, i += 2) { const ay = v[i + 1]; const by = v[j + 1]; if ((ay > y) !== (by > y) && x < ((v[j] - v[i]) * (y - ay)) / (by - ay) + v[i]) inside = !inside; }
  if (inside) { seen.inside = true; return true; }
  for (let i = 0; i < n; i += 2) { const j = i + 2 < n ? i + 2 : 0; const ax = v[i]; const ay = v[i + 1]; const dx = v[j] - ax; const dy = v[j + 1] - ay; const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1))); const ex = ax + dx * t - x; const ey = ay + dy * t - y; if (Math.sqrt(ex * ex + ey * ey) <= 1) return true; }
  return false;
};

/** Contours drawn the wrong way round (TrueType: outer clockwise, holes counter-clockwise). */
export const wrongDirection = (contours) => {
  const wrong = [];
  const areas = contours.map(c => signedArea(c)); const lines = []; const boxes = contours.map(c => boundsOfContours([c]));
  const inBox = (i, k) => { const a = boxes[i]; const b = boxes[k]; return a.xMin >= b.xMin - 1 && a.xMax <= b.xMax + 1 && a.yMin >= b.yMin - 1 && a.yMax <= b.yMax + 1; };
  const linesOf = (k) => { if (!lines[k]) lines[k] = asNumbers(contours[k]); return lines[k]; };
  contours.forEach((c, i) => {
    if (c.length < 3) return;
    const area = areas[i];
    if (Math.abs(area) < 1) return;
    // a hole lies wholly in its shape (it may touch the edge); a contour that reaches out of it only overlaps
    const probes = c.some(pt => pt.on) ? c.filter(pt => pt.on) : asLines(c);
    const within = (k) => {
      const o = linesOf(k); const seen = { inside: false };
      return probes.every(q => inOrOn(q.x, q.y, o, seen)) && seen.inside;
    };
    let depth = 0;
    contours.forEach((o, k) => { if (k !== i && o.length >= 3 && Math.abs(areas[k]) > Math.abs(area) && inBox(i, k) && within(k)) depth++; });
    const shouldBeClockwise = depth % 2 === 0;
    if ((area < 0) !== shouldBeClockwise) wrong.push(i);
  });
  return wrong;
};
/** How often the contours (as numbers) run round a place, `turned` ones the other way. */
const windingAt = (x, y, lines, turned) => {
  let sum = 0;
  lines.forEach((v, k) => { let n = 0; for (let i = 0, j = v.length - 2; i < v.length; j = i, i += 2) { const ay = v[j + 1]; const by = v[i + 1]; if ((ay > y) !== (by > y) && x < ((v[i] - v[j]) * (y - ay)) / (by - ay) + v[j]) n += by > ay ? 1 : -1; } sum += turned.has(k) ? -n : n; });
  return sum;
};
/**
 * Of the contours that run the wrong way round those that can be turned without a change of what the letter shows. A counter
 * that reaches a little out of its shape stays white, and a stroke that lies inside another stays ink.
 * `holes`: such a shape inside another becomes a hole, as one means who draws an o of two ovals.
 */
export const wrongToTurn = (contours, { holes = false } = {}) => {
  const turn = new Set(wrongDirection(contours)); if (!turn.size) return [];
  const lines = contours.map(c => (c.length < 3 ? [] : asNumbers(c)));
  // places on both sides of each line, near enough to tell what it parts
  const beside = lines.map((v) => { const n = v.length / 2; const step = Math.max(1, Math.floor(n / 16)); const out = []; for (let i = 0; i < n; i += step) { const j = (i + 1) % n; const dx = v[j * 2] - v[i * 2]; const dy = v[j * 2 + 1] - v[i * 2 + 1]; const l = Math.hypot(dx, dy); if (l > 0.5) [2, -2].forEach(d => out.push([(v[i * 2] + v[j * 2]) / 2 - (dy / l) * d, (v[i * 2 + 1] + v[j * 2 + 1]) / 2 + (dx / l) * d])); } return out; });
  const none = new Set(); const own = lines.map(v => [v]); const all = beside.flatMap((l, k) => l.map(([x, y], i) => ({ x, y, k, inner: i % 2 === (signedArea(contours[k]) < 0 ? 1 : 0), was: windingAt(x, y, lines, none) !== 0 })));
  while (turn.size) {
    all.forEach((q) => { q.now = windingAt(q.x, q.y, lines, turn) !== 0; }); const other = all.filter(q => q.now !== q.was);
    const off = [...turn].filter((k) => {
      const mine = all.filter(q => q.k === k && q.inner); const emptied = mine.filter(q => q.was && !q.now).length;
      if (holes && emptied && emptied >= mine.length * 0.85) return false; // (a hole now, all of it)
      return other.some(q => (q.k === k || windingAt(q.x, q.y, own[k], none)) && !(holes && q.k !== k && !q.now));
    });
    if (!off.length) return [...turn].sort((a, b) => a - b); off.forEach(k => turn.delete(k));
  }
  return [];
};

/** The same contours, each turned to the TrueType direction (outer clockwise, holes counter-clockwise). */
export const correctDirections = (contours) => {
  const bad = new Set(wrongDirection(contours));
  return bad.size ? contours.map((c, i) => (bad.has(i) ? reverseContour(c) : c)) : contours;
};

/** A short key of an outline, to tell whether it was changed since. */
export const shapeKey = (contours) => { let h = 2166136261; contours.forEach(c => c.forEach((pt) => { h = Math.imul(h ^ (Math.round(pt.x) & 0xFFFF), 16777619); h = Math.imul(h ^ (Math.round(pt.y) & 0xFFFF), 16777619) >>> 0; })); return h >>> 0; };
