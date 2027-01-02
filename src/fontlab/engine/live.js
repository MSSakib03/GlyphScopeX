// Live pieces of a glyph: strokes that remember the hand's line, ends set on stems, and parts that
// stretch. Their outlines are ordinary contours in the glyph; `glyph.meta.live` keeps what they were
// made from, so they can be made again with another width, brush, end or size, in one glyph or in
// all of them.
//
//   { id, kind: 'stroke', line, raw, bends: places in the line added by hand, curled: [[from, to]] stretches laid as one curve by a handle, size, brush, steady, tol, at }
//   { id, kind: 'ends', base: contour, ends: [{ i, end, size, flip }], at }
//   { id, kind: 'join', items: strokes, base?: contours, at }   strokes shown as one shape, each still a stroke (joinStrokes)
//   { id, kind: 'part', part: glyph name, x, y, w, h, flipX, flipY, at }
//
// `at` knows its contours by their form ([hash, x, y] of each), wherever they are in the glyph and
// wherever they were moved. A contour changed by hand is no longer found: it stays as drawn, and
// the piece it came from is let go.

import { slidPart } from './partSliders';
import { curl } from './curl';
import { setOutline } from './edits';
import { setMeta, metaOf } from './source';
import { paintStroke } from './brushes';
import { pathOpsReady, removeOverlaps } from './pathops';
import { simplifyLine, simplifyLoop } from './drawTools';
import { correctDirections, exactBounds } from './outline';
import { inkSpans } from './stems';
import { putEnds } from './stemEnds';
import { chorded, squared } from './capEnds';
import { joinNibs } from './strokeWidths';
import { openTurns } from './openTurns';
import { modelled } from './modelLine';
import { REST } from './inkPool';
import { runsAfter } from './layerRuns';
import { serifAmong } from './serifEnds';

const r = Math.round;
let seq = 0;
export const newId = () => `l${Date.now().toString(36)}${(seq++).toString(36)}`;

/** A contour's form, whatever its place: [hash, first x, first y]. */
export const formOf = (c) => {
  let h = 2166136261; const mix = (n) => { h = Math.imul(h ^ (n & 0xFFFF), 16777619) >>> 0; };
  const { x: x0, y: y0 } = c[0]; mix(c.length);
  c.forEach((p) => { mix(r(p.x - x0)); mix(r(p.y - y0)); mix(p.on ? 1 : p.cubic ? 2 : 3); });
  return [h, r(x0), r(y0)];
};

/** The live pieces of a glyph that are still whole: [{ item, idx: contour indices, dx, dy }]. */
export const livePieces = (g) => {
  const items = metaOf(g).live;
  if (!items?.length || !g.contours?.length) return [];
  const forms = g.contours.map(c => (c.length ? formOf(c) : [0, 0, 0])); const taken = new Set(); const out = [];
  items.forEach((item) => {
    const [h0, x0, y0] = item.at?.[0] || [];
    const found = forms.flatMap((f, i) => (f[0] === h0 && !taken.has(i) ? [i] : [])).sort((a, b) => Math.hypot(forms[a][1] - x0, forms[a][2] - y0) - Math.hypot(forms[b][1] - x0, forms[b][2] - y0));
    for (const i of found) {
      const dx = forms[i][1] - x0; const dy = forms[i][2] - y0; const idx = [i];
      const all = item.at.slice(1).every(([h, x, y]) => { const j = forms.findIndex((f, k) => !taken.has(k) && !idx.includes(k) && f[0] === h && Math.abs(f[1] - x - dx) <= 1 && Math.abs(f[2] - y - dy) <= 1); if (j >= 0) idx.push(j); return j >= 0; });
      if (all) { idx.forEach(k => taken.add(k)); out.push({ item, idx, dx, dy }); break; }
    }
  });
  return out;
};

