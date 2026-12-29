// Tracing a picture into outlines (FontLab Autotrace, FontForge's potrace hand-off): the dark
// pixels' edges are followed into closed loops, steadied, then drawn with a few curves.

import { steady, steadyLoop, fitLoop } from './curveFit';
import { directed } from './outline';
import { fixOutline } from './outlineChecks';

/**
 * Loops around the filled pixels of a mask (1 = ink), in pixel corners (x right, y down).
 * Outer edges run clockwise on screen; holes the other way.
 */
export const traceMask = (mask, w, h) => {
  const at = (x, y) => (x >= 0 && y >= 0 && x < w && y < h ? mask[y * w + x] : 0);
  const out = new Map(); // "x,y" → [ [x2,y2], … ]
  const add = (x1, y1, x2, y2) => { const k = `${x1},${y1}`; (out.get(k) || out.set(k, []).get(k)).push([x2, y2]); };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!at(x, y)) continue;
    if (!at(x, y - 1)) add(x, y, x + 1, y);
    if (!at(x + 1, y)) add(x + 1, y, x + 1, y + 1);
    if (!at(x, y + 1)) add(x + 1, y + 1, x, y + 1);
    if (!at(x - 1, y)) add(x, y + 1, x, y);
  }
  const loops = [];
  const take = (k, prev) => {
    const list = out.get(k);
    if (!list?.length) return null;
    let i = 0;
    if (list.length > 1 && prev) {
      // at a pixel corner shared by two diagonal pixels, turn right so they stay apart
      const [px, py] = prev; const [x, y] = k.split(',').map(Number);
      const dx = x - px; const dy = y - py;
      i = list.findIndex(([nx, ny]) => (nx - x) === -dy && (ny - y) === dx);
      if (i < 0) i = 0;
    }
    const [nx, ny] = list.splice(i, 1)[0];
    if (!list.length) out.delete(k);
    return [nx, ny];
  };
  while (out.size) {
    const start = out.keys().next().value;
    const loop = [];
    let k = start; let prev = null;
    for (let guard = 0; guard < w * h * 4; guard++) {
      const [x, y] = k.split(',').map(Number);
      loop.push({ x, y });
      const nxt = take(k, prev);
      if (!nxt) break;
      prev = [x, y];
      k = `${nxt[0]},${nxt[1]}`;
      if (k === start) break;
    }
    if (loop.length >= 4) loops.push(loop);
  }
  return loops;
};

/** The straight line nearest to some points: { x, y, dx, dy, off }, `off` how far the furthest one is from it. */
const lineThrough = (pts) => {
  const x = pts.reduce((s, p) => s + p.x, 0) / pts.length; const y = pts.reduce((s, p) => s + p.y, 0) / pts.length;
  let xx = 0; let xy = 0; let yy = 0; pts.forEach((p) => { const a = p.x - x; const b = p.y - y; xx += a * a; xy += a * b; yy += b * b; });
  const t = Math.atan2(2 * xy, xx - yy) / 2; let dx = Math.cos(t); let dy = Math.sin(t);
  const z = pts[pts.length - 1]; if ((z.x - pts[0].x) * dx + (z.y - pts[0].y) * dy < 0) { dx = -dx; dy = -dy; }
  return { x, y, dx, dy, off: Math.max(...pts.map(p => Math.abs((p.x - x) * dy - (p.y - y) * dx))) };
};
/**
 * Corners as printed letters have them: two straight stretches of `len` pixels that meet at an
 * angle no small curve could make look so. Steadying would round them off.
 * @returns {{ i, x, y }[]}  the place in the loop, and where the two sides meet
 */
