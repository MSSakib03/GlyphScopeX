// Tracing a picture into outlines (FontLab Autotrace, FontForge's potrace hand-off): the dark
// pixels' edges are followed into closed loops, steadied, then drawn with a few curves.

import { steadyLoop, fitLoop } from './curveFit';
import { correctDirections } from './outline';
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
  const amount = smooth * Math.min(3, Math.max(1, (2 * ink) / (edge || 1) / 9));
  loops.forEach((loop) => {
    let a = 0; loop.forEach((p, i) => { const q = loop[(i + 1) % loop.length]; a += p.x * q.y - q.x * p.y; });
    if (Math.abs(a / 2) < minArea) return;
    const xs = loop.map(p => p.x); const ys = loop.map(p => p.y);
    const small = Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
    // the middles of the pixels' sides make a line without stairs; small shapes are steadied less
    const mids = loop.map((p, i) => { const q = loop[(i + 1) % loop.length]; return { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }; });
    const by = rough ? 0.35 : Math.min(amount, Math.max(0.4, small / 6));
    const pts = steadyLoop(mids, 1 + by * 1.5).map(p => ({ x: place.x + p.x * sx, y: place.y + place.height - p.y * sy }));
    const c = fitLoop(pts, { tolerance: Math.max(0.35, by * 0.4) * Math.max(sx, sy), corner: rough ? 38 : 46, span: Math.min(small / 5, rough ? 2 : 3 + by) * sx });
    // `edge`: the grain of the paper stays; only the stairs of the pixels go, in as few points as that takes
    if (c) contours.push(c);
  });
  // tidy: no points on top of each other, and points at the extremes as type designers expect
  return fixOutline(fixOutline(correctDirections(contours), 'close'), 'extrema');
};