const shift = (c, dx, dy) => (dx || dy ? c.map(p => ({ ...p, x: p.x + dx, y: p.y + dy })) : c);
const shiftLine = (l, dx, dy) => (dx || dy ? l.map(([x, y, ...more]) => [x + dx, y + dy, ...more]) : l);
/** The piece as it is where it stands now. */
export const pieceNow = ({ item, dx, dy }) => {
  if (!dx && !dy) return item;
  if (item.kind === 'stroke') return { ...item, line: shiftLine(item.line, dx, dy), ...(item.raw ? { raw: shiftLine(item.raw, dx, dy) } : {}) };
  if (item.kind === 'ends') return { ...item, base: shift(item.base, dx, dy), ...(item.whole && { whole: shift(item.whole, dx, dy) }) };
  if (item.kind === 'join') return { ...item, items: item.items.map(x => pieceNow({ item: x, dx, dy })), ...(item.base ? { base: item.base.map(c => shift(c, dx, dy)) } : {}) };
  return { ...item, x: item.x + dx, y: item.y + dy };
};

// --- strokes -----------------------------------------------------------------------------------------

const one = (v) => Math.round(v * 10) / 10;
/** A hand's line with only the places that matter, small enough to keep: [x, y, pressure, ms, turn, corner, pace]. `corner` (1) only where the hand planted one (pauseCorners.js); 2 on the first place: the line is steadied by its course (modelLine.js). `pace` only on the first place of a piece of a longer line: the hand's usual pace along all of it (nibMoves.js `usualPace`). `every`: of a line with times each so many-th place is kept (1: all of them, for one that was packed before). */
export const packLine = (pts, tol = 0.6, every = Math.max(1, Math.min(6, pts.length >> 3))) => {
  // pressure counts as a third direction, so a place where it changes is kept
  const keep = new Set(simplifyLine(pts.map((p, i) => ({ ...p, i })), tol).map(p => p.i));
  if (pts.some(p => p.p != null)) { let last = pts[0].p; pts.forEach((p, i) => { if (Math.abs((p.p ?? 0) - (last ?? 0)) > 0.04) { keep.add(i); last = p.p; } }); }
  if (pts.some(p => p.t)) pts.forEach((_, i) => { if (i % every === 0) keep.add(i); });
  pts.forEach((p, i) => { if (p.corner === true) keep.add(i); });
  pts.forEach((p, i) => { if (i && (p.t || 0) - (pts[i - 1].t || 0) > REST) { keep.add(i - 1); keep.add(i); } }); // (a rest of the hand: ink may pool there)
  const t0 = pts[0].t || 0; const timed = pts.some(p => p.t);
  // only what is unknown is left off the end: a pressure or turn of 0 is said
  return pts.filter((_, i) => keep.has(i)).map((p, i) => { const a = [one(p.x), one(p.y), p.p == null ? null : Math.round(p.p * 100) / 100, timed ? r((p.t || t0) - t0) : null, p.turn == null ? null : r(p.turn), p.corner === true ? 1 : p.way === 2 ? 2 : null, !i && p.pace > 0 ? Math.round(p.pace * 1000) / 1000 : null]; while (a.length > 2 && a[a.length - 1] === null) a.pop(); return a; });
};
export const openLine = (l) => l.map(([x, y, p = null, t = 0, turn = null, corner = null, pace = null]) => ({ x, y, t: t || 0, ...(p !== null ? { p } : {}), ...(turn !== null ? { turn } : {}), ...(corner === 2 ? { way: 2 } : corner ? { corner: true } : {}), ...(pace ? { pace } : {}) }));

/** A stroke to be painted and kept. PathKit must have loaded for `drawPiece`. `exact`: a line made by a ruler or a true shape, kept to a tenth of a unit. */
export const strokePiece = ({ line, raw, size, brush, steadyBy = 0, tolerance = 1.5, exact = false }) => {
  const L = packLine(line.length > 2 ? modelled(line) : line, exact ? 0.1 : 0.4); const straight = line.length === 2;
  return { id: newId(), kind: 'stroke', line: L, ...(straight && raw?.length > 2 ? { raw: packLine(raw) } : {}), size: r(size), brush, ...(steadyBy ? { steady: one(steadyBy) } : {}), tol: one(tolerance) };
};

