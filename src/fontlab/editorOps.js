// Point editing on contours: moving, inserting, deleting, closing pen paths.
// A point key is "contour:index".

import { exactBounds } from './engine/outline';

export const keyOf = (ci, pi) => `${ci}:${pi}`;
export const parseKey = (k) => k.split(':').map(Number);
const lerp = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

/** Points that move along with the selection: off-curve handles of selected on-curve points. */
export const movingSet = (contours, sel) => {
  const out = new Set(sel);
  sel.forEach(k => {
    const [ci, pi] = parseKey(k);
    const c = contours[ci];
    if (!c || !c[pi]?.on) return;
    const n = c.length;
    [-1, 1].forEach(d => { const j = (pi + d + n) % n; if (!c[j].on) out.add(keyOf(ci, j)); });
  });
  return out;
};

const places = new WeakMap(); // (a drag asks for the same keys at every move)
const placesOf = (keys) => { let was = places.get(keys); if (!was || was.length !== keys.size) { was = [...keys].map(parseKey); places.set(keys, was); } return was; };
export const movePoints = (contours, keys, dx, dy) => {
  const moved = contours.slice(); const own = new Set(); // (a contour nothing moves in stays the same one)
  placesOf(keys).forEach(([ci, pi]) => { const p = contours[ci]?.[pi]; if (!p) return; if (!own.has(ci)) { own.add(ci); moved[ci] = contours[ci].slice(); } moved[ci][pi] = { ...p, x: Math.round(p.x + dx), y: Math.round(p.y + dy) }; });
  return moved;
};

/**
 * Keep smooth points smooth while one handle is dragged: the handle on the point's other side stays
 * in line with it; beside a straight line the dragged handle itself keeps to the line's direction.
 */
export const keepSmooth = (contours, keys) => {
  if (keys.size !== 1) return contours;
  const [ci, pi] = parseKey([...keys][0]);
  const c = contours[ci];
  if (!c || !c[pi] || c[pi].on) return contours;
  const n = c.length; const cc = c.slice(); let changed = false;
  const sides = [-1, 1].map(d => ({ node: c[(pi + d + n) % n], i: (pi + 2 * d + 2 * n) % n })).filter(q => q.node.on && q.node.smooth && q.i !== pi);
  const straight = sides.find(q => c[q.i].on);
  if (straight) {
    const { node, i } = straight; const L = Math.hypot(node.x - c[i].x, node.y - c[i].y);
    if (L > 1e-6) {
      const ux = (node.x - c[i].x) / L; const uy = (node.y - c[i].y) / L; const far = Math.max(1, (c[pi].x - node.x) * ux + (c[pi].y - node.y) * uy);
      cc[pi] = { ...c[pi], x: Math.round(node.x + ux * far), y: Math.round(node.y + uy * far) }; changed = true;
    }
  }
  sides.filter(q => !c[q.i].on).forEach(({ node, i }) => {
    const vx = node.x - cc[pi].x; const vy = node.y - cc[pi].y; const len = Math.hypot(vx, vy);
    if (len < 1e-6) return;
    const olen = Math.hypot(c[i].x - node.x, c[i].y - node.y);
    cc[i] = { ...c[i], x: Math.round(node.x + (vx / len) * olen), y: Math.round(node.y + (vy / len) * olen) }; changed = true;
  });
  if (!changed) return contours;
  const next = contours.slice(); next[ci] = cc;
  return next;
};

/** Quadratic runs with implied on-curve points get them as real points (so a split keeps the shape). */
export const explicitImplied = (c) => {
  const out = [];
  const n = c.length;
  c.forEach((p, i) => {
    out.push(p);
    const q = c[(i + 1) % n];
    if (!p.on && !q.on && !p.cubic && !q.cubic) out.push({ x: Math.round((p.x + q.x) / 2), y: Math.round((p.y + q.y) / 2), on: true });
  });
  return out;
};

