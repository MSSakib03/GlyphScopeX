// The draft: what a gesture shows while it lasts (the stroke in progress, the ring at the pointer,
// the marquee, the lasso, the snap guide, the knife's and the measure's line), painted on canvases
// over the scene once a frame. Nothing here is React state, and no path text is made for a move.
//
// A brush stroke grows by its end only: what the tip covered further back does not change any more
// (steadying, the taper of the end and the tip's growing reach a known way back), so that part is
// painted once and kept, and each frame only the tail is worked out again. The cost of a move then
// does not grow with the length of the stroke. Not so for a brush that thins with the pace of the
// whole stroke or has a rough edge (the edge is read at the stops, and those lie elsewhere in a
// piece), nor for a pattern: these are painted whole each frame, as they always were.

import { modelReach, modelled } from '../fontlab/engine/modelLine';
import { brushPreview, brushStops, cleanBrush, coverSteps, growthOf, strokeCover, tipRing } from '../fontlab/engine/brushes';

const far = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/** Whether a brush's stroke can be painted piece by piece and look as the whole does. */
export const growable = (brush) => growthOf(brush, 1).pieces;

/**
 * A brush stroke painted piece by piece.
 * @param size   the brush's width, in the units of the points
 * @param brush  the brush (brushes.js)
 * @param o      steadyBy: as `brushStops`; unit: one pixel of the screen in those units
 * @returns {{ step: (pts: object[], ahead?: object[]) => { settle: object[][], tail: object[][] }, from: () => number }}
 *   `step` takes the whole line so far (it only ever grows at its end) and the places the pointer is
 *   expected at next (shown, never kept); `settle`: polygons to paint for good, `tail`: polygons for this frame only
 */
export const strokeGrower = (size, brush, { steadyBy = 0, unit = 1 } = {}) => {
  const { brush: b, inL, outL, reach, later } = growthOf(brush, size); // (`later`: only the line's own beginning tapers in)
  const seen = steadyBy ? modelReach(steadyBy) : 0; // (what a place becomes by steadying depends on the line this far round it)
  const END = Math.max(seen, outL / 0.9, size * 0.5, reach) + size * 0.6 + 8 * unit; // this far back the end of the line still changes: the steadying, the taper, the tip growing and shrinking
  const HEAD = seen + size * 0.6 + reach + 8 * unit; // a piece worked out by itself is not to be trusted this near its own beginning
  const CHUNK = Math.max(16 * unit, size * 0.25); // kept this much at a time
  const flatOf = (stops) => coverSteps(stops, b).flat();
  let from = 0; let edge = null;
  return {
    from: () => from,
    step(pts, ahead = []) {
      if (!pts.length) return { settle: [], tail: [] };
      const sub = modelled(from ? pts.slice(from) : pts); const win = ahead.length ? [...sub, ...ahead] : sub;
      const stops = brushStops(win, size, from ? later : b, { raw: win, steadyBy });
      if (stops.length < 3) return { settle: [], tail: flatOf(stops) };
      const ds = [0]; for (let i = 1; i < stops.length; i++) ds.push(ds[i - 1] + far(stops[i], stops[i - 1]));
      const L = ds[ds.length - 1];
      // where what is kept ends, in this piece: the stop nearest to the place remembered
      let cov = 0;
      if (edge) { let best = Infinity; for (let i = 0; i < stops.length && ds[i] <= 2 * HEAD + CHUNK; i++) { const d = far(stops[i], edge); if (d < best) { best = d; cov = i; } } }
      let guess = 0; for (let i = 0; i < ahead.length; i++) guess += far(i ? ahead[i - 1] : sub[sub.length - 1], ahead[i]);
      const upTo = L - guess - END;
      // (the tip's shapes are worked out from just before that place on: what lies before it is kept already)
      const base = Math.max(0, cov - 1); const cover = coverSteps(stops.slice(base), b); // cover[i]: what the tip covers from stop base + i to the next (polygons)
      if (upTo - ds[cov] < CHUNK || (!from && L * 0.85 < inL + outL)) return { settle: [], tail: cover.flat() };
      let last = cov; while (last + 1 < stops.length && ds[last + 1] <= upTo) last++;
      const settle = cover.slice(0, last - base).flat();
      edge = { x: stops[last].x, y: stops[last].y };
      // the next piece begins HEAD before that place: at the hand's own place that far back along its line (never nearer)
      const want = ds[last] - HEAD; let k = 0; let gone = 0;
      while (k < sub.length - 1) { const d = far(sub[k + 1], sub[k]); if (gone + d > want) break; gone += d; k++; }
      from += k;
      return { settle, tail: cover.slice(Math.max(0, last - 1 - base)).flat() };
    },
  };
};