// a ring: the line comes back to where it began
const isRing = (l) => l.length > 3 && Math.hypot(l[0][0] - l[l.length - 1][0], l[0][1] - l[l.length - 1][1]) < 1;
/** The points a stroke is bent by, as places in its line. */
export const strokeKnots = (item) => {
  const pts = item.line.map(([x, y], i) => ({ x, y, i })); const b = exactBounds([pts.map(p => ({ ...p, on: true }))]);
  const span = b ? Math.max(b.xMax - b.xMin, b.yMax - b.yMin) : 0;
  const tol = Math.max(3, span * 0.045);
  const found = isRing(item.line) ? simplifyLoop(pts.slice(0, -1), tol) : simplifyLine(pts, tol);
  // bends added by hand count wherever they lie, also on a straight stretch
  const all = new Set([...found.map(p => p.i).filter(i => !(item.curled || []).some(([a, z]) => (i > a && i < z) || (i !== 0 && i !== pts.length - 1 && [a, z].some(q => q !== i && pts[q] && Math.hypot(pts[q].x - pts[i].x, pts[q].y - pts[i].y) < span * 0.12)))), ...(item.bends || [])]);
  return pts.filter(p => all.has(p.i));
};
/** Bend a stroke's line: the knot goes along, its neighbours stay, what lies between follows softly. (What the pen said, `raw` of a straight stroke, is read by shares of the way and stays.) */
export const bendStroke = (item, knots, k, dx, dy) => {
  const l = item.line; const s = [0]; for (let i = 1; i < l.length; i++) s.push(s[i - 1] + Math.hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1]));
  // in a ring the start is also the end, and the last knot's neighbour
  const ring = isRing(l); const end = l.length - 1;
  const at = knots[k].i; const lo = k ? knots[k - 1].i : at; const hi = k < knots.length - 1 ? knots[k + 1].i : ring ? end : at;
  const back = ring && k === 0 && knots.length > 1 ? knots[knots.length - 1].i : -1; // from here on the line runs back to the start
  // a straight stroke gets places in between, or it could not bend
  const weight = (i) => { if (i === at) return 1; if (back >= 0 && i > back) { const t = (s[i] - s[back]) / (s[end] - s[back] || 1); return t * t * (3 - 2 * t); } const [from, to] = i < at ? [lo, at] : [hi, at]; if (from === to || (i < at ? i <= from : i >= from)) return 0; const t = (s[i] - s[from]) / (s[to] - s[from] || 1); return t * t * (3 - 2 * t); };
  return { ...item, line: l.map(([x, y, ...more], i) => { const w = weight(i); return [one(x + dx * w), one(y + dy * w), ...more]; }) };
};
/** A line with a new place in its longest straight stretch near (x, y), so it can be bent there. */
export const addKnot = (item, x, y) => {
  const l = item.line; let best = null;
  for (let i = 0; i < l.length - 1; i++) { const [ax, ay] = l[i]; const [bx, by] = l[i + 1]; const L2 = (bx - ax) ** 2 + (by - ay) ** 2 || 1; const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / L2)); const d = Math.hypot(ax + (bx - ax) * t - x, ay + (by - ay) * t - y); if (!best || d < best.d) best = { i, t, d }; }
  if (!best) return item;
  const a = l[best.i]; const b = l[best.i + 1]; const mid = [2, 3, 4].map(k => (a[k] == null || b[k] == null ? null : a[k] + (b[k] - (k === 4 ? Math.round((b[k] - a[k]) / 180) * 180 : 0) - a[k]) * best.t)); // (a nib is the same after half a turn: from 175° to 5° it is ten degrees)
  // on the line itself, wherever in the stroke's width the pointer was: the stroke looks as before
  const n = best.i + 1;
  return { ...item, ...(item.curled ? { curled: item.curled.map(q => q.map(i => (i >= n ? i + 1 : i))) } : {}), bends: [...(item.bends || []).map(i => (i >= n ? i + 1 : i)), n], line: [...l.slice(0, n), [one(a[0] + (b[0] - a[0]) * best.t), one(a[1] + (b[1] - a[1]) * best.t), ...mid], ...l.slice(n)] };
};