/** Segments of a contour: { from, to, kind: 'line'|'quad'|'cubic', pts: [indices] } (implied points made explicit first). */
export const segmentsOf = (c) => {
  const segs = [];
  const n = c.length;
  const start = c.findIndex(p => p.on);
  if (start < 0) return segs;
  for (let k = 0; k < n;) {
    const i = (start + k) % n;
    const j1 = (i + 1) % n;
    if (c[j1].on) { segs.push({ kind: 'line', pts: [i, j1] }); k += 1; continue; }
    if (c[j1].cubic) { const j2 = (i + 2) % n; const j3 = (i + 3) % n; segs.push({ kind: 'cubic', pts: [i, j1, j2, j3] }); k += 3; continue; }
    const j2 = (i + 2) % n; segs.push({ kind: 'quad', pts: [i, j1, j2] }); k += 2;
  }
  return segs;
};

export const pointOnSegment = (c, seg, t) => {
  const P = seg.pts.map(i => c[i]);
  if (seg.kind === 'line') return lerp(P[0], P[1], t);
  if (seg.kind === 'quad') return lerp(lerp(P[0], P[1], t), lerp(P[1], P[2], t), t);
  const a = lerp(P[0], P[1], t); const b = lerp(P[1], P[2], t); const d = lerp(P[2], P[3], t);
  return lerp(lerp(a, b, t), lerp(b, d, t), t);
};

/** The segment nearest a point, as { ci, seg, t, dist } (contours with implied points made explicit). */
export const nearestSegment = (contours, x, y) => {
  let best = null;
  contours.forEach((raw, ci) => {
    const c = explicitImplied(raw);
    segmentsOf(c).forEach(seg => {
      const far = (t) => { const q = pointOnSegment(c, seg, t); return Math.hypot(q.x - x, q.y - y); };
      let t;
      if (seg.kind === 'line') {
        const [a, b] = seg.pts.map(i => c[i]); const dx = b.x - a.x; const dy = b.y - a.y;
        t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1)));
      } else {
        // the best of 41 places, then closer and closer round it
        let s = 0; let least = Infinity;
        for (let k = 0; k <= 40; k++) { const d = far(k / 40); if (d < least) { least = d; s = k; } }
        let lo = Math.max(0, s - 1) / 40; let hi = Math.min(40, s + 1) / 40;
        for (let k = 0; k < 14; k++) { const a = lo + (hi - lo) / 3; const b = hi - (hi - lo) / 3; if (far(a) < far(b)) hi = b; else lo = a; }
        t = (lo + hi) / 2;
        if (far(t) > least) t = s / 40;
      }
      const d = far(t);
      if (!best || d < best.dist) best = { ci, seg, t, dist: d };
    });
  });
  return best;
};

/** Split the segment at t, adding an on-curve point; the shape stays the same. */
export const insertPoint = (contours, ci, seg, t) => {
  const c = explicitImplied(contours[ci]);
  const P = seg.pts.map(i => c[i]);
  let insert; let replace;
  if (seg.kind === 'line') { insert = [{ ...lerp(P[0], P[1], t), on: true }]; replace = []; }
  else if (seg.kind === 'quad') {
    const c0 = lerp(P[0], P[1], t); const c1 = lerp(P[1], P[2], t); const m = lerp(c0, c1, t);
    insert = [{ ...c0, on: false }, { ...m, on: true, smooth: true }, { ...c1, on: false }]; replace = [seg.pts[1]];
  } else {
    const a = lerp(P[0], P[1], t); const b = lerp(P[1], P[2], t); const d = lerp(P[2], P[3], t);
    const ab = lerp(a, b, t); const bd = lerp(b, d, t); const m = lerp(ab, bd, t);
    insert = [{ ...a, on: false, cubic: true }, { ...ab, on: false, cubic: true }, { ...m, on: true, smooth: true }, { ...bd, on: false, cubic: true }, { ...d, on: false, cubic: true }];
    replace = [seg.pts[1], seg.pts[2]];
  }
  const round = (p) => ({ ...p, x: Math.round(p.x), y: Math.round(p.y) });
  const out = [];
  let onAt = -1;
  const after = seg.pts[0];
  c.forEach((p, i) => {
    if (replace.includes(i)) return;
    out.push(p);
    if (i === after) insert.forEach(q => { if (q.on) onAt = out.length; out.push(round(q)); });
  });
  const next = contours.slice(); next[ci] = out;
  return { contours: next, key: keyOf(ci, onAt) };
};