const HELD = '#0d9488'; // the ring near a ruler that will take the line (the rulers' own colour)
const CORNER = '#2563eb'; // a corner planted by a rest of the hand
const INK = { brush: 0.6, pencil: 1, eraser: 0.4 }; // how strong the line under way is shown (the whole of it at once, so that where it crosses itself it is no darker)

/**
 * The painter of the draft. `attach` gives it its canvases, `set` what to show, `paint` draws at once
 * (inside a frame), `ask` in the next frame.
 * `away` (wholeStroke.js): works out long strokes that are painted whole without holding up the page.
 * What it shows, all optional (null: nothing):
 *   place    { x, y, s }: where the letter's origin is on screen and how many pixels a unit is
 *   stroke   { id, kind: 'brush'|'pencil'|'eraser', pts, ahead?, lines?, grow, size, brush?, steadyBy?, shapeOf?, rub? } (`rub`: a nib that rubs out: painted in the eraser's red)
 *            `lines` ([{ pts, raw }]): the lines to paint when they are not the hand's own (`grow` false: straight, on a ruler, tidy, mirrored)
 *   ring     { kind: 'brush'|'eraser', sx, sy, size, brush?, turn?, held? }
 *   marquee  { x0, y0, x1, y1 } on screen;  lasso  [{ x, y }] on screen
 *   guide    { x, y } in units, either may be null; nx, ny: the names of the lines, said beside the pointer (`at`, in units); dot: { x, y }, a crossing of the grid
 *   mark     { x, y, on } in units: the end of a stroke that can be gone on with (`on`: the pointer is near enough)
 *   dots     [{ x, y }] in units: corners the hand planted by resting
 *   line     { a, b, knife: boolean, hits?: [{ x, y }], beside?: [{ a, b }], gap?: number } in units; `beside`: every cut the knife makes, `gap`: how much ink goes along each
 */