// --- parts that stretch ------------------------------------------------------------------------------

/** Make a drawing `w` × `h` without changing its stems: only what lies between the outer ones stretches. */
export const stretchKeep = (contours, w, h) => {
  const b = exactBounds(contours); if (!b) return contours;
  const map = (axis, lo, hi, want) => {
    const have = hi - lo; if (!have || Math.abs(want - have) < 0.5) return v => v;
    // the first and last stems, seen at the middle and the quarters
    const looks = [0.5, 0.3, 0.7].map(t => inkSpans(contours, axis, axis === 'x' ? b.yMin + (b.yMax - b.yMin) * t : b.xMin + (b.xMax - b.xMin) * t)).filter(s => s.length > 1);
    if (!looks.length) return v => lo + ((v - lo) * want) / have;
    const a = Math.max(...looks.map(s => s[0][1] - lo).filter(v => v < have * 0.48), 0); const z = Math.max(...looks.map(s => hi - s[s.length - 1][0]).filter(v => v < have * 0.48), 0);
    const mid = have - a - z; const room = want - a - z;
    if (room < 1 || mid < 1) return v => lo + ((v - lo) * want) / have;
    return v => (v <= lo + a ? v : v >= hi - z ? v + want - have : lo + a + ((v - lo - a) * room) / mid);
  };
  const fx = map('x', b.xMin, b.xMax, w ?? b.xMax - b.xMin); const fy = map('y', b.yMin, b.yMax, h ?? b.yMax - b.yMin);
  return contours.map(c => c.map(p => ({ ...p, x: r(fx(p.x)), y: r(fy(p.y)) })));
};
export const partPiece = (p, name, { x = 0, y = 0, w, h, flipX = false, flipY = false } = {}) => {
  const b = exactBounds(p.glyphs.find(g => g.name === name && !g.removed)?.contours || []); if (!b) return null;
  return { id: newId(), kind: 'part', part: name, x: r(x), y: r(y), w: r(w ?? b.xMax - b.xMin), h: r(h ?? b.yMax - b.yMin), ...(flipX ? { flipX } : {}), ...(flipY ? { flipY } : {}) };
};

// --- making the outlines -----------------------------------------------------------------------------

const glyphNamed = (p, name) => p.glyphs.find(g => g.name === name && !g.removed);
/** Contours of a glyph by name, for patterns and ends of one's own. */
export const shapesOf = (p) => (name) => glyphNamed(p, name)?.contours || [];
/** Which glyphs a piece is made from. */
const madeFrom = (it) => (it.kind === 'join' ? it.items.flatMap(x => madeFrom(x)) : it.kind === 'part' ? [it.part, ...(it.slides || []).map(s => s[0])] : it.kind === 'ends' ? it.ends.map(e => e.end).filter(e => e.startsWith('glyph:')).map(e => e.slice(6)) : it.brush?.motif?.startsWith('glyph:') ? [it.brush.motif.slice(6)] : []);

/**
 * The nib along a stroke as it is painted: what the hand set (`item.nibs`) and, for a brush that thins
 * its joins (`brush.thinJoins`), the thinning where it joins the other strokes of the letter.
 * @param around  the other pieces of the glyph (live items; only strokes count). None: the stroke by itself.
 */
