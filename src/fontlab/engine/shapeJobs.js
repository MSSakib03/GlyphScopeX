// The heavy steps of drawing as jobs: the outline of a brush stroke, joining shapes, fitting a line with
// curves, the Eraser. A job takes plain data and gives plain data (no functions, nothing of the page), so
// it can be done away from the page (shapes.worker.js) or on it, by the same functions with the same
// answers. shapeWorker.js sends the jobs and brings the answers back in order.

import { paintStroke, strokeCover } from './brushes';
import { combine, loadPathOps, removeOverlaps } from './pathops';
import { fitLine, fitLoop, refit } from './curveFit';
import { fitFreehand } from './drawTools';
import { erasePatch } from './eraser';
import { paintAddPatch } from './paintAdd';
import { withEffects } from './effectShapes';
import { ornamentShape } from './ornamentShapes';

// glyphs a pattern brush is made of come as data: { name: contours }
const named = (shapes) => (shapes ? (name) => shapes[name] || [] : null);

/**
 * job → { run(args) → result or a promise of it, tools: whether the shape tools (PathKit) must have loaded,
 *         packs: the arguments that are contours, gives: what the result is ('contours' | 'patch') }
 */
export const JOBS = {
  /** A brush stroke as an outline. args: { points, size, brush, raw?, steadyBy?, tolerance?, shapes?, nibs? } → contours */
  paintStroke: { tools: true, gives: 'contours', run: ({ points, size, brush, raw, steadyBy = 0, tolerance = 1.5, shapes = null, nibs = null }) => paintStroke(points, size, brush, { raw, steadyBy, tolerance, shapeOf: named(shapes), ...(nibs ? { nibs } : {}) }) },
  /**
   * "Paint to add": a brush stroke joined with what it touches (paintAdd.js). args: { contours, stroke? } and, without `stroke`, what
   * `paintStroke` takes → patch { changed, order, made, joined, inside, stroke }, put in with eraser.js `applyErasePatch`. `stroke` in the answer: the stroke's own outline.
   */
  paintAdd: { tools: true, packs: ['contours', 'stroke'], gives: 'patch', run: ({ contours, stroke = null, ...args }) => { const own = stroke || JOBS.paintStroke.run(args); return { ...paintAddPatch(contours, own), stroke: own }; } },
  /** What a brush covers so far, for the stroke under way (wholeStroke.js). args: { points, size, brush, raw, steadyBy } → polygons */
  cover: { run: ({ points, size, brush, raw, steadyBy = 0 }) => strokeCover(points, size, brush, { raw, steadyBy }) },
  /** args: { contours } → contours */
  removeOverlaps: { tools: true, packs: ['contours'], gives: 'contours', run: ({ contours }) => removeOverlaps(contours) },
  /** The lasting effects of a layer. args: { contours, fx, same? } → contours */
  effects: { tools: true, packs: ['contours'], gives: 'contours', run: ({ contours, fx, same = false }) => withEffects(contours, fx, { same }) },
  /** An ornament (ornaments.js). args: { id, e, t, cap } → { contours, advance } | null */
  ornament: { tools: true, run: ornamentShape },
  /** Designs on one drawing (designs.js `designAsk` makes the args; read in when first asked for). → { contours | null when it stays, advance } */
  design: { tools: true, run: (args) => import('./designs').then(m => m.designAnswer(args)) },
  /** The outlines of a PostScript font (otf.js `cffAsk` makes the args) → the bytes of its CFF table */
  cff: { packs: ['contours'], run: (args) => Promise.all([import('./otf'), import('opentype.js')]).then(([m, ot]) => m.cffTable(args, ot.default || ot)) },
  /** args: { a, b, op: 'union' | 'difference' | 'intersect' | 'xor' } → contours */
  combine: { tools: true, packs: ['a', 'b'], gives: 'contours', run: ({ a, b, op }) => combine(a, b, op) },
  /** A line drawn by hand as few curves. args: { points, tolerance? } → [[p0, h1, h2, p3] | [p0, p3]] */
  fitLine: { run: ({ points, tolerance = 1.5 }) => fitLine(points, tolerance) },
  /** A closed line drawn by hand as a contour. args: { line, tolerance?, corner?, span? } → contour */
  fitLoop: { run: ({ line, ...opts }) => fitLoop(line, opts) },
  /** The Pencil's contour through the points of a line. args: { points, tolerance?, closed?, loop? } → contour | null */
  fitFreehand: { run: ({ points, ...opts }) => fitFreehand(points, opts) },
  /** Contours of many points made again with few. args: { contours, tolerance?, always? } → contours */
  refit: { packs: ['contours'], gives: 'contours', run: ({ contours, tolerance = 1.5, always = false }) => refit(contours, tolerance, { always }) },
  /** The Eraser (eraser.js: `eraseAsk` makes the args). args: { contours, points, width, mode?, open?, tolerance? } → patch */
  erase: { tools: true, packs: ['contours'], gives: 'patch', run: ({ contours, points, width, mode, open, tolerance, band = null, soft = 0 }) => erasePatch(contours, points, width, { mode, open, tolerance, band, soft }) },
};

