// Joining, cutting and cleaning outlines with Skia's path operations (PathKit, WebAssembly):
// union, difference, intersection, and removing overlaps (simplify, non-zero fill).
//
// PathKit is loaded on first use (about 320 KB). Once it has loaded, the functions below run
// synchronously, so they can be used inside an undo step. Results come back as contours with
// TrueType directions (outer clockwise, holes counter-clockwise) and whole-unit coordinates.

import { asLines, asNumbers, correctDirections } from './outline';
import { inOneGo } from './pieces';
import { plainContours, withPlain } from './layerRuns';
import { wholeShapes } from './contourOps';
import { refit, steady, steadyLoop, fitLine, fitLoop } from './curveFit';

let PK = null;
let loading = null;

const base64ToBytes = (b64) => {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};

let handed = null; // [the module's source, its WASM as base64] as the page gave them to a worker
/**
 * The module's source and its WASM (base64): they come in their own chunk, only when first needed. A worker is
 * given them by the page (`takePathKit`), so the build holds them once (in a worker's own build they are left out: vite.config.js).
 */
export const pathKitParts = () => (handed ? Promise.resolve(handed) : Promise.all([import('pathkit-wasm/bin/pathkit.js?raw'), import('pathkit-wasm/bin/pathkit.wasm?base64')]).then(([a, b]) => [a.default, b.default]));
/** In a worker: what `pathKitParts` gave on the page. */
export const takePathKit = (parts) => { if (Array.isArray(parts) && typeof parts[0] === 'string' && typeof parts[1] === 'string') handed = [parts[0], parts[1]]; };
/** Load PathKit (once). The module is run from its bundled source with the WASM handed over, so no fetch is needed. */
export const loadPathOps = () => {
  if (PK) return Promise.resolve(PK);
  if (!loading) {
    loading = (async () => {
      const [pathkitSource, pathkitWasm] = await pathKitParts(); if (!pathkitSource || !pathkitWasm) throw new Error('The shape tools are not here.');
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

const fine = (v) => (Number.isInteger(v) ? v : Math.round(v * 1000) / 1000);
/** Contours → Skia path, handed over as numbers: as SVG text it takes thirty times as long to read. */
const toSk = (contours) => {
  need(); const v = []; const [M, L, Q, C, Z] = [PK.MOVE_VERB, PK.LINE_VERB, PK.QUAD_VERB, PK.CUBIC_VERB, PK.CLOSE_VERB]; const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  contours.forEach((c) => {
    const n = c.length; if (!n) return; const start = c.findIndex(p => p.on); const from = Math.max(0, start); const at = (i) => c[(from + i) % n];
    // one of handles only starts between its first two
    const shift = start < 0 ? 1 : 0; const first = shift ? mid(c[0], c[1 % n]) : c[start]; v.push(M, fine(first.x), fine(first.y));
    const end = n + shift; const point = (i) => (i === end || (!shift && i % n === 0) ? first : at(i));
    for (let i = 1; i <= n;) {
      const p = point(i); if (p === first) break;
      if (p.on) { v.push(L, fine(p.x), fine(p.y)); i++; continue; }
      if (p.cubic) { const q = point(i + 1); const e = point(i + 2); v.push(C, fine(p.x), fine(p.y), fine(q.x), fine(q.y), fine(e.x), fine(e.y)); i += 3; continue; }
      const next = point(i + 1); const on = next === first || next.on; const to = on ? next : mid(p, next); v.push(Q, fine(p.x), fine(p.y), fine(to.x), fine(to.y)); i += on ? 2 : 1;
    }
    v.push(Z);
  });
  if (!v.length) v.push(M, 0, 0, Z);
  const at = PK._malloc(v.length * 4); PK.HEAPF32.set(v, at / 4); const p = PK._FromCmds(at, v.length); PK._free(at);
  p.setFillType(PK.FillType.WINDING);
  return p;
};

const isSliver = (c) => {
  let xMin = Infinity; let yMin = Infinity; let xMax = -Infinity; let yMax = -Infinity; let a = 0;
  c.forEach((p, i) => { const q = c[(i + 1) % c.length]; a += p.x * q.y - q.x * p.y; xMin = Math.min(xMin, p.x); yMin = Math.min(yMin, p.y); xMax = Math.max(xMax, p.x); yMax = Math.max(yMax, p.y); });
  return Math.abs(a / 2) < 16 && (xMax - xMin <= 6 || yMax - yMin <= 6);
};

/** Points where a curve runs on in line are smooth again (Skia keeps no such mark). */
export const markSmooth = (c) => c.map((p, i) => {
  const a = c[(i - 1 + c.length) % c.length]; const b = c[(i + 1) % c.length];
  if (!p.on || (a.on && b.on)) return p;
  const x1 = p.x - a.x; const y1 = p.y - a.y; const x2 = b.x - p.x; const y2 = b.y - p.y;
  const l1 = Math.hypot(x1, y1); const l2 = Math.hypot(x2, y2); const L = l1 * l2;
  if (!L || x1 * x2 + y1 * y2 <= 0) return p;
  const off = Math.abs(x1 * y2 - y1 * x2) / L;
  // whole units turn a short handle a little
  return off < 0.02 || (off < 0.12 && off * Math.min(l1, l2) <= 1) ? { ...p, smooth: true } : p;
});
/** A small contour that was there before (a dot in a font with a small square) is no sliver. */
const cameIn = (c, boxes) => { const b = boxOf(c); return b[2] - b[0] >= 2 && b[3] - b[1] >= 2 && boxes().some(o => o.every((v, k) => Math.abs(v - b[k]) <= 1)); };

/** Skia path → contours (quadratic and cubic segments kept as they are). `from`: what it was made from. `whole` false: fractions of a unit are kept. */
const fromSk = (path, from = [], whole = true) => correctDirections(contoursOf(path, from, whole));
const contoursOf = (path, from = [], whole = true) => {
  const cmds = path.toCmds();
  const contours = [];
  let cur = null;
  let last = null;
  const r = whole ? (v) => Math.round(v) : fine;
  let given = null; const boxes = () => (given ||= from.map(boxOf));
  const close = () => {
    if (cur && cur.length > 2) {
      const a = cur[0]; const b = cur[cur.length - 1];
      if (b.on && a.x === b.x && a.y === b.y) cur.pop();
      // drop points that repeat the one before (rounding can make them)
      const clean = cur.filter((p, i) => { const q = cur[(i - 1 + cur.length) % cur.length]; return !(p.on && q.on && p.x === q.x && p.y === q.y); });
      // a sliver of a few units left by rounding is dropped
      if (clean.length > 2 && (!isSliver(clean) || cameIn(clean, boxes))) contours.push(whole ? markSmooth(clean) : clean);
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
  return contours;
};

const run = (fn) => {
  const made = [];
  try { return fn((p) => { made.push(p); return p; }); } finally { made.forEach(p => p.delete()); }
};

// --- checking what Skia gives back -------------------------------------------------------------
// Now and then, where curves only just touch, Skia reports success and returns a shape with parts
// missing. So every result is compared with what it must cover, along level lines, and made again
// from points moved by a fraction of a unit when it does not match.

const ROWS = 23;
/** What is inked (`lines`: contours as numbers) along each of the ROWS level lines from y0 on, `gap` apart, as [from, to, …] (non-zero fill). */
const inkRows = (lines, y0, gap) => {
  const rows = Array.from({ length: ROWS }, () => []);
  // each side of the outline knows which lines it crosses
  for (const c of lines) for (let i = 0; i < c.length; i += 2) {
    const j = i + 2 < c.length ? i + 2 : 0; const py = c[i + 1]; const qy = c[j + 1]; if (py === qy) continue;
    const lo = py < qy ? py : qy; const hi = py < qy ? qy : py;
    for (let k = Math.max(0, Math.floor((lo - y0) / gap)); k < ROWS; k++) {
      const y = y0 + gap * k; if (y >= hi) break;
      if (y >= lo) rows[k].push([c[i] + ((y - py) * (c[j] - c[i])) / (qy - py), qy > py ? 1 : -1]);
    }
  }
  return rows.map((hits) => {
    hits.sort((a, b) => a[0] - b[0]);
    const out = []; let w = 0;
    hits.forEach(([x, d]) => { const was = w; w += d; if (!was !== !w) out.push(x); });
    return out;
  });
};
/** How much of a line is in one of two sets of stretches and not where `rule` wants it. */
const RULES = { union: (a, b) => a || b, difference: (a, b) => a && !b, intersect: (a, b) => a && b, xor: (a, b) => a !== b };
const strayAt = (a, b, got, rule) => {
  const cuts = [...a, ...b, ...got].sort((p, q) => p - q); const inside = (l, x) => { let n = 0; while (n < l.length && l[n] <= x) n++; return n % 2 === 1; };
  let bad = 0; let all = 0;
  for (let i = 0; i + 1 < cuts.length; i++) { const d = cuts[i + 1] - cuts[i]; if (d < 1e-9) continue; const m = cuts[i] + d / 2; const want = rule(inside(a, m), inside(b, m)); if (want) all += d; if (want !== inside(got, m) && d > 4) bad += d; }
  return [bad, all];
};
const known = new WeakMap(); // a contour Skia gave → its lines as numbers: one step's shape is what the next begins with
const numbers = (c) => known.get(c) || asNumbers(c);
/** The share of the wanted shape that is wrong in `got` (0 for a good result). */
const wrongShare = (a, b, got, op) => {
  const A = a.map(numbers); const B = b.map(numbers); const G = got.map((c) => { const v = asNumbers(c); known.set(c, v); return v; });
  let lo = Infinity; let hi = -Infinity; for (const c of [...A, ...B]) for (let i = 1; i < c.length; i += 2) { if (c[i] < lo) lo = c[i]; if (c[i] > hi) hi = c[i]; }
  if (!(hi > lo)) return 0;
  const gap = (hi - lo) / ROWS; const [ra, rb, rg] = [A, B, G].map(l => inkRows(l, lo + gap * 0.4871, gap));
  let bad = 0; let all = 0;
  for (let i = 0; i < ROWS; i++) { const [x, z] = strayAt(ra[i], rb[i], rg[i], RULES[op]); bad += x; all += z; }
  return bad / Math.max(all, bad, 1);
};
const FINE = 0.02;
const nudged = (contours, seed) => contours.map((c, ci) => c.map((p, i) => ({ ...p, x: p.x + 0.23 * Math.sin(seed * 12.9898 + ci * 7.1 + i * 78.233), y: p.y + 0.23 * Math.cos(seed * 39.346 + ci * 3.7 + i * 11.135) })));
/** `make` a shape from `a` and `b`, again from nudged points until it covers what it must; the best try. */
const checked = (a, b, op, make) => {
  let best = null; let least = Infinity; let last = Infinity;
  for (let k = 0; k < 6; k++) {
    let got = null;
    try { got = make(k ? nudged(a, k) : a, k && b.length ? nudged(b, k) : b); } catch { got = null; }
    if (!got) continue;
    const e = wrongShare(a, b, got, op);
    if (e < least) { best = got; least = e; }
    // two tries alike and nearly right: whole units on thin shapes, not a part that is missing
    if (e <= FINE || (e < 0.1 && Math.abs(e - last) < 0.01)) break;
    last = e;
  }
  return { got: best, wrong: least };
};

/** The outline with overlapping contours merged into one (holes kept). `whole` false: for a step on the way, the points are not put on whole units. */
export const removeOverlaps = (contours, { whole = true } = {}) => {
  if (!contours.length) return contours;
  const { got, wrong } = checked(contours, [], 'union', (cs) => run(keep => { const p = keep(toSk(cs)); return p.simplify() ? fromSk(p, cs, whole) : null; }));
  if (!got) throw new Error('These contours could not be joined.');
  // overlapping contours are still a good glyph; one with parts missing is not
  return wrong > 0.1 ? contours : got;
};
/** The same for contours filled by the even-odd rule, where what is covered twice is a hole. */
export const evenOddOutline = (contours) => run((keep) => { const p = keep(toSk(contours)); p.setFillType(PK.FillType.EVENODD); return p.simplify() ? fromSk(p, contours, false) : contours; });
/**
 * `a` cut by `b` (or, with `op` 'intersect', what of `a` lies in `b`) with the points as Skia gives them:
 * not rounded, not marked smooth.
 * For a caller that knows which of them are old points and puts those back as they were (eraser.js).
 * @returns {{ contours, moved: number }} `moved`: how far the points were shifted for a whole result (0 nearly always)
 */
export const cutLoose = (a, b, op = 'difference') => {
  need(); const tries = new Map(); const OP = op === 'intersect' ? PK.PathOp.INTERSECT : PK.PathOp.DIFFERENCE;
  const { got } = checked(a, b, op, (x, y) => run(keep => {
    const pa = keep(toSk(x)); const pb = keep(toSk(y)); pa.simplify(); pb.simplify();
    if (!pa.op(pb, OP)) return null;
    const out = correctDirections(contoursOf(pa, [...x, ...y], false)); tries.set(out, x === a ? 0 : 0.35); return out; // (turned the right way round, or the check would take a hole for ink)
  }));
  if (!got) throw new Error('These shapes could not be combined.');
  return { contours: got, moved: tries.get(got) };
};
/** A stroked path as clean contours. */
const cleanStroke = (p) => { p.setFillType(PK.FillType.WINDING); return removeOverlaps(contoursOf(p)); };

/**
 * Join, cut or intersect: `a` and `b` are sets of contours.
 * @param {'union'|'difference'|'intersect'|'xor'} op  difference is a minus b
 */
export const combine = (a, b, op) => {
  need();
  const OP = { union: PK.PathOp.UNION, difference: PK.PathOp.DIFFERENCE, intersect: PK.PathOp.INTERSECT, xor: PK.PathOp.XOR }[op];
  if (OP === undefined) throw new Error(`Unknown operation ${op}`);
  const { got } = checked(a, b, op, (x, y) => run(keep => {
    const pa = keep(toSk(x)); const pb = keep(toSk(y));
    // each side on its own first, so a shape's own overlaps don't count as the other side
    pa.simplify(); pb.simplify();
    return pa.op(pb, OP) ? fromSk(pa, [...x, ...y]) : null;
  }));
  if (!got) throw new Error('These shapes could not be combined.');
  return got;
};

// --- telling whether an outline overlaps itself --------------------------------------------

const boxOf = (c) => {
  let xMin = Infinity; let yMin = Infinity; let xMax = -Infinity; let yMax = -Infinity;
  c.forEach(p => { xMin = Math.min(xMin, p.x); yMin = Math.min(yMin, p.y); xMax = Math.max(xMax, p.x); yMax = Math.max(yMax, p.y); });
  return [xMin, yMin, xMax, yMax];
};
/** Whether a contour's line runs across itself. */
const crossesItself = (c) => {
  const l = asLines(c); const n = l.length; const side = (a, b, p) => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
  // the stretches from left to right: one is only held against those that begin before it ends (all pairs took most of the time)
  const S = l.map((a, i) => { const b = l[(i + 1) % n]; return { a, b, i, x0: Math.min(a.x, b.x), x1: Math.max(a.x, b.x), y0: Math.min(a.y, b.y), y1: Math.max(a.y, b.y) }; }).sort((s, t) => s.x0 - t.x0);
  for (let i = 0; i < n; i++) {
    const s = S[i];
    for (let j = i + 1; j < n && S[j].x0 <= s.x1; j++) {
      const t = S[j]; if (t.y1 < s.y0 || t.y0 > s.y1 || t.i - s.i === 1 || s.i - t.i === 1) continue;
      const { a, b } = s; const { a: p, b: q } = t;
      if (side(a, b, p) * side(a, b, q) < 0 && side(p, q, a) * side(p, q, b) < 0) return true;
    }
  }
  return false;
};
/** Whether a contour's points cover some area, also when its loops run opposite ways and add up to nothing. */
const coversSome = (c) => { let a = 0; for (let i = 1; i + 1 < c.length; i++) a += Math.abs((c[i].x - c[0].x) * (c[i + 1].y - c[0].y) - (c[i + 1].x - c[0].x) * (c[i].y - c[0].y)); return a / 2 > 1; };
const polyArea = (c) => { let a = 0; for (let i = 0; i < c.length; i++) { const p = c[i]; const q = c[(i + 1) % c.length]; a += p.x * q.y - q.x * p.y; } return a / 2; };

/**
 * Whether contours overlap each other. Skia joins overlapping contours and leaves others as
 * they are, so the outline overlaps when joining changes its contours (how many there are, or
 * where they reach; a contour can't have moved more than the rounding).
 */
const told = new WeakMap(); // (an outline is not changed in place: it is looked at once)
export const hasOverlaps = (contours) => { let had = told.get(contours); if (had === undefined) { had = overlapsIn(contours); told.set(contours, had); } return had; };
const overlapsIn = (contours) => {
  const real = contours.filter(c => c.length > 2 && coversSome(c) && !isSliver(c));
  if (!real.length || (real.length === 1 && !crossesItself(real[0]))) return false;
  const joined = run(keep => { const p = keep(toSk(real)); p.simplify(); return fromSk(p); });
  if (joined.length !== real.length) return true;
  // a contour over itself: joining takes away what was inked twice
  if (real.length === 1) return Math.abs(Math.abs(polyArea(asLines(real[0]))) - Math.abs(polyArea(asLines(joined[0])))) > 4;
  const key = (b) => b.map(v => Math.round(v / 2)).join(',');
  const before = real.map(c => boxOf(c)).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const after = joined.map(c => boxOf(c)).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  return before.some((b, i) => b.some((v, k) => Math.abs(v - after[i][k]) > 2)) && before.map(key).join() !== after.map(key).join();
};

// --- whole glyphs ------------------------------------------------------------------------------
const heads = new WeakMap(); // a glyph with a layer that is cut out → whether what lies under it overlaps
/** Whether a glyph has shapes that can be joined: what is cut out of it, kept or left out of the font stays a layer of its own. */
export const overlapsInGlyph = (g) => { const n = plainContours(g); if (n === g.contours.length) return hasOverlaps(g.contours); if (!heads.has(g)) heads.set(g, hasOverlaps(g.contours.slice(0, n))); return heads.get(g); };

/**
 * Remove overlaps in glyphs (contour glyphs only; composites keep their parts). In a variable
 * font the outlines of the other masters can't follow, so it is refused there.
 * @returns {{ project, changed: number[] }}
 */
export const removeOverlapsIn = (p, gids) => inOneGo(removingOverlapsIn(p, gids));
/** The same, giving way after each glyph (`inPieces`). */
export const removingOverlapsIn = function* (p, gids) {
  if (p.gvarInfo) throw new Error('Overlaps can’t be removed in a variable font: its other styles would no longer match.');
  const glyphs = p.glyphs.slice(); const changed = [];
  for (const gid of gids) {
    const g = glyphs[gid]; yield;
    if (!g || g.removed || g.components?.length || !g.contours.length || !overlapsInGlyph(g)) continue;
    const n = plainContours(g); const part = n < g.contours.length; const joined = removeOverlaps(part ? g.contours.slice(0, n) : g.contours);
    glyphs[gid] = { ...g, contours: part ? [...joined, ...g.contours.slice(n)] : joined, overlap: false, edited: true, instructions: null, vars: null, ...(part && { meta: { ...g.meta, layers: withPlain(g, joined.length) } }) };
    changed.push(gid);
  }
  return { project: changed.length ? { ...p, glyphs } : p, changed };
};

/** Glyphs whose contours overlap each other. */
export const glyphsWithOverlaps = (p) => inOneGo(findOverlaps(p));
/** The same letter by letter, for `inPieces`. */
export const findOverlaps = function* (p) {
  const out = []; for (let i = 0; i < p.glyphs.length; i++) { const g = p.glyphs[i]; if (g.removed || g.components?.length || !g.contours.length) continue; if (overlapsInGlyph(g)) out.push(i); yield out.length; }
  return out;
};

/**
 * Combine contours of one outline. `picked` are contour indices; for difference and intersect
 * the last one picked is the shape that cuts (or is kept where it overlaps) the others. The holes of what is picked go with it, picked or
 * not: left behind, a hole would be ink once the shape round it is gone.
 * `tools`: how many of the last picked are that shape, where one knows (a ring and its hole); otherwise it is worked out.
 * @returns {number[][]|null} the new contours, or null when there is nothing to do
 */
export const combineContours = (contours, picked, op, tools = 0) => {
  const given = [...new Set(picked)].filter(i => contours[i]?.length);
  if (op === 'union' ? given.length < 1 : given.length < 2 || given.length <= tools) return null;
  const outer = (s) => s.reduce((a, b) => (Math.abs(polyArea(contours[b])) > Math.abs(polyArea(contours[a])) ? b : a));
  const idx = [...wholeShapes(contours, contours.map((_, i) => i)).filter(s => s.length > 1 && given.includes(outer(s))).flat().filter(i => !given.includes(i)), ...given];
  const rest = contours.filter((_, i) => !idx.includes(i));
  if (op === 'union') return [...rest, ...removeOverlaps(contours.filter((_, i) => idx.includes(i)))];
  const last = idx[idx.length - 1]; const whole = tools ? idx.slice(-tools) : wholeShapes(contours, idx).find(s => s.includes(last));
  const tool = whole.length < idx.length ? whole : [last]; // (a contour and what is cut out of it alone: the two with each other)
  return [...rest, ...combine(idx.filter(i => !tool.includes(i)).map(i => contours[i]), tool.map(i => contours[i]), op)];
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
    return cleanStroke(p);
  });
};

const joinedOf = new WeakMap(); // the contours of a glyph → the same letter with its overlaps joined (a glyph's contours are never changed in place)
/**
 * The outline as the eye sees it: strokes that lie on each other joined into one shape, holes kept. Whatever goes
 * round an outline (a weight, a line along it) has to start from this, or it also goes round the parts of each
 * stroke that lie inside the others. Kept for each list of contours; the list itself when nothing overlaps or they could not be joined.
 */
export const joinedOutline = (contours) => {
  if (!contours?.length) return contours;
  const had = joinedOf.get(contours); if (had) return had;
  // (an outline that lies nowhere on itself is given back point for point; one that came with fractions of a unit, a part scaled for a
  // conjunct, keeps them when joined, as it is a step on the way)
  const whole = contours.every(c => c.every(p => Number.isInteger(p.x) && Number.isInteger(p.y)));
  let out = contours; try { if (hasOverlaps(contours)) out = removeOverlaps(contours, { whole }); } catch { /* as drawn */ }
  joinedOf.set(contours, out); joinedOf.set(out, out);
  return out;
};

/**
 * Make the outline heavier (d > 0) or lighter (d < 0) by d units on every side: of the letter as it looks, so
 * overlapping contours are joined first. `joined`: they are already (joinedOutline).
 */
export const offsetOutline = (contours, d, { join = 'miter', joined = false } = {}) => {
  if (!d || !contours.length) return contours;
  const plain = joined ? contours : joinedOutline(contours);
  const band = strokeContours(plain, 2 * Math.abs(d), { join });
  return combine(plain, band, d > 0 ? 'union' : 'difference');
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
    return cleanStroke(p);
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
    return cleanStroke(p);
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
  // only shapes the band reaches are cut; the others stay point for point
  const [x0, y0, x1, y1] = boxOf(band.flat());
  const hit = contours.map((c) => { const b = c.length > 2 ? boxOf(c) : null; return !!b && b[0] < x1 && b[2] > x0 && b[1] < y1 && b[3] > y0 && combine([c], band, 'intersect').length > 0; });
  const touched = contours.filter((_, i) => hit[i]);
  if (!touched.length || !combine(touched, band, 'intersect').length) return contours;
  return [...contours.filter((_, i) => !hit[i]), ...combine(touched, band, 'difference')];
};