export const joinedNibs = (item, around = null) => {
  const amount = Number(item.brush?.thinJoins) || 0; const others = amount > 0 ? (around || []).filter(o => o && o.kind === 'stroke' && o.id !== item.id && o.line?.length > 1) : [];
  const own = !others.length ? item.nibs || null : joinNibs([item, ...others].map(o => ({ line: o.line, size: o.size, nibs: o.nibs })), 0, amount);
  return Number(item.brush?.openTurns) > 0 || Number(item.brush?.thinTops) > 0 ? openTurns(item, own) : own; // (a brush that keeps its tight turns open, or its round tops lighter: thinner in them)
};
/** Whether a brush paints a stroke by the letter's others: it thins its joins, or sets serifs where no other stroke is. */
export const minds = (brush) => Number(brush?.thinJoins) > 0 || !!brush?.serif;
const strokesOnly = (around) => (around || []).filter(o => o && o.kind === 'stroke');
/** The live strokes of a glyph as they stand now, for `drawPiece`'s `around`. */
export const strokesAround = (g) => strokesOf(g).map(x => x.item);
/** Every live stroke of a glyph as it stands now, those of joined ones as well: [{ item, idx: the contours that show it, join: the id of what it is joined in, or null }]. */
export const strokesOf = (g) => livePieces(g).flatMap((x) => { const now = pieceNow(x); return now.kind === 'stroke' ? [{ item: now, idx: x.idx, join: null }] : now.kind === 'join' ? now.items.map(item => ({ item, idx: x.idx, join: now.id })) : []; });

/** The contours of a piece. Strokes need PathKit. `around`: the glyph's other pieces, for a brush that thins its joins. */
export const drawPiece = (p, item, around = null) => {
  if (item.kind === 'stroke') return paintStroke(openLine(item.line), item.size, serifAmong(item, strokesOnly(around)), { raw: openLine(item.raw || item.line), steadyBy: item.steady || 0, tolerance: item.tol || 1.5, shapeOf: shapesOf(p), nibs: joinedNibs(item, around) /* brush engine 2: the nib set by hand along the line */ });
  if (item.kind === 'join') { const all = [...(item.base || []), ...item.items.flatMap(x => drawPiece(p, x, around ? [...around, ...item.items] : minds(x.brush) ? item.items : null))]; return all.length ? removeOverlaps(all) : []; }
  if (item.kind === 'ends') return [putEnds(item.base, item.ends, shapesOf(p))];
  const src = slidPart(shapesOf(p), item.part, item.slides); if (!src.length) return []; const own = item.slides?.length ? exactBounds(shapesOf(p)(item.part)) : null; const now = own && exactBounds(src);
  // (a slider that makes the part longer makes it longer here too: the stretch is beside that)
  const plain = stretchKeep(src, own ? item.w + (now.xMax - now.xMin) - (own.xMax - own.xMin) : item.w, own ? item.h + (now.yMax - now.yMin) - (own.yMax - own.yMin) : item.h); const b = exactBounds(plain); const made = item.curl ? curl(plain, item.curl, { far: !!item.curlFar }) : plain; // (placed by the shape before it is curled, so that the end that is held stays)
  const out = made.map(c => c.map(q => ({ ...q, x: r(item.x + (item.flipX ? b.xMax - q.x : q.x - b.xMin)), y: r(item.y + (item.flipY ? b.yMax - q.y : q.y - b.yMin)) })));
  return !!item.flipX !== !!item.flipY ? correctDirections(out) : out;
};
/** A piece that knows the contours it made. */
export const placedPiece = (item, contours) => ({ ...item, raw: item.raw || undefined, at: contours.map(formOf) });
const placed = placedPiece;

/** Add a piece to a glyph (`contours`: its outline when it is drawn already). */
export const addPiece = (p, gid, item, contours = null) => {
  const g = p.glyphs[gid]; const made = contours || drawPiece(p, item, minds(item.brush) ? strokesAround(g) : null);
  if (!made.length) return p;
  const kept = livePieces(g).map(x => x.item);
  const q = contours ? p : setOutline(p, gid, { contours: [...g.contours, ...made] });
  return setMeta(q, [gid], { live: [...kept, placed(item, made)] });
};

