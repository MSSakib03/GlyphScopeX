// Joining, cutting and cleaning outlines with Skia's path operations (PathKit, WebAssembly):
// union, difference, intersection, and removing overlaps (simplify, non-zero fill).
//
// PathKit is loaded on first use (about 320 KB). Once it has loaded, the functions below run
// synchronously, so they can be used inside an undo step. Results come back as contours with
// TrueType directions (outer clockwise, holes counter-clockwise) and whole-unit coordinates.

import { contoursToPath, correctDirections } from './outline';
import { refit, steady, steadyLoop, fitLine, fitLoop } from './curveFit';

let PK = null;
let loading = null;

const base64ToBytes = (b64) => {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};

/** Load PathKit (once). The module is run from its bundled source with the WASM handed over, so no fetch is needed. */
export const loadPathOps = () => {
  if (PK) return Promise.resolve(PK);
  if (!loading) {
    loading = (async () => {
      // the module's source and WASM come in their own chunk, only when first needed
      const [{ default: pathkitSource }, { default: pathkitWasm }] = await Promise.all([import('pathkit-wasm/bin/pathkit.js?raw'), import('pathkit-wasm/bin/pathkit.wasm?base64')]);
      // `module`, `exports`, `define` and `process` are hidden so the file takes its plain-script path
      const init = new Function('module', 'exports', 'define', 'process', `${pathkitSource}\n;return PathKitInit;`)(undefined, undefined, undefined, undefined);
      PK = await init({ wasmBinary: base64ToBytes(pathkitWasm), locateFile: (f) => f });
      return PK;
    })().catch((err) => { loading = null; throw err; });
  }
  return loading;
};
/** Whether PathKit has loaded (the synchronous functions need it). */
export const pathOpsReady = () => !!PK;
const need = () => { if (!PK) throw new Error('The outline tools are still loading. Try again in a moment.'); return PK; };

const toSk = (contours) => {
  const p = need().FromSVGString(contoursToPath(contours, 3) || 'M0 0Z');
  p.setFillType(PK.FillType.WINDING);
  return p;
};

const isSliver = (c) => {
  let xMin = Infinity; let yMin = Infinity; let xMax = -Infinity; let yMax = -Infinity; let a = 0;
  c.forEach((p, i) => { const q = c[(i + 1) % c.length]; a += p.x * q.y - q.x * p.y; xMin = Math.min(xMin, p.x); yMin = Math.min(yMin, p.y); xMax = Math.max(xMax, p.x); yMax = Math.max(yMax, p.y); });
  return Math.abs(a / 2) < 16 && (xMax - xMin <= 6 || yMax - yMin <= 6);
};

/** Skia path → contours (quadratic and cubic segments kept as they are). */
const fromSk = (path) => {
  const cmds = path.toCmds();
  const contours = [];
  let cur = null;
  let last = null;
  const r = (v) => Math.round(v);
  const close = () => {
    if (cur && cur.length > 2) {
      const a = cur[0]; const b = cur[cur.length - 1];
      if (b.on && a.x === b.x && a.y === b.y) cur.pop();
      // drop points that repeat the one before (rounding can make them)
      const clean = cur.filter((p, i) => { const q = cur[(i - 1 + cur.length) % cur.length]; return !(p.on && q.on && p.x === q.x && p.y === q.y); });
      // a sliver of a few units left by rounding is dropped
      if (clean.length > 2 && !isSliver(clean)) contours.push(clean);
    }
    cur = null;
  };
  cmds.forEach(c => {
    const v = c[0];
    if (v === PK.MOVE_VERB) { close(); cur = [{ x: r(c[1]), y: r(c[2]), on: true }]; last = [c[1], c[2]]; }
    else if (!cur) return;
    else if (v === PK.LINE_VERB) { cur.push({ x: r(c[1]), y: r(c[2]), on: true }); last = [c[1], c[2]]; }
    else if (v === PK.QUAD_VERB) { cur.push({ x: r(c[1]), y: r(c[2]), on: false }, { x: r(c[3]), y: r(c[4]), on: true }); last = [c[3], c[4]]; }
    else if (v === PK.CONIC_VERB) {
      // a conic as a cubic with the same ends and a close shape (w is its weight)
      const w = c[5]; const k = (4 * w) / (3 * (1 + w));
      const [x0, y0] = last;
      cur.push({ x: r(x0 + k * (c[1] - x0)), y: r(y0 + k * (c[2] - y0)), on: false, cubic: true }, { x: r(c[3] + k * (c[1] - c[3])), y: r(c[4] + k * (c[2] - c[4])), on: false, cubic: true }, { x: r(c[3]), y: r(c[4]), on: true });
      last = [c[3], c[4]];
    } else if (v === PK.CUBIC_VERB) { cur.push({ x: r(c[1]), y: r(c[2]), on: false, cubic: true }, { x: r(c[3]), y: r(c[4]), on: false, cubic: true }, { x: r(c[5]), y: r(c[6]), on: true }); last = [c[5], c[6]]; }
    else if (v === PK.CLOSE_VERB) close();
  });
  close();
  return correctDirections(contours);
};