/**
 * A contour, as [{ p, at (its place), picked }], without one of its on-curve points. The curves on
 * both sides become one: of two cubics the handles next to the point go; of a cubic and a
 * quadratic, the quadratic is made a cubic first.
 */
const withoutOn = (list, item) => {
  const k = list.indexOf(item); const rest = [...list.slice(k + 1), ...list.slice(0, k)];
  const quad = (x) => !!x && !x.p.on && !x.p.cubic; const cubic = (x) => !!x?.p.cubic;
  // quadratic handles that are to be deleted too don't count
  while (quad(rest[0]) && rest[0].picked) rest.shift();
  while (quad(rest[rest.length - 1]) && rest[rest.length - 1].picked) rest.pop();
  const last = rest.length - 1; const before = rest[last]; const after = rest[0];
  if (last < 1) return rest;
  if (cubic(before) && cubic(after)) return rest.slice(1, -1);
  if (!(cubic(before) && quad(after)) && !(quad(before) && cubic(after))) return rest;
  const d = quad(after) ? 1 : -1; const q = d > 0 ? after : before; const far = rest[d > 0 ? 1 : last - 1].p;
  const end = far.on ? far : { x: Math.round((q.p.x + far.x) / 2), y: Math.round((q.p.y + far.y) / 2), on: true, smooth: true };
  const handle = { x: Math.round(end.x + ((q.p.x - end.x) * 2) / 3), y: Math.round(end.y + ((q.p.y - end.y) * 2) / 3), on: false, cubic: true };
  const made = [{ p: handle, at: q.at }, ...(far.on ? [] : [{ p: end, at: q.at + d / 2 }])];
  return d > 0 ? [...made, ...rest.slice(1, -1)] : [...rest.slice(1, -1), ...made.reverse()];
};

/** Delete points. On-curve points take their cubic handles along; contours left with fewer than 2 points go. */
export const deletePoints = (contours, sel) => {
  const out = [];
  contours.forEach((c, ci) => {
    const items = c.map((p, at) => ({ p, at, picked: sel.has(keyOf(ci, at)) }));
    if (!items.some(x => x.picked)) { if (c.length) out.push(c); return; }
    let kept = items.filter(x => x.picked && x.p.on).reduce(withoutOn, items).filter(x => !x.picked).sort((a, b) => a.at - b.at).map(x => x.p);
    // a lone cubic handle becomes a quadratic control point
    kept = kept.map((p, i) => {
      if (!p.cubic) return p;
      const prev = kept[(i - 1 + kept.length) % kept.length]; const next = kept[(i + 1) % kept.length];
      return prev.cubic || next.cubic ? p : { ...p, cubic: undefined };
    });
    if (kept.filter(p => p.on).length >= 2 || (kept.length >= 3)) out.push(kept);
  });
  return out;
};

export const allKeys = (contours) => new Set(contours.flatMap((c, ci) => c.map((_, pi) => keyOf(ci, pi))));

/** Indices of contours that hold a selected point (every contour when nothing is selected). */
export const contoursOfSelection = (contours, sel) => {
  if (!sel.size) return contours.map((_, i) => i);
  return [...new Set([...sel].map(k => parseKey(k)[0]))].filter(i => contours[i]).sort((a, b) => a - b);
};