/**
 * Change live pieces: `fn(item, gid)` gives the new item, the same one (no change), several (it was parted:
 * none of them, and its outline goes), or null to let it go. The outlines are made again; the glyph's width stays.
 */
export const changePieces = (p, gids, fn) => {
  let q = p;
  gids.forEach((gid) => {
    const g = q.glyphs[gid]; const pieces = livePieces(g);
    if (!pieces.length) return;
    const items = []; let contours = g.contours; let any = false; const gone = new Set(); const put = new Map();
    // (for a brush that thins its joins: the letter's strokes as they stand, the changed ones as they will be)
    const nows = pieces.map(pieceNow); const around = nows.some(it => (it.items || [it]).some(q => q.kind === 'stroke' && minds(q.brush))) ? nows.slice() : null;
    /** Strokes joined into one shape: each is changed by itself, and the shape made again of them. */
    const joined = (now) => {
      let new0 = false; const next = now.items.flatMap((q) => { const x = fn(q, gid); if (x === q || x === undefined) return [q]; new0 = true; return x === null ? [] : Array.isArray(x) ? x : [x]; });
      if (!new0) return now; if (!next.length && !now.base?.length) return null; return next.length === 1 && !now.base?.length ? next[0] : { ...now, items: next };
    };
    pieces.forEach((x, k) => {
      const now = nows[k]; let next = fn(now, gid); if (now.kind === 'join' && (next === now || next === undefined)) next = joined(now);
      // (a stroke let go stays drawn as it is; one taken out of a joined shape goes with its ink)
      if (next === null) { any = true; if (around) around[k] = null; if (now.kind === 'join') { put.set(x.idx[0], []); x.idx.slice(1).forEach(i => gone.add(i)); } return; }
      if (next === now || next === undefined) { items.push(x.item); return; }
      if (Array.isArray(next)) {
        const others = around ? [...around.filter((_, j) => j !== k), ...next] : null; const parts = next.map(it => ({ it, made: drawPiece(q, it, others) })).filter(x => x.made.length);
        any = true; if (around) around[k] = parts[0]?.it || null; parts.forEach(x => items.push(placed(x.it, x.made))); put.set(x.idx[0], parts.flatMap(y => y.made)); x.idx.slice(1).forEach(i => gone.add(i)); return;
      }
      if (around) around[k] = next;
      const made = drawPiece(q, next, around); if (!made.length) { items.push(x.item); return; }
      any = true; items.push(placed(next, made)); put.set(x.idx[0], made); x.idx.slice(1).forEach(i => gone.add(i));
    });
    if (!any) return;
    // (each stroke stays in its layer, also where its outline has more shapes now, or fewer)
    const layers = put.size ? runsAfter(g, contours.map((_, i) => put.get(i)?.length ?? (gone.has(i) ? 0 : 1))) : g.meta.layers;
    if (put.size) contours = contours.flatMap((c, i) => put.get(i) || (gone.has(i) ? [] : [c]));
    if (put.size) q = setOutline(q, gid, { contours });
    q = setMeta(q, [gid], { live: items, ...(layers !== g.meta.layers && { layers }) });
  });
  return q;
};
/**
 * Thin the joins again: every stroke of these glyphs whose brush thins its joins is painted once more
 * with the letter's other strokes in view. For after a stroke was added, moved or taken away, since
 * the strokes it touches were painted before it was there. Strokes need PathKit.
 */
export const rejoin = (p, gids) => changePieces(p, gids, it => (it.kind === 'stroke' && minds(it.brush) ? { ...it } : it));

/** Take a piece and its outline out of a glyph. */
export const removePiece = (p, gid, id) => {
  const x = livePieces(p.glyphs[gid]).find(q => q.item.id === id);
  if (!x) return livePieces(p.glyphs[gid]).some(q => q.item.items?.some(it => it.id === id)) ? changePieces(p, [gid], it => (it.id === id ? null : it)) : p;
  const q = setOutline(p, gid, { contours: p.glyphs[gid].contours.filter((_, i) => !x.idx.includes(i)) });
  return setMeta(q, [gid], { live: metaOf(p.glyphs[gid]).live.filter(i => i.id !== id) });
};