const sharpCorners = (mids, len) => {
  const n = mids.length; if (n < len * 8) return [];
  const OFF = 0.75; const least = Math.cos(Math.max(0.5, (9.6 * OFF) / len)); // the arc that strays that little turns by up to 8 · OFF / len
  const take = (from) => Array.from({ length: len }, (_, k) => mids[((from + k) % n + n) % n]);
  const before = mids.map((_, i) => lineThrough(take(i - len))); // the stretch that ends just before i
  const found = mids.map((p, i) => {
    const a = before[i]; const b = before[(i + 1 + len) % n]; const c = a.dx * b.dx + a.dy * b.dy;
    if (a.off > OFF || b.off > OFF || c > least) return null;
    const den = a.dx * b.dy - a.dy * b.dx; if (Math.abs(den) < 0.3) return null;
    const t = ((b.x - a.x) * b.dy - (b.y - a.y) * b.dx) / den; const x = a.x + a.dx * t; const y = a.y + a.dy * t; const far = Math.hypot(x - p.x, y - p.y);
    return far > 2.5 ? null : { i, x, y, far };
  });
  const near = Math.ceil(len / 2);
  return found.filter((c, i) => { if (!c) return false; for (let k = 1; k <= near; k++) { const u = found[(i - k + n) % n]; const v = found[(i + k) % n]; if ((u && u.far <= c.far) || (v && v.far < c.far)) return false; } return true; });
};

/**
 * Trace a mask into contours in font units. `place` maps pixels to the font: the picture's
 * left, bottom, width and height in font units. Specks smaller than `minArea` pixels are left out.
 */
export const traceToContours = (mask, w, h, place, { smooth = 1.6, minArea = 12, edge: rough = false } = {}) => {
  const sx = place.width / w; const sy = place.height / h;
  const contours = [];
  const loops = traceMask(mask, w, h);
  // a thick pen in a large picture shakes by more pixels: smooth in step with how thick it is
  let ink = 0; for (let i = 0; i < mask.length; i++) if (mask[i]) ink++;
  let edge = 0; loops.forEach(l => l.forEach((p, i) => { const q = l[(i + 1) % l.length]; edge += Math.abs(q.x - p.x) + Math.abs(q.y - p.y); }));
  const pen = (2 * ink) / (edge || 1); const amount = smooth * Math.min(3, Math.max(1, pen / 9));
  loops.forEach((loop) => {
    let a = 0; loop.forEach((p, i) => { const q = loop[(i + 1) % loop.length]; a += p.x * q.y - q.x * p.y; });
    if (Math.abs(a / 2) < minArea) return;
    const xs = loop.map(p => p.x); const ys = loop.map(p => p.y);
    const small = Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
    // the middles of the pixels' sides make a line without stairs; small shapes are steadied less
    const mids = loop.map((p, i) => { const q = loop[(i + 1) % loop.length]; return { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }; });
    const by = rough ? 0.35 : Math.min(amount, Math.max(0.4, small / 6));
    const corners = rough ? [] : sharpCorners(mids, Math.round(Math.max(8, Math.min(14, pen * 0.3)))); const reach = 1 + by * 1.5;
    // between two corners the line is steadied on its own, so they stay where they are
    const calm = !corners.length ? steadyLoop(mids, reach) : corners.flatMap((c, k) => {
      const to = corners[(k + 1) % corners.length]; const count = ((to.i - c.i + mids.length - 1) % mids.length) + 1;
      return steady([{ x: c.x, y: c.y, corner: true }, ...Array.from({ length: Math.max(0, count - 3) }, (_, j) => mids[(c.i + 2 + j) % mids.length]), { x: to.x, y: to.y }], reach).slice(0, -1);
    });
    const pts = calm.map(p => ({ ...(p.corner && { corner: true }), x: place.x + p.x * sx, y: place.y + place.height - p.y * sy }));
    const c = fitLoop(pts, { tolerance: Math.max(0.35, by * 0.4) * Math.max(sx, sy), corner: rough ? 38 : 46, span: Math.min(small / 5, rough ? 2 : 3 + by) * sx });
    // `edge`: the grain of the paper stays; only the stairs of the pixels go, in as few points as that takes
    if (c) contours.push(directed(c, a > 0)); // (an outer edge or a hole: the picture says which)
  });
  // tidy: no points on top of each other, and points at the extremes as type designers expect
  return fixOutline(fixOutline(contours, 'close'), 'extrema');
};
