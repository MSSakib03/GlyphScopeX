// Drawing aids for the glyph editor (FontLab curvature comb, contour direction, inflections,
// point numbers; FontForge "Show › Point numbers / Direction"): read-only views of the outline.

import { toSegments, cubicInflectionsT } from './contourOps';

const at = (s, t) => {
  const P = s.P; const u = 1 - t;
  if (s.kind === 'cubic') {
    const x = u * u * u * P[0].x + 3 * u * u * t * P[1].x + 3 * u * t * t * P[2].x + t * t * t * P[3].x;
    const y = u * u * u * P[0].y + 3 * u * u * t * P[1].y + 3 * u * t * t * P[2].y + t * t * t * P[3].y;
    const dx = 3 * (u * u * (P[1].x - P[0].x) + 2 * u * t * (P[2].x - P[1].x) + t * t * (P[3].x - P[2].x));
    const dy = 3 * (u * u * (P[1].y - P[0].y) + 2 * u * t * (P[2].y - P[1].y) + t * t * (P[3].y - P[2].y));
    const ddx = 6 * (u * (P[2].x - 2 * P[1].x + P[0].x) + t * (P[3].x - 2 * P[2].x + P[1].x));
    const ddy = 6 * (u * (P[2].y - 2 * P[1].y + P[0].y) + t * (P[3].y - 2 * P[2].y + P[1].y));
    return { x, y, dx, dy, ddx, ddy };
  }
  if (s.kind === 'quad') {
    const x = u * u * P[0].x + 2 * u * t * P[1].x + t * t * P[2].x;
    const y = u * u * P[0].y + 2 * u * t * P[1].y + t * t * P[2].y;
    const dx = 2 * (u * (P[1].x - P[0].x) + t * (P[2].x - P[1].x));
    const dy = 2 * (u * (P[1].y - P[0].y) + t * (P[2].y - P[1].y));
    return { x, y, dx, dy, ddx: 2 * (P[2].x - 2 * P[1].x + P[0].x), ddy: 2 * (P[2].y - 2 * P[1].y + P[0].y) };
  }
  return { x: P[0].x + (P[1].x - P[0].x) * t, y: P[0].y + (P[1].y - P[0].y) * t, dx: P[1].x - P[0].x, dy: P[1].y - P[0].y, ddx: 0, ddy: 0 };
};

/**
 * The curvature comb: for each curve, teeth along the normal whose length is the curvature
 * times `scale` (in font units). Returns [{ x1, y1, x2, y2 }] plus the line along the tips.
 */
export const curvatureComb = (contours, { scale = 4000, steps = 16 } = {}) => {
  const teeth = []; const tips = [];
  contours.forEach((c) => {
    if (c.length < 2) return;
    toSegments(c).forEach((s) => {
      if (s.kind === 'line') return;
      const run = [];
      for (let i = 0; i <= steps; i++) {
        const d = at(s, i / steps);
        const v = Math.hypot(d.dx, d.dy);
        if (v < 1e-6) continue;
        const k = (d.dx * d.ddy - d.dy * d.ddx) / (v * v * v);
        const len = Math.max(-400, Math.min(400, k * scale));
        const nx = -d.dy / v; const ny = d.dx / v;
        const tip = { x: d.x - nx * len, y: d.y - ny * len };
        teeth.push({ x1: d.x, y1: d.y, x2: tip.x, y2: tip.y });
        run.push(tip);
      }
      if (run.length > 1) tips.push(run);
    });
  });
  return { teeth, tips };
};
/**
 * The two places where a curve bends hardest against its neighbourhood: where the curvature jumps most between two teeth that
 * lie close together. What a smooth joint should not have; corners are not counted. @returns {[{ x, y, jump }]} worst first
 */