// --- strokes as one shape ------------------------------------------------------------------------------

/**
 * The strokes of a glyph shown as one shape, without the lines where they lie on one another, and each of them still a
 * stroke: it can be bent, thickened, rubbed out, and the shape is made again. Plain contours go into the shape as they are.
 * PathKit must have loaded. The same project when there is nothing to join.
 * @param has  (contour number) → whether it is to be joined (the layer in hand)
 */
export const joinStrokes = (p, gid, has = () => true) => {
  const g = p.glyphs[gid]; const pieces = livePieces(g); const those = pieces.filter(x => ['stroke', 'join'].includes(x.item.kind) && x.idx.every(has)); if (!those.length) return p;
  const used = new Set(those.flatMap(x => x.idx)); const locked = new Set(pieces.filter(x => !those.includes(x)).flatMap(x => x.idx));
  const plain = g.contours.map((_, i) => i).filter(i => has(i) && !used.has(i) && !locked.has(i)); const nows = those.map(pieceNow);
  if (those.length + plain.length < 2) return p;
  const base = [...nows.flatMap(it => it.base || []), ...plain.map(i => g.contours[i])];
  const item = { id: newId(), kind: 'join', items: nows.flatMap(it => (it.kind === 'join' ? it.items : [it])).map(it => ({ ...it, at: undefined })), ...(base.length ? { base } : {}) };
  const made = drawPiece(p, item, null); if (!made.length) return p;
  const all = new Set([...used, ...plain]); const first = Math.min(...all); const ids = new Set(those.map(x => x.item.id));
  const q = setOutline(p, gid, { contours: g.contours.flatMap((c, i) => (i === first ? made : all.has(i) ? [] : [c])) });
  return setMeta(q, [gid], { live: [...pieces.map(x => x.item).filter(it => !ids.has(it.id)), placed(item, made)] });
};
/** The joined strokes of a glyph as strokes of their own again (`has`: as above). */
export const partStrokes = (p, gid, has = () => true) => {
  const g = p.glyphs[gid]; const pieces = livePieces(g); const those = pieces.filter(x => x.item.kind === 'join' && x.idx.every(has)); if (!those.length) return p;
  let contours = g.contours; const live = pieces.filter(x => !those.includes(x)).map(x => x.item); const put = new Map(); const gone = new Set();
  those.forEach((x) => { const now = pieceNow(x); const parts = now.items.map(it => ({ it, made: drawPiece(p, it, minds(it.brush) ? now.items : null) })).filter(y => y.made.length); live.push(...parts.map(y => placed(y.it, y.made))); put.set(x.idx[0], [...(now.base || []), ...parts.flatMap(y => y.made)]); x.idx.slice(1).forEach(i => gone.add(i)); });
  contours = contours.flatMap((c, i) => put.get(i) || (gone.has(i) ? [] : [c]));
  return setMeta(setOutline(p, gid, { contours }), [gid], { live });
};
export const hasJoined = (g) => !!g?.meta?.live?.some(it => it.kind === 'join');

// --- ends of stems ------------------------------------------------------------------------------------

/**
 * Set an end on chosen stem ends. `spots`: [[contour index, index of the first point of the end]].
 * A contour with live ends keeps the ones it has. `end` null takes them off.
 */