const run = (fn) => {
  const made = [];
  try { return fn((p) => { made.push(p); return p; }); } finally { made.forEach(p => p.delete()); }
};

/** The outline with overlapping contours merged into one (holes kept). */
export const removeOverlaps = (contours) => {
  if (!contours.length) return contours;
  return run(keep => {
    const p = keep(toSk(contours));
    if (!p.simplify()) throw new Error('These contours could not be joined.');
    return fromSk(p);
  });
};

/**
 * Join, cut or intersect: `a` and `b` are sets of contours.
 * @param {'union'|'difference'|'intersect'|'xor'} op  difference is a minus b
 */
export const combine = (a, b, op) => run(keep => {
  const pa = keep(toSk(a)); const pb = keep(toSk(b));
  const OP = { union: PK.PathOp.UNION, difference: PK.PathOp.DIFFERENCE, intersect: PK.PathOp.INTERSECT, xor: PK.PathOp.XOR }[op];
  if (OP === undefined) throw new Error(`Unknown operation ${op}`);
  // each side on its own first, so a shape's own overlaps don't count as the other side
  pa.simplify(); pb.simplify();
  if (!pa.op(pb, OP)) throw new Error('These shapes could not be combined.');
  return fromSk(pa);
});

// --- telling whether an outline overlaps itself --------------------------------------------

const boxOf = (c) => {
  let xMin = Infinity; let yMin = Infinity; let xMax = -Infinity; let yMax = -Infinity;
  c.forEach(p => { xMin = Math.min(xMin, p.x); yMin = Math.min(yMin, p.y); xMax = Math.max(xMax, p.x); yMax = Math.max(yMax, p.y); });
  return [xMin, yMin, xMax, yMax];
};
const polyArea = (c) => { let a = 0; for (let i = 0; i < c.length; i++) { const p = c[i]; const q = c[(i + 1) % c.length]; a += p.x * q.y - q.x * p.y; } return a / 2; };

/**
 * Whether contours overlap each other. Skia joins overlapping contours and leaves others as
 * they are, so the outline overlaps when joining changes its contours (how many there are, or
 * where they reach; a contour can't have moved more than the rounding).
 */
export const hasOverlaps = (contours) => {
  const real = contours.filter(c => c.length > 2 && Math.abs(polyArea(c)) > 1 && !isSliver(c));
  if (real.length < 2) return false;
  const joined = run(keep => { const p = keep(toSk(real)); p.simplify(); return fromSk(p); });
  if (joined.length !== real.length) return true;
  const key = (b) => b.map(v => Math.round(v / 2)).join(',');
  const before = real.map(c => boxOf(c)).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const after = joined.map(c => boxOf(c)).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  return before.some((b, i) => b.some((v, k) => Math.abs(v - after[i][k]) > 2)) && before.map(key).join() !== after.map(key).join();
};

// --- whole glyphs ------------------------------------------------------------------------------

/**
 * Remove overlaps in glyphs (contour glyphs only; composites keep their parts). In a variable
 * font the outlines of the other masters can't follow, so it is refused there.
 * @returns {{ project, changed: number[] }}
 */