// --- contours as numbers ---------------------------------------------------------------------------------
// An outline goes faster as one list of numbers that changes hands (a transferable) than as so many small
// objects that are copied one by one. Three numbers a point: x, y and what kind of point it is.
// Measured in Chrome, sending and taking back on the page: 400 points 0.44 ms copied, 0.05 ms as numbers;
// 1,600 points 1.4 ms against 0.16 ms; on a processor four times slower 12 ms against 1.6 ms. Below some
// fifty points both cost a few hundredths of a millisecond. The hand's line is copied as it is: 300 places
// take 0.04 ms, and its places say more than x and y (time, pressure, lean).

/** From how many points on contours are sent as numbers. */
export const PACK_FROM = 48;
const ON = 1; const HAS_CUBIC = 2; const CUBIC = 4; const HAS_SMOOTH = 8; const SMOOTH = 16;
const isContours = (v) => Array.isArray(v) && v.every(c => Array.isArray(c));

/** @returns {{ packed: 1, n: number[], v: Float64Array } | null} null when a point says more than a point is known to say */
export const packContours = (cs) => {
  let total = 0; for (const c of cs) total += c.length;
  const v = new Float64Array(total * 3); const n = new Array(cs.length); let k = 0;
  for (let ci = 0; ci < cs.length; ci++) {
    const c = cs[ci]; n[ci] = c.length;
    for (let i = 0; i < c.length; i++) {
      const p = c[i]; let flags = 0; let keys = 3;
      if (typeof p.x !== 'number' || typeof p.y !== 'number' || typeof p.on !== 'boolean') return null;
      if (p.on) flags |= ON;
      if (p.cubic !== undefined) { if (typeof p.cubic !== 'boolean') return null; keys++; flags |= HAS_CUBIC | (p.cubic ? CUBIC : 0); }
      if (p.smooth !== undefined) { if (typeof p.smooth !== 'boolean') return null; keys++; flags |= HAS_SMOOTH | (p.smooth ? SMOOTH : 0); }
      if (Object.keys(p).length !== keys) return null;
      v[k++] = p.x; v[k++] = p.y; v[k++] = flags;
    }
  }
  return { packed: 1, n, v };
};
export const unpackContours = ({ n, v }) => {
  let k = 0;
  return n.map((len) => {
    const c = new Array(len);
    for (let i = 0; i < len; i++) {
      const flags = v[k + 2]; const p = { x: v[k], y: v[k + 1], on: !!(flags & ON) }; k += 3;
      if (flags & HAS_CUBIC) p.cubic = !!(flags & CUBIC);
      if (flags & HAS_SMOOTH) p.smooth = !!(flags & SMOOTH);
      c[i] = p;
    }
    return c;
  });
};
const count = (cs) => { let n = 0; for (const c of cs) n += c.length; return n; };
const pack = (v, from, transfer) => { if (!isContours(v) || count(v) < from) return v; const p = packContours(v); if (!p) return v; transfer.push(p.v.buffer); return p; };
const unpack = (v) => (v && v.packed === 1 && v.v instanceof Float64Array ? unpackContours(v) : v);