export const worstBumps = (contours, { most = 2, least = 0.35 } = {}) => {
  const all = [];
  contours.forEach((c) => {
    if (c.length < 3) return; const segs = toSegments(c); const n = segs.length;
    segs.forEach((s, i) => {
      const z = segs[(i + 1) % n]; if (s.kind === 'line' && z.kind === 'line') return;
      const a = at(s, s.kind === 'line' ? 1 : 0.999); const b = at(z, z.kind === 'line' ? 0 : 0.001); const va = Math.hypot(a.dx, a.dy); const vb = Math.hypot(b.dx, b.dy); if (va < 1e-6 || vb < 1e-6) return;
      if ((a.dx * b.dx + a.dy * b.dy) / (va * vb) < 0.996) return; // (a corner)
      const ka = s.kind === 'line' ? 0 : (a.dx * a.ddy - a.dy * a.ddx) / va ** 3; const kb = z.kind === 'line' ? 0 : (b.dx * b.ddy - b.dy * b.ddx) / vb ** 3; const big = Math.max(Math.abs(ka), Math.abs(kb)); if (big < 1e-5) return;
      const jump = Math.abs(ka - kb) / big; if (jump >= least && s.kind !== 'line' && z.kind !== 'line') { const p = at(z, 0); all.push({ x: p.x, y: p.y, jump: jump * Math.sqrt(big) }); }
    });
  });
  return all.sort((p, q) => q.jump - p.jump).slice(0, most);
};

/** One arrow per contour, part way along its first segment, pointing the way the contour runs. */
export const directionMarks = (contours) => contours.map((c) => {
  if (c.length < 2) return null;
  const segs = toSegments(c);
  const s = segs[0];
  if (!s) return null;
  const d = at(s, 0.35);
  return { x: d.x, y: d.y, angle: (Math.atan2(d.dy, d.dx) * 180) / Math.PI };
}).filter(Boolean);

/** Where cubic curves turn the other way (FontLab "Show inflections"). */
export const inflectionMarks = (contours) => {
  const out = [];
  contours.forEach((c) => {
    if (c.length < 2) return;
    toSegments(c).forEach((s) => { if (s.kind === 'cubic') cubicInflectionsT(s.P).forEach((t) => { const d = at(s, t); out.push({ x: d.x, y: d.y }); }); });
  });
  return out;
};

/** Whether the drawing keeps to the grid now: only to one that is shown. */
export const gridHolds = (aids, display) => !!aids?.gridSnap && !!display?.grid;
/** The cell of the grid in units: the size the person set, or a twentieth of the em. */
export const gridCellOf = (aids, upm) => (aids?.gridCell > 0 ? aids.gridCell : Math.max(5, Math.round(upm / 20)));
/** The nearest crossing of the grid. `lean(y)`: how far the upright lines have moved at a height (the grid of an italic leans with it). */
export const onGrid = (x, y, cell, lean = () => 0) => { const gy = Math.round(y / cell) * cell; return { x: Math.round((x - lean(y)) / cell) * cell + lean(y), y: gy || 0 }; };
/** The lines of the grid that are shown: every one, or every 2nd, 5th, 10th… where they would run together (`px`: pixels to a unit). */
export const gridShown = (cell, px, least = 5) => { let step = cell; for (let k = 0; step * px < least && k < 24; k++) step = cell * [2, 5, 10][k % 3] * 10 ** Math.floor(k / 3); return step; };

/** Lines of a grid in font units covering a box; `angle` slants the vertical ones (italic grid). */
export const gridLines = (box, step, angle = 0) => {
  if (!(step > 0)) return [];
  const n = Math.ceil(Math.max(box.w, box.h) / step);
  if (n > 1500) return [];
  const tan = Math.tan((angle * Math.PI) / 180);
  const out = [];
  const x0 = Math.floor(box.x / step) * step; const y0 = Math.floor(box.y / step) * step;
  for (let x = x0; x <= box.x + box.w; x += step) out.push({ x1: x + tan * box.y, y1: box.y, x2: x + tan * (box.y + box.h), y2: box.y + box.h, v: true });
  for (let y = y0; y <= box.y + box.h; y += step) out.push({ x1: box.x, y1: y, x2: box.x + box.w, y2: y, v: false });
  return out;
};