export const removeOverlapsIn = (p, gids) => {
  if (p.gvarInfo) throw new Error('Overlaps can’t be removed in a variable font: its other styles would no longer match.');
  const glyphs = p.glyphs.slice(); const changed = [];
  gids.forEach(gid => {
    const g = glyphs[gid];
    if (!g || g.removed || g.components?.length || g.contours.length < 2 || !hasOverlaps(g.contours)) return;
    glyphs[gid] = { ...g, contours: removeOverlaps(g.contours), overlap: false, edited: true, instructions: null, vars: null };
    changed.push(gid);
  });
  return { project: changed.length ? { ...p, glyphs } : p, changed };
};

/** Glyphs whose contours overlap each other. */
export const glyphsWithOverlaps = (p) => p.glyphs.map((g, i) => (!g.removed && !g.components?.length && g.contours.length > 1 && hasOverlaps(g.contours) ? i : -1)).filter(i => i >= 0);

/**
 * Combine contours of one outline. `picked` are contour indices; for difference and intersect
 * the last one picked is the shape that cuts (or is kept where it overlaps) the others.
 * @returns {number[][]|null} the new contours, or null when there is nothing to do
 */
export const combineContours = (contours, picked, op) => {
  const idx = [...new Set(picked)].filter(i => contours[i]).sort((a, b) => a - b);
  if (op === 'union' ? idx.length < 1 : idx.length < 2) return null;
  const rest = contours.filter((_, i) => !idx.includes(i));
  if (op === 'union') return [...rest, ...removeOverlaps(idx.map(i => contours[i]))];
  const tool = idx[idx.length - 1];
  const shapes = idx.slice(0, -1).map(i => contours[i]);
  return [...rest, ...combine(shapes, [contours[tool]], op)];
};

/**
 * The band of width `width` along the outline (both sides of each contour), as filled contours.
 * `join` is 'miter' (sharp corners, as type designers expect for weight changes) or 'round'.
 */
export const strokeContours = (contours, width, { join = 'miter' } = {}) => {
  if (!contours.length || width <= 0) return [];
  return run(keep => {
    const p = keep(toSk(contours));
    const J = join === 'round' ? PK.StrokeJoin.ROUND : join === 'bevel' ? PK.StrokeJoin.BEVEL : PK.StrokeJoin.MITER;
    if (!p.stroke({ width, join: J, cap: PK.StrokeCap.BUTT, miter_limit: 4 })) throw new Error('This outline could not be stroked.');
    p.setFillType(PK.FillType.WINDING);
    if (!p.simplify()) throw new Error('This outline could not be stroked.');
    return fromSk(p);
  });
};

/** Make the outline heavier (d > 0) or lighter (d < 0) by d units on every side. */
export const offsetOutline = (contours, d, { join = 'miter' } = {}) => {
  if (!d || !contours.length) return contours;
  const band = strokeContours(contours, 2 * Math.abs(d), { join });
  return combine(contours, band, d > 0 ? 'union' : 'difference');
};

/**
 * A brush stroke: the line through `points` (smoothed), drawn `width` wide with round ends and
 * joins, as filled contours.
 */
export const strokePolyline = (points, width, { cap = 'round' } = {}) => {
  if (points.length < 2 || width <= 0) return [];
  return run(keep => {
    const P = need();
    const p = keep(P.NewPath());
    p.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length - 1; i++) {
      const a = points[i]; const b = points[i + 1];
      p.quadTo(a.x, a.y, (a.x + b.x) / 2, (a.y + b.y) / 2);
    }
    const last = points[points.length - 1];
    p.lineTo(last.x, last.y);
    const ok = p.stroke({ width, join: P.StrokeJoin.ROUND, cap: cap === 'butt' ? P.StrokeCap.BUTT : cap === 'square' ? P.StrokeCap.SQUARE : P.StrokeCap.ROUND, miter_limit: 4 });
    if (!ok) throw new Error('This stroke could not be drawn.');
    p.setFillType(P.FillType.WINDING);
    if (!p.simplify()) throw new Error('This stroke could not be drawn.');
    return fromSk(p);
  });
};