/** A job's arguments as they are sent: { data, transfer }. The arguments themselves are left as they are. */
export const wireArgs = (job, args, from = PACK_FROM) => {
  const names = JOBS[job]?.packs; const transfer = []; if (!names) return { data: args, transfer };
  const data = { ...args }; names.forEach((k) => { data[k] = pack(args[k], from, transfer); });
  return { data, transfer };
};
/** A job's result as it is sent. */
export const wireResult = (job, result, from = PACK_FROM) => {
  const gives = JOBS[job]?.gives; const transfer = [];
  if (ArrayBuffer.isView(result)) return { data: result, transfer: [result.buffer] }; // bytes change hands as they are
  if (gives === 'contours') return { data: pack(result, from, transfer), transfer };
  if (gives === 'patch' && result?.made) return { data: { ...result, made: pack(result.made, from, transfer), ...(isContours(result.stroke) ? { stroke: pack(result.stroke, from, transfer) } : {}) }, transfer };
  return { data: result, transfer };
};
/** What was sent, as it was before. */
export const unwire = (v) => {
  if (!v || typeof v !== 'object' || Array.isArray(v) || ArrayBuffer.isView(v)) return v;
  if (v.packed === 1) return unpack(v);
  let out = v; for (const k in v) { const u = unpack(v[k]); if (u !== v[k]) { if (out === v) out = { ...v }; out[k] = u; } }
  return out;
};

// --- the other side ---------------------------------------------------------------------------------------

// a turn of its own for every job, so that word of a job no longer wanted is heard before it is begun
const turns = () => {
  if (typeof MessageChannel === 'undefined') return (fn) => { setTimeout(fn, 0); };
  let ch = null; let todo = null;
  return (fn) => { if (!ch) { ch = new MessageChannel(); ch.port1.onmessage = () => { const f = todo; todo = null; f?.(); }; ch.port1.unref?.(); } todo = fn; ch.port2.postMessage(0); };
};

/**
 * Do the jobs that come in on `port` (a worker's own scope, or anything with postMessage and onmessage).
 * In:  { id, job, args }  |  { cancel: id }
 * Out: { ready: true } once the shape tools have loaded, or { unable: true } when they cannot here;
 *      then { id, result } or { id, error } for every job, in the order they came.
 */
export const serveShapes = (port, { load = loadPathOps, packFrom = PACK_FROM } = {}) => {
  const queue = []; let ready = false; let busy = false; const later = turns();
  const turn = async () => {
    const m = queue.shift(); if (!m) { busy = false; return; }
    try {
      const spec = JOBS[m.job]; if (!spec) throw new Error(`Unknown job ${m.job}`);
      const given = spec.run(unwire(m.args)); const { data, transfer } = wireResult(m.job, given?.then ? await given : given, packFrom);
      port.postMessage({ id: m.id, result: data }, transfer);
    } catch (err) { port.postMessage({ id: m.id, error: String(err?.message || err) }); }
    later(turn);
  };
  const go = () => { if (ready && !busy && queue.length) { busy = true; later(turn); } };
  port.onmessage = ({ data }) => {
    if (!data) return;
    if (data.cancel !== undefined) { const i = queue.findIndex(m => m.id === data.cancel); if (i >= 0) queue.splice(i, 1); return; }
    queue.push(data); go();
  };
  return Promise.resolve().then(load).then(() => { ready = true; port.postMessage({ ready: true }); go(); }, () => { port.postMessage({ unable: true }); });
};