/** Bounds of the given points, as { xMin, yMin, xMax, yMax }. */
export const boundsOfKeys = (contours, keys) => {
  // what is measured is the ink: of points on the curve, their place; of a stretch whose handles are chosen with it (a whole
  // shape, say), the curve itself. The handles stand out over the ink and count only when nothing else is chosen
  let b = null; const by = new Map(); keys.forEach((k) => { const [ci, pi] = parseKey(k); if (contours[ci]?.[pi]) { if (!by.has(ci)) by.set(ci, new Set()); by.get(ci).add(pi); } });
  const more = (q) => { if (!q) return; if (!b) b = { xMin: q.xMin, xMax: q.xMax, yMin: q.yMin, yMax: q.yMax }; else { b.xMin = Math.min(b.xMin, q.xMin); b.xMax = Math.max(b.xMax, q.xMax); b.yMin = Math.min(b.yMin, q.yMin); b.yMax = Math.max(b.yMax, q.yMax); } };
  by.forEach((set, ci) => {
    const c = contours[ci]; if (set.size === c.length) { more(exactBounds([c])); return; }
    set.forEach((pi) => { const p = c[pi]; if (p.on) more({ xMin: p.x, xMax: p.x, yMin: p.y, yMax: p.y }); });
    // a curve of the choice with both its ends and its handles in it: as far as it bulges
    set.forEach((pi) => { const n = c.length; const run = [c[pi], c[(pi + 1) % n], c[(pi + 2) % n], c[(pi + 3) % n]]; if (n > 3 && run[0].on && !run[1].on && run[1].cubic && !run[2].on && run[3].on && [1, 2, 3].every(d => set.has((pi + d) % n))) more(exactBounds([run])); });
  });
  if (b) return b;
  keys.forEach(k => {
    const [ci, pi] = parseKey(k); const p = contours[ci]?.[pi];
    if (!p) return;
    if (!b) b = { xMin: p.x, xMax: p.x, yMin: p.y, yMax: p.y };
    else { b.xMin = Math.min(b.xMin, p.x); b.xMax = Math.max(b.xMax, p.x); b.yMin = Math.min(b.yMin, p.y); b.yMax = Math.max(b.yMax, p.y); }
  });
  return b;
};

/** Apply a matrix [a, b, c, d, e, f] to some points (rounded to whole units). */
export const transformPoints = (contours, keys, m) => contours.map((c, ci) => c.map((p, pi) => {
  if (!keys.has(keyOf(ci, pi))) return p;
  return { ...p, x: Math.round(m[0] * p.x + m[2] * p.y + m[4]), y: Math.round(m[1] * p.x + m[3] * p.y + m[5]) };
}));

/** The same, and a contour of which every point is mirrored runs its old way again: a hole stays a hole. */
export const transformShapes = (contours, keys, m) => mirrorFix(transformPoints(contours, keys, m), contours.flatMap((c, ci) => (c.length && c.every((_, pi) => keys.has(keyOf(ci, pi))) ? [ci] : [])), m);
/** The selection after `transformShapes` moved it (with its handles): a contour that was turned round has its points under other numbers. */
export const mirroredKeys = (contours, sel, m) => {
  if (m[0] * m[3] - m[1] * m[2] >= 0) return sel;
  const moving = movingSet(contours, sel); const whole = new Set(contours.flatMap((c, ci) => (c.length && c.every((_, pi) => moving.has(keyOf(ci, pi))) ? [ci] : [])));
  return whole.size ? new Set([...sel].map((k) => { const [ci, pi] = parseKey(k); return whole.has(ci) && pi ? keyOf(ci, contours[ci].length - pi) : k; })) : sel;
};

/** Whole contours flipped by a matrix that mirrors them keep the right direction: reverse them. */
export const mirrorFix = (contours, indices, m) => {
  if (m[0] * m[3] - m[1] * m[2] >= 0) return contours;
  const set = new Set(indices);
  return contours.map((c, i) => (set.has(i) ? [c[0], ...c.slice(1).reverse()] : c));
};

/**
 * Make selected on-curve points smooth: the handles on both sides line up through the point
 * (each keeps its length). Next to a straight line, the handle follows the line.
 */