export const draftPainter = ({ frame = (fn) => requestAnimationFrame(fn), unframe = (id) => cancelAnimationFrame(id), Path = globalThis.Path2D, away = null } = {}) => {
  let els = null; let w = 0; let h = 0; let k = 1; let tint = null;
  const S = { place: null, stroke: null, ring: null, marquee: null, lasso: null, box: null, guide: null, line: null, mark: null, dots: null, print: null, turn: 0 }; // turn: how far the page is turned (its writing stays upright); print: the tip where a finger came down, for a moment (as `ring`)
  let cur = null; // the stroke under way: { id, kind, whole (what is kept of it, a path), grower, n, at }
  let kept = []; // strokes let go, shown until their outline is: [{ kind, path, tint, width }]
  let tailBox = null; let overBox = null; let asked = null; let keepTimer = null; let stale = true; let ringTip = null;

  const drawn = new WeakMap(); // what `away` gave, as a path on screen: made once
  const ctxOf = (c) => c?.getContext('2d');
  const X = (x) => S.place.x + x * S.place.s; const Y = (y) => S.place.y - y * S.place.s;
  const grow = (box, x, y, pad = 0) => { if (!box) return { x0: x - pad, y0: y - pad, x1: x + pad, y1: y + pad }; box.x0 = Math.min(box.x0, x - pad); box.y0 = Math.min(box.y0, y - pad); box.x1 = Math.max(box.x1, x + pad); box.y1 = Math.max(box.y1, y + pad); return box; };
  const wipe = (g, box) => { if (!g || !box) return; const x = Math.max(0, Math.floor(box.x0) - 2); const y = Math.max(0, Math.floor(box.y0) - 2); g.clearRect(x, y, Math.ceil(box.x1) + 2 - x, Math.ceil(box.y1) + 2 - y); };
  /** Polygons in units into a path on screen; the room they take is added to `box`. */
  const polys = (path, list, box) => { let out = box; list.forEach((c) => { if (!c.length) return; c.forEach((p, i) => { const x = X(p.x); const y = Y(p.y); if (i) path.lineTo(x, y); else path.moveTo(x, y); out = grow(out, x, y); }); path.closePath(); }); return out; };
  /** The places `i0` to `i1` of a line as one run of a path (a single place: a line of no length, which a round end shows as a dot). */
  const trail = (path, pts, i0, i1, box, pad) => { let out = box; const a = Math.max(0, i0); for (let i = a; i <= i1; i++) { const x = X(pts[i].x); const y = Y(pts[i].y); if (i === a) path.moveTo(x, y); else path.lineTo(x, y); out = grow(out, x, y, pad); } if (i1 === a) path.lineTo(X(pts[a].x), Y(pts[a].y)); return out; };
  const colours = () => { const dark = typeof document !== 'undefined' && document.documentElement.classList.contains('dark'); if (!tint || tint.dark !== dark) { tint = { dark }; els?.probes?.forEach((el) => { tint[el.dataset.ink] = getComputedStyle(el).color; }); } return tint; };
  const widthOf = (st) => (st.kind === 'eraser' ? Math.max(4, st.size) * S.place.s : 2);
  const style = (g, kind, width, rub = false) => { const c = colours(); if (kind === 'brush') g.fillStyle = rub ? c.eraser : c.brush; else { g.strokeStyle = kind === 'eraser' ? c.eraser : c.pencil; g.lineWidth = width; g.lineCap = kind === 'eraser' ? 'round' : 'butt'; g.lineJoin = kind === 'eraser' ? 'round' : 'miter'; } };
  const put = (g, kind, path, width, rub = false) => { style(g, kind, width, rub); if (kind === 'brush') g.fill(path, 'nonzero'); else g.stroke(path); };

  /** The kept canvas made again from what is kept: the strokes let go and the settled part of the one under way. */
  const redoKept = () => {
    const g = ctxOf(els?.kept); if (!g) return; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, els.kept.width, els.kept.height); g.setTransform(k, 0, 0, k, 0, 0);
    kept.forEach(it => put(g, it.kind, it.path, it.width, it.rub));
    if (cur?.whole) put(g, cur.kind, cur.whole, cur.width, cur.rub);
  };
  const dropKept = () => { clearTimeout(keepTimer); keepTimer = null; if (!kept.length) return; kept = []; redoKept(); };
  const sameAt = (a, b) => !!a && !!b && a.x === b.x && a.y === b.y && a.s === b.s;

  /** The stroke under way: the settled part once, the tail each time. */
  const paintStroke = () => {
    const g = ctxOf(els.tail); const st = S.stroke; wipe(g, tailBox); tailBox = null;
    if (!st || !S.place) { if (cur) { cur = null; redoKept(); } return; }
    const width = widthOf(st); const opacity = String(INK[st.rub ? 'eraser' : st.kind]);
    if (els.ink.style.opacity !== opacity) { kept = []; els.ink.style.opacity = opacity; stale = true; } // (another kind of line: what was kept of the last goes)
    if (!cur || cur.id !== st.id || cur.kind !== st.kind || !sameAt(cur.at, S.place) || cur.grow !== !!st.grow || stale) {
      if (kept.length && !sameAt(kept[0].at, S.place)) kept = []; // the page has moved under them
      cur = { id: st.id, kind: st.kind, rub: !!st.rub, at: { ...S.place }, grow: !!st.grow, width, motif: st.kind === 'brush' && !!cleanBrush(st.brush).motif, whole: st.grow ? new Path() : null, grower: st.grow && st.kind === 'brush' && growable(st.brush) ? strokeGrower(st.size, st.brush, { steadyBy: st.steadyBy || 0, unit: 1 / S.place.s }) : null, n: 0 };
      stale = false; redoKept();
    }
    const tail = new Path(); const pad = st.kind === 'brush' ? 1 : width / 2 + 1; const gk = ctxOf(els.kept);
    if (st.kind === 'brush') {
      if (cur.grower) {
        const got = cur.grower.step(st.pts, st.ahead || []);
        if (got.settle.length) { const piece = new Path(); polys(piece, got.settle, null); cur.whole.addPath(piece); put(gk, 'brush', piece, 0, cur.rub); }
        tailBox = polys(tail, got.tail, tailBox);
      } else if (cur.motif) {
        (st.lines || [{ pts: [...st.pts, ...(st.ahead || [])], raw: st.pts }]).forEach((l) => { tail.addPath(new Path(brushPreview(modelled(l.pts), st.size, st.brush, { raw: l.raw, steadyBy: st.steadyBy || 0, shapeOf: st.shapeOf, x: S.place.x, y: S.place.y, scale: S.place.s }))); l.pts.forEach((p) => { tailBox = grow(tailBox, X(p.x), Y(p.y), st.size * S.place.s * 2 + 4); }); });
      } else if (away) {
        (st.lines || [{ pts: st.pts, raw: st.pts }]).forEach((l, i) => {
          const got = away.cover(st.id, i, l, st, ask); let made = drawn.get(got.whole);
          if (!made || !sameAt(made.at, S.place)) { made = { path: new Path(), box: null, at: { ...S.place } }; made.box = polys(made.path, got.whole, null); drawn.set(got.whole, made); }
          tail.addPath(made.path); if (made.box) tailBox = grow(grow(tailBox, made.box.x0, made.box.y0), made.box.x1, made.box.y1);
          tailBox = polys(tail, got.tail, tailBox);
        });
      } else (st.lines || [{ pts: st.pts, raw: st.pts }]).forEach((l) => { tailBox = polys(tail, strokeCover(modelled(l.pts), st.size, st.brush, { raw: l.raw, steadyBy: st.steadyBy || 0 }), tailBox); });
    } else if (cur.grow) {
      // a trail: every part but the newest is kept as it was painted, each part once (painted twice, its edge would be heavier)
      const upTo = st.pts.length - 2;
      if (upTo > cur.n) { const piece = new Path(); trail(piece, st.pts, cur.n, upTo, null, 0); cur.whole.addPath(piece); put(gk, st.kind, piece, width); cur.n = upTo; }
      const end = [...st.pts.slice(Math.max(0, cur.n)), ...(st.ahead || [])]; tailBox = trail(tail, end, 0, end.length - 1, tailBox, pad);
    } else (st.lines || [{ pts: st.pts }]).forEach((l) => { if (l.pts.length) tailBox = trail(tail, l.pts, 0, l.pts.length - 1, tailBox, pad); });
    if (tailBox) { tailBox = grow(tailBox, tailBox.x0, tailBox.y0, pad); tailBox = grow(tailBox, tailBox.x1, tailBox.y1, pad); put(g, st.kind, tail, width, cur.rub); cur.tail = tail; } else cur.tail = null;
  };

  /** What lies over the letter and the line: the guide, the marquee, the lasso, the knife's line, the ring. */
  const paintOver = () => {
    const g = ctxOf(els.over); wipe(g, overBox); overBox = null; const c = colours(); g.setLineDash([]);
    if (S.guide && S.place) {
      g.strokeStyle = c.guide; g.lineWidth = 1; g.beginPath();
      if (S.guide.x !== null && S.guide.x !== undefined) { const x = X(S.guide.x); g.moveTo(x, 0); g.lineTo(x, h); overBox = grow(grow(overBox, x, 0, 1), x, h, 1); }
      if (S.guide.y !== null && S.guide.y !== undefined) { const y = Y(S.guide.y); g.moveTo(0, y); g.lineTo(w, y); overBox = grow(grow(overBox, 0, y, 1), w, y, 1); }
      g.stroke();
      if (S.guide.dot) { const x = X(S.guide.dot.x); const y = Y(S.guide.dot.y); g.beginPath(); g.arc(x, y, 4, 0, Math.PI * 2); g.stroke(); overBox = grow(overBox, x, y, 6); } // (the crossing of the grid it goes to)
      if (S.guide.at) { g.font = '600 11px "IBM Plex Sans", sans-serif'; g.fillStyle = c.guide; if (S.turn) {
        // (on a page that is turned both names stand upright beside the pointer: viewTurn.js)
        const px = X(S.guide.at.x); const py = Y(S.guide.at.y); g.save(); g.translate(px, py); g.rotate(-S.turn * Math.PI / 180); [[S.guide.ny, -12], [S.guide.nx, 30]].forEach(([say, y]) => { if (!say) return; g.fillText(say, 16, y); overBox = grow(overBox, px, py, 16 + g.measureText(say).width + 34); }); g.restore();
      } else [[S.guide.ny, S.guide.y != null ? X(S.guide.at.x) + 16 : 0, Y(S.guide.y ?? 0) - 5], [S.guide.nx, X(S.guide.x ?? 0) + 5, Y(S.guide.at.y) + 30]].forEach(([say, x, y]) => { if (!say) return; const wide = g.measureText(say).width; const at = Math.min(x, w - wide - 6); g.fillText(say, at, y); overBox = grow(grow(overBox, at, y - 12, 2), at + wide, y + 4, 2); }); }
    }
    if (S.lasso?.length) {
      g.beginPath(); S.lasso.forEach((q, i) => { if (i) g.lineTo(q.x, q.y); else g.moveTo(q.x, q.y); overBox = grow(overBox, q.x, q.y, 1); }); g.closePath();
      g.fillStyle = c.pick; g.globalAlpha = 0.1; g.fill(); g.globalAlpha = 1; g.strokeStyle = c.pick; g.lineWidth = 1; g.setLineDash([4, 3]); g.stroke(); g.setLineDash([]);
    }
    if (S.line && S.place) {
      g.strokeStyle = S.line.knife ? c.eraser : c.guide; const cuts = (S.line.beside || [S.line]).map(l => [[X(l.a.x), Y(l.a.y)], [X(l.b.x), Y(l.b.y)]]); const wide = S.line.gap ? Math.abs(X(S.line.gap) - X(0)) : 0;
      if (wide) { g.globalAlpha = 0.25; g.lineWidth = wide; g.beginPath(); cuts.forEach(([p, q]) => { g.moveTo(...p); g.lineTo(...q); }); g.stroke(); g.globalAlpha = 1; }
      g.lineWidth = 1.5; g.setLineDash(S.line.knife ? [6, 3] : []); g.beginPath(); cuts.forEach(([p, q]) => { g.moveTo(...p); g.lineTo(...q); }); g.stroke(); g.setLineDash([]);
      cuts.forEach(([p, q]) => { overBox = grow(grow(overBox, ...p, 2 + wide), ...q, 2 + wide); });
      (S.line.hits || []).forEach((q) => { const x = X(q.x); const y = Y(q.y); g.fillStyle = c.guide; g.beginPath(); g.arc(x, y, 3.5, 0, Math.PI * 2); g.fill(); overBox = grow(overBox, x, y, 5); });
    }
    if (S.dots?.length && S.place && S.stroke) S.dots.forEach((q) => { const x = X(q.x); const y = Y(q.y); g.beginPath(); g.arc(x, y, 5, 0, Math.PI * 2); g.fillStyle = CORNER; g.fill(); g.strokeStyle = '#ffffff'; g.lineWidth = 1.5; g.stroke(); overBox = grow(overBox, x, y, 8); });
    if (S.mark && S.place && !S.stroke) {
      const x = X(S.mark.x); const y = Y(S.mark.y); const rad = S.mark.on ? 10 : 6; g.beginPath(); g.arc(x, y, rad, 0, Math.PI * 2); g.fillStyle = HELD; g.globalAlpha = S.mark.on ? 0.35 : 0.12; g.fill(); g.globalAlpha = 1; g.strokeStyle = HELD; g.lineWidth = 2; g.stroke(); overBox = grow(overBox, x, y, rad + 3);
    }
    if (S.place && (S.print || (S.ring && (!S.stroke || S.ring.kind === 'eraser')))) {
      const r = S.print || S.ring; g.lineWidth = 1; g.beginPath();
      if (r.kind === 'brush' || r.brush) {
        // (the tip's shape is the same from one move to the next as long as the brush, its width, the zoom and the pen's turn are)
        if (!ringTip || ringTip.brush !== r.brush || ringTip.size !== r.size || ringTip.turn !== r.turn || ringTip.s !== S.place.s) ringTip = { brush: r.brush, size: r.size, turn: r.turn, s: S.place.s, tips: tipRing(r.brush, Math.max(4 / S.place.s, r.size), r.turn) };
        ringTip.tips.forEach((tip) => { tip.forEach((p, i) => { const x = r.sx + p.x * S.place.s; const y = r.sy - p.y * S.place.s; if (i) g.lineTo(x, y); else g.moveTo(x, y); overBox = grow(overBox, x, y, 1); }); g.closePath(); }); g.strokeStyle = r.kind === 'eraser' ? c.eraser : c.ring;
        if (r.held) { g.strokeStyle = HELD; g.lineWidth = 2; } // (near a ruler that will take the line)
      } else { const rad = Math.max(2, (Math.max(4, r.size) * S.place.s) / 2); g.arc(r.sx, r.sy, rad, 0, Math.PI * 2); g.strokeStyle = c.eraser; if (r.held) { g.strokeStyle = HELD; g.lineWidth = 2; } overBox = grow(grow(overBox, r.sx - rad, r.sy - rad, 1), r.sx + rad, r.sy + rad, 1); }
      g.stroke();
    }
    if (S.box) { // the same box on a page that is turned: it stands upright in the window
      g.beginPath(); S.box.forEach((p, i) => { if (i) g.lineTo(p.x, p.y); else g.moveTo(p.x, p.y); overBox = grow(overBox, p.x, p.y, 1); }); g.closePath(); g.fillStyle = c.pick; g.globalAlpha = 0.1; g.fill(); g.globalAlpha = 1; g.strokeStyle = c.pick; g.lineWidth = 1; g.setLineDash([4, 3]); g.stroke(); g.setLineDash([]);
    }
    if (S.marquee) {
      const m = S.marquee; const x = Math.min(m.x0, m.x1); const y = Math.min(m.y0, m.y1); const mw = Math.abs(m.x1 - m.x0); const mh = Math.abs(m.y1 - m.y0);
      g.fillStyle = c.pick; g.globalAlpha = 0.1; g.fillRect(x, y, mw, mh); g.globalAlpha = 1; g.strokeStyle = c.pick; g.lineWidth = 1; g.setLineDash([4, 3]); g.strokeRect(x, y, mw, mh); g.setLineDash([]);
      overBox = grow(grow(overBox, x, y, 1), x + mw, y + mh, 1);
    }
  };

  const paint = () => {
    if (asked !== null) { unframe(asked); asked = null; }
    if (!els || !w || !h) return;
    paintStroke(); paintOver();
  };
  const ask = () => { if (asked === null) asked = frame(() => { asked = null; paint(); }); };

  return {
    /** The canvases: { ink (the element whose opacity is the line's), kept, tail, over, probes (elements whose colour is a tint: data-ink) }. */
    attach(given) { els = given; tint = null; stale = true; },
    detach() { if (asked !== null) unframe(asked); asked = null; clearTimeout(keepTimer); els = null; cur = null; kept = []; },
    /** The room on screen, in CSS pixels, and how many canvas pixels one of them is. */
    resize(width, height, ratio) {
      if (!els || (width === w && height === h && ratio === k)) return; w = width; h = height; k = ratio;
      [els.kept, els.tail, els.over].forEach((c) => { c.width = Math.round(w * k); c.height = Math.round(h * k); c.style.width = `${w}px`; c.style.height = `${h}px`; ctxOf(c)?.setTransform(k, 0, 0, k, 0, 0); });
      tailBox = null; overBox = null; kept = []; stale = true; ask();
    },
    set(patch) { let changed = false; Object.keys(patch).forEach((key) => { if (S[key] === patch[key] || (key === 'place' && sameAt(S.place, patch.place))) return; S[key] = patch[key]; changed = true; }); if (changed) ask(); },
    get: () => S,
    paint, ask,
    /** The stroke is let go: it stays as it was last painted until `release` (its outline is there) or `most` ms have gone. */
    keep(most = 1500) {
      if (!cur || !S.stroke) { S.stroke = null; ask(); return; }
      const path = new Path(); if (cur.whole) path.addPath(cur.whole); if (cur.tail) path.addPath(cur.tail);
      kept.push({ kind: cur.kind, rub: cur.rub, path, width: cur.width, at: cur.at }); cur = null; S.stroke = null;
      wipe(ctxOf(els?.tail), tailBox); tailBox = null; redoKept(); ask();
      clearTimeout(keepTimer); keepTimer = setTimeout(dropKept, most);
    },
    /** The outline of the oldest stroke kept is on screen now (or will not come): that stroke goes. */
    release() { if (!kept.length) return; kept.shift(); if (!kept.length) { clearTimeout(keepTimer); keepTimer = null; } redoKept(); },
    kept: () => kept.length,
  };
};