export const setEnds = (p, gid, spots, { end, size = 100, flip = false, corner = false, unit, level = true }) => {
  const g = p.glyphs[gid]; const pieces = livePieces(g); let contours = g.contours.slice(); let items = pieces.map(x => x.item); let any = false;
  [...new Set(spots.map(s => s[0]))].forEach((ci) => {
    const x = pieces.find(q => q.idx.includes(ci) && q.item.kind === 'ends');
    // a live stroke has corners of its own; given an end (a cap, with the point it goes to) it becomes a plain outline
    const stroke = pieces.find(q => q.idx.includes(ci) && q.item.kind !== 'ends'); if (stroke && (corner || !end || !spots.some(s => s[0] === ci && s[3] !== undefined))) return;
    if (stroke) items = items.filter(q => q.id !== stroke.item.id);
    let was = x ? pieceNow(x) : { id: newId(), kind: 'ends', base: g.contours[ci], ends: [] };
    // a point of the outline as it looks, back in the outline underneath
    const first = was.base; const under = (i) => { const q = g.contours[ci][i]; return first.findIndex(b => b.on && Math.abs(b.x - q.x) < 1 && Math.abs(b.y - q.y) < 1); };
    let ends = was.ends.slice();
    // an end that is not one straight cut is made one first; `whole` keeps the outline as it was, for when the ends are taken off
    const marks = spots.filter(s => s[0] === ci && s[3] !== undefined).map(([, i, inBase, j]) => [i, j].map(q => first[inBase ? q : under(q)])); const cutAt = new Map();
    if (end && !corner) marks.forEach(([A, B]) => {
      const i = was.base.indexOf(A); const j = was.base.indexOf(B); if (i < 0 || j < 0 || (!level && j === (i + 1) % was.base.length)) return; const made = level ? squared(was.base, i, j) : chorded(was.base, i, j); if (made.contour === was.base) return;
      const held = ends.map(e => [e, was.base[e.i]]); was = { ...was, base: made.contour, whole: was.whole || first }; ends = held.flatMap(([e, q]) => { const at = made.contour.indexOf(q); return at < 0 ? [] : [{ ...e, i: at }]; }); cutAt.set(A, made.contour[made.i]);
    });
    spots.filter(s => s[0] === ci).forEach(([, i, inBase]) => { const q = first[inBase ? i : under(i)]; const at = was.base.indexOf(cutAt.get(q) || q); if (at < 0) return; ends = ends.filter(e => e.i !== at); if (end) ends.push({ i: at, end, size, ...(flip ? { flip } : {}), ...(corner ? { corner: true, unit } : {}) }); });
    const next = { ...was, ends }; const made = ends.length ? drawPiece(p, next) : [was.whole || was.base];
    contours[ci] = made[0]; any = true;
    items = items.filter(q => q.id !== was.id); if (ends.length) items.push(placed(next, made));
  });
  return any ? setMeta(setOutline(p, gid, { contours }), [gid], { live: items }) : p;
};

/** When a glyph others are made from changes, they follow. Goes after every change to the project. */
export const followLive = (prev, next) => {
  if (!prev || prev.glyphs === next.glyphs) return next;
  const users = []; next.glyphs.forEach((g, i) => { if (!g.removed && g.meta?.live?.some(it => madeFrom(it).length)) users.push(i); });
  if (!users.length) return next;
  const changed = new Set(); next.glyphs.forEach((g, i) => { if (prev.glyphs[i] && prev.glyphs[i] !== g && prev.glyphs[i].contours !== g.contours) changed.add(g.name); });
  if (!changed.size) return next;
  // a glyph comes after those it is made from, so parts of parts follow too; each is made once, also in a circle
  const byName = new Map(users.map(i => [next.glyphs[i].name, i])); const seen = new Set(); const order = [];
  const visit = (i) => { if (seen.has(i)) return; seen.add(i); next.glyphs[i].meta.live.flatMap(madeFrom).forEach(n => { if (byName.has(n)) visit(byName.get(n)); }); order.push(i); };
  users.forEach(visit);
  const byHand = new Set(changed); let q = next;
  order.filter(i => !byHand.has(next.glyphs[i].name)).forEach((i) => {
    const before = q.glyphs[i];
    q = changePieces(q, [i], it => (madeFrom(it).some(n => changed.has(n)) && ((it.kind !== 'stroke' && it.kind !== 'join') || pathOpsReady()) ? { ...it } : it));
    if (q.glyphs[i].contours !== before.contours) changed.add(before.name);
  });
  return q;
};