export const smoothPoints = (contours, sel) => contours.map((c, ci) => {
  const n = c.length;
  if (n < 3) return c;
  const out = c.slice();
  c.forEach((p, pi) => {
    if (!p.on || !sel.has(keyOf(ci, pi))) return;
    const a = c[(pi - 1 + n) % n]; const b = c[(pi + 1) % n];
    const ia = (pi - 1 + n) % n; const ib = (pi + 1) % n;
    const la = Math.hypot(a.x - p.x, a.y - p.y); const lb = Math.hypot(b.x - p.x, b.y - p.y);
    if (!la || !lb) return;
    let dx; let dy;
    if (!a.on && !b.on) { dx = (b.x - p.x) / lb - (a.x - p.x) / la; dy = (b.y - p.y) / lb - (a.y - p.y) / la; }
    else if (a.on && !b.on) { dx = (p.x - a.x) / la; dy = (p.y - a.y) / la; }
    else if (!a.on && b.on) { dx = (b.x - p.x) / lb; dy = (b.y - p.y) / lb; }
    else return;
    const len = Math.hypot(dx, dy);
    if (!len) return;
    dx /= len; dy /= len;
    if (!a.on) out[ia] = { ...a, x: Math.round(p.x - dx * la), y: Math.round(p.y - dy * la) };
    if (!b.on) out[ib] = { ...b, x: Math.round(p.x + dx * lb), y: Math.round(p.y + dy * lb) };
  });
  return out;
});

/**
 * Between two selected on-curve points that follow each other: a straight line becomes a curve
 * (handles a third of the way along), and a curve becomes a straight line.
 * @returns {{ contours, changed: number }}
 */
export const toggleCurves = (contours, sel, want = 'auto') => {
  let changed = 0;
  const next = contours.map((raw, ci) => {
    const c = explicitImplied(raw);
    const n = c.length;
    const ons = c.map((p, i) => (p.on && sel.has(keyOf(ci, raw.indexOf(p))) ? i : -1)).filter(i => i >= 0);
    if (ons.length < 2) return raw;
    const picked = new Set(ons);
    const segs = segmentsOf(c).filter(s => picked.has(s.pts[0]) && picked.has(s.pts[s.pts.length - 1]));
    if (!segs.length) return raw;
    const drop = new Set(); const add = new Map();
    segs.forEach(s => {
      const [i, j] = [s.pts[0], s.pts[s.pts.length - 1]];
      if (s.kind === 'line' && want !== 'line') {
        const a = c[i]; const b = c[j];
        add.set(i, [{ x: Math.round(a.x + (b.x - a.x) / 3), y: Math.round(a.y + (b.y - a.y) / 3), on: false, cubic: true }, { x: Math.round(a.x + (2 * (b.x - a.x)) / 3), y: Math.round(a.y + (2 * (b.y - a.y)) / 3), on: false, cubic: true }]);
        changed += 1;
      } else if (s.kind !== 'line' && want !== 'curve') {
        s.pts.slice(1, -1).forEach(k => drop.add(k));
        changed += 1;
      }
    });
    const out = [];
    for (let i = 0; i < n; i++) {
      if (!drop.has(i)) out.push(c[i]);
      if (add.has(i)) out.push(...add.get(i));
    }
    return out;
  });
  return { contours: next, changed };
};

/** Find glyphs from typed text: glyph names separated by spaces, or characters. */
export const findParts = (src, text) => {
  const t = text.trim();
  if (!t) return [];
  const byName = new Map(src.glyphs.map((g, i) => [g.name, i]));
  const byCp = new Map(); src.glyphs.forEach((g, i) => g.unicodes.forEach(c => { if (!byCp.has(c)) byCp.set(c, i); }));
  const out = [];
  t.split(/\s+/).forEach(tok => {
    if (byName.has(tok) && !(tok.length === 1 && byCp.has(tok.codePointAt(0)))) { out.push({ gid: byName.get(tok), label: tok }); return; }
    [...tok].forEach(ch => { const gid = byCp.get(ch.codePointAt(0)); out.push(gid === undefined ? { gid: -1, label: ch } : { gid, label: ch }); });
  });
  return out;
};

// Copied contours, kept while the page is open so they can be pasted into any glyph of any font.
let copied = null; // { contours, upm }
export const setCopied = (value) => { copied = value; };
export const getCopied = () => copied;