/**
 * A brush stroke as a hand means it: the line is steadied (`steadyBy` units along it) and drawn
 * with a few cubics, and so is the outline round it. One point is a dot.
 *
 * `nib` makes the pen flat: { angle, contrast }, its long side `width` at `angle` degrees and its
 * short side `contrast` of that, so a line grows thick and thin as it turns. `closed` joins the
 * line's end to its start (a ring).
 */
export const brushStroke = (points, width, { nib = null, ...opts } = {}) => {
  if (!nib || !(nib.contrast > 0) || nib.contrast >= 0.995) return roundBrush(points, width, opts);
  // where the flat pen is round: turned level, its short side stretched; drawn there and brought back
  const a = (nib.angle || 0) * Math.PI / 180; const c = Math.cos(a); const s = Math.sin(a); const k = nib.contrast;
  const there = (p) => ({ ...p, x: c * p.x + s * p.y, y: (c * p.y - s * p.x) / k });
  const back = (p) => { const y = p.y * k; return { ...p, x: c * p.x - s * y, y: s * p.x + c * y }; };
  // turned back, the tops and sides are elsewhere: fit again so the points sit on them
  return correctDirections(refit(roundBrush(points.map(there), width, opts).map(ct => ct.map(back)), opts.tolerance ?? 1.5, { always: true }));
};

const roundBrush = (points, width, { cap = 'round', steadyBy = 0, tolerance = 1.5, closed = false } = {}) => {
  if (!points.length || width <= 0) return [];
  if (closed && points.length > 3) {
    const loop = fitLoop(steadyBy ? steadyLoop(points, steadyBy) : points, { tolerance });
    if (loop) return correctDirections(refit(strokeContours([loop], width, { join: 'round' }), tolerance));
  }
  const [p0] = points; const h = width / 2;
  if (points.every(p => Math.hypot(p.x - p0.x, p.y - p0.y) < Math.max(1, width * 0.04))) {
    if (cap !== 'round') return correctDirections([[[-h, -h], [-h, h], [h, h], [h, -h]].map(([x, y]) => ({ x: Math.round(p0.x + x), y: Math.round(p0.y + y), on: true }))]);
    const k = h * 0.5523; const at = (x, y, on) => ({ x: Math.round(p0.x + x), y: Math.round(p0.y + y), on, ...(on ? { smooth: true } : { cubic: true }) });
    return correctDirections([[at(0, h, true), at(k, h), at(h, k), at(h, 0, true), at(h, -k), at(k, -h), at(0, -h, true), at(-k, -h), at(-h, -k), at(-h, 0, true), at(-h, k), at(-k, h)].map(p => ({ ...p, on: !!p.on }))]);
  }
  const line = fitLine(steadyBy ? steady(points, steadyBy) : points, tolerance);
  const band = run(keep => {
    const P = need(); const p = keep(P.NewPath());
    p.moveTo(line[0][0].x, line[0][0].y);
    line.forEach((c) => (c.length === 2 ? p.lineTo(c[1].x, c[1].y) : p.cubicTo(c[1].x, c[1].y, c[2].x, c[2].y, c[3].x, c[3].y)));
    if (!p.stroke({ width, join: P.StrokeJoin.ROUND, cap: cap === 'butt' ? P.StrokeCap.BUTT : cap === 'square' ? P.StrokeCap.SQUARE : P.StrokeCap.ROUND, miter_limit: 4 })) throw new Error('This stroke could not be drawn.');
    p.setFillType(P.FillType.WINDING);
    if (!p.simplify()) throw new Error('This stroke could not be drawn.');
    return fromSk(p);
  });
  return correctDirections(refit(band, tolerance));
};

/**
 * Rub out the outline along a dragged line (FontLab's Eraser): a round band `width` units wide
 * is cut from the contours.
 */
export const eraseAlong = (contours, points, width) => {
  if (!contours.length || points.length < 1 || width <= 0) return contours;
  const pts = points.length === 1 ? [points[0], { x: points[0].x + 0.5, y: points[0].y }] : points;
  const path = [...pts, ...pts.slice(1, -1).reverse()].map(p => ({ x: p.x, y: p.y, on: true }));
  const band = strokeContours([path], width, { join: 'round' });
  return band.length ? combine(contours, band, 'difference') : contours;
};
