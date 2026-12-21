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

/** Lines of a grid in font units covering a box; `angle` slants the vertical ones (italic grid). */
export const gridLines = (box, step, angle = 0) => {
  if (!(step > 0)) return [];
  const n = Math.ceil(Math.max(box.w, box.h) / step);
  if (n > 400) return [];
  const tan = Math.tan((angle * Math.PI) / 180);
  const out = [];
  const x0 = Math.floor(box.x / step) * step; const y0 = Math.floor(box.y / step) * step;
  for (let x = x0; x <= box.x + box.w; x += step) out.push({ x1: x + tan * box.y, y1: box.y, x2: x + tan * (box.y + box.h), y2: box.y + box.h, v: true });
  for (let y = y0; y <= box.y + box.h; y += step) out.push({ x1: box.x, y1: y, x2: box.x + box.w, y2: y, v: false });
  return out;
};
