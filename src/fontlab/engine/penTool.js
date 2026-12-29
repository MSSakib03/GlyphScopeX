// The Pen, step by step, as plain functions on contours. While a shape is being drawn the pen is
//   { ci, handle, handles }
// the contour it adds to, the handle that leaves its last point, and the handle that left the point
// before at every length the contour had, so taking a point back (or undoing) gives the handle back.

import { throughPoints } from './rulers';

const r = Math.round;
const off = (p) => ({ x: r(p.x), y: r(p.y), on: false, cubic: true });
const same = (a, b) => Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5;
const put = (cs, ci, c) => { const out = cs.slice(); out[ci] = c; return out; };
const mirror = (node, h) => ({ x: 2 * node.x - h.x, y: 2 * node.y - h.y });

/** The pen as it stands on a contour, whatever happened to it (undo, a deleted point); null when it is gone. */
export const penOn = (cs, pen) => {
  const c = pen && cs[pen.ci];
  if (!c || !c.length || !c[c.length - 1].on) return null;
  return { ...pen, handle: pen.handles?.[c.length] || null, n: c.length };
};
/** Begin a contour at a point. */
export const penStart = (cs, at) => ({ contours: [...cs, [{ x: r(at.x), y: r(at.y), on: true }]], pen: { ci: cs.length, handle: null, handles: {}, n: 1 }, at: 0, inIndex: null });
/** Add a point: straight from a corner, a curve when a handle leaves the last point. */
export const penAdd = (cs, pen, at) => {
  const c = cs[pen.ci]; const P = { x: r(at.x), y: r(at.y), on: true };
  const nc = [...c, ...(pen.handle ? [off(pen.handle), off(P)] : []), P];
  return { contours: put(cs, pen.ci, nc), pen: { ...pen, handle: null, n: nc.length }, at: nc.length - 1, inIndex: pen.handle ? nc.length - 2 : null };
};
/**
 * Pull the handle out of the point at `at`: the one before it mirrors it (a smooth point), unless
 * `broken`, which leaves it and makes a corner.
 */
export const penPull = (cs, pen, { at, inIndex }, to, { broken = false, last = null } = {}) => {
  const c = cs[pen.ci].slice(); const node = c[at]; const h = { x: r(to.x), y: r(to.y) };
  if (broken) {
    c[at] = { x: node.x, y: node.y, on: true };
    if (inIndex !== null && last) c[inIndex] = { ...c[inIndex], ...off(mirror(node, last)) };
  } else {
    if (inIndex !== null) c[inIndex] = { ...c[inIndex], ...off(mirror(node, h)) };
    c[at] = { ...node, smooth: true };
  }
  return { contours: put(cs, pen.ci, c), pen: { ...pen, handle: h, handles: { ...pen.handles, [c.length]: h } } };
};
/** Move the point being placed, its handles with it. */
export const penShift = (cs, pen, { at, inIndex }, dx, dy) => {
  const c = cs[pen.ci].map((p, i) => (i === at || i === inIndex ? { ...p, x: r(p.x + dx), y: r(p.y + dy) } : p));
  const handle = pen.handle ? { x: r(pen.handle.x + dx), y: r(pen.handle.y + dy) } : null;
  return { contours: put(cs, pen.ci, c), pen: { ...pen, handle, handles: { ...pen.handles, [c.length]: handle } } };
};
/** The next stretch starts straight: the handle leaving the last point goes. */
export const penSharp = (cs, pen) => {
  const c = cs[pen.ci].slice(); const l = c.length - 1;
  c[l] = { x: c[l].x, y: c[l].y, on: true };
  return { contours: put(cs, pen.ci, c), pen: { ...pen, handle: null, handles: { ...pen.handles, [c.length]: null } } };
};
/** Take the last point back. With no point left the contour goes, and the pen with it. */
export const penBack = (cs, pen) => {
  const c = cs[pen.ci]; let n = c.length - 1;
  while (n > 0 && !c[n - 1].on) n--;
  if (n <= 0) return { contours: cs.filter((_, i) => i !== pen.ci), pen: null };
  const out = put(cs, pen.ci, c.slice(0, n));
  return { contours: out, pen: penOn(out, pen) };
};
/**
 * Close the shape. A handle at either end makes the last stretch a curve; a first point that was
 * dragged stays smooth. `pull`: where the pointer was dragged to while closing.
 */
export const penClose = (cs, pen, pull = null) => {
  const c = cs[pen.ci]; const first = c[0]; const last = c[c.length - 1];
  if (c.length < 2) return cs;
  const into = pull ? mirror(first, pull) : first.smooth && c[1] && !c[1].on ? mirror(first, c[1]) : null;
  if (!pen.handle && !into) return same(first, last) && c.length > 2 ? put(cs, pen.ci, c.slice(0, -1)) : cs;
  // (a smooth first point stays one: the handle on its other side turns with the one that is pulled, as long as it was)
  const l = pull && first.smooth && c[1] && !c[1].on ? Math.hypot(pull.x - first.x, pull.y - first.y) : 0; const long = l && Math.hypot(c[1].x - first.x, c[1].y - first.y);
  const rest = l ? [{ ...c[1], ...off({ x: first.x + ((pull.x - first.x) / l) * long, y: first.y + ((pull.y - first.y) / l) * long }) }, ...c.slice(2)] : c.slice(1);
  // a last point set on the first: they become one, and its handle stays
  if (same(first, last) && c.length > 3 && !c[c.length - 2].on) return put(cs, pen.ci, [first, ...rest.slice(0, -2), pull ? off(into) : c[c.length - 2]]);
  return put(cs, pen.ci, [first, ...rest, off(pen.handle || last), off(into || first)]);
};
/** A handle that is nearly level or upright is made so. */
export const levelHandle = (node, to, degrees = 4) => {
  const dx = to.x - node.x; const dy = to.y - node.y; const t = Math.tan((degrees * Math.PI) / 180);
  if (Math.abs(dy) <= Math.abs(dx) * t) return { x: to.x, y: node.y };
  if (Math.abs(dx) <= Math.abs(dy) * t) return { x: node.x, y: to.y };
  return to;
};
/** The stretch the next click would draw, as an SVG path in font units. */
export const penNext = (cs, pen, to) => {
  const c = cs[pen.ci]; const a = c?.[c.length - 1];
  if (!a) return '';
  return pen.handle ? `M${a.x} ${a.y}C${pen.handle.x} ${pen.handle.y} ${to.x} ${to.y} ${to.x} ${to.y}` : `M${a.x} ${a.y}L${to.x} ${to.y}`;
};

// --- the pen for a finger ----------------------------------------------------------------------------
// A finger sets points only: { finger: true, pulled: { place of the point: [dx, dy] }, pick }. The curve goes
// through them by itself; a point may be a corner, and one that was dragged keeps the handle it was given.

/** The points of a shape the finger is drawing: [{ x, y, corner }]. */
export const fingerKnots = (c) => (c || []).filter(p => p.on).map(p => ({ x: p.x, y: p.y, ...(p.smooth ? {} : { corner: true }) }));
/** The contour through the points. */
export const fingerCurve = (knots, { closed = false, pulled = {} } = {}) => {
  const n = knots.length; const node = (k) => ({ x: r(k.x), y: r(k.y), on: true, ...(k.corner ? {} : { smooth: true }) }); if (n < 2) return knots.map(node);
  const out = [node(knots[0])];
  throughPoints(knots, closed && n > 2).forEach((q, i) => {
    const a = knots[i]; const j = (i + 1) % n; const b = knots[j]; const pa = pulled[i]; const pb = pulled[j];
    if (q.kind === 'cubic' || pa || pb) { const [h, e] = q.kind === 'cubic' ? [q.P[1], q.P[2]] : [a, b]; out.push(off(pa ? { x: a.x + pa[0], y: a.y + pa[1] } : h), off(pb ? { x: b.x - pb[0], y: b.y - pb[1] } : e)); }
    if (j) out.push(node(b));
  });
  return out;
};
/** The given handles that are still in the contour: an Undo may have taken one back. */
const stillPulled = (c, pulled) => {
  const at = c.flatMap((p, i) => (p.on ? [i] : [])); const is = (q, k, d, way) => !!q && !q.on && Math.abs(q.x - k.x - d[0] * way) <= 1 && Math.abs(q.y - k.y - d[1] * way) <= 1;
  return Object.fromEntries(Object.entries(pulled || {}).filter(([i, d]) => { const k = c[at[i]]; return k && (c.length === 1 || is(c[at[i] + 1], k, d, 1) || is(c[at[i] - 1], k, d, -1)); }));
};
const redrawn = (cs, pen, knots, pulled, pick) => { const c = fingerCurve(knots, { pulled }); return { contours: put(cs, pen.ci, c), pen: { ...pen, handle: null, handles: {}, pulled, pick, n: c.length } }; };
const without = (pulled, i) => Object.fromEntries(Object.entries(pulled || {}).filter(([k]) => Number(k) < i)); // (a point taken back by Undo leaves its handle behind)
export const fingerStart = (cs, at, corner = false) => { const c = fingerCurve([{ ...at, corner }]); return { contours: [...cs, c], pen: { ci: cs.length, handle: null, handles: {}, n: 1, finger: true, pulled: {}, pick: 0 } }; };
export const fingerAdd = (cs, pen, at, corner = false) => { const knots = fingerKnots(cs[pen.ci]); return redrawn(cs, pen, [...knots, { x: at.x, y: at.y, corner }], without(stillPulled(cs[pen.ci], pen.pulled), knots.length), knots.length); };
export const fingerMove = (cs, pen, i, at) => redrawn(cs, pen, fingerKnots(cs[pen.ci]).map((k, j) => (j === i ? { ...k, x: at.x, y: at.y } : k)), stillPulled(cs[pen.ci], pen.pulled), i);
/** Give a point the handle the finger drags out of it. */
export const fingerPull = (cs, pen, i, to) => { const knots = fingerKnots(cs[pen.ci]).map((k, j) => (j === i ? { x: k.x, y: k.y } : k)); return redrawn(cs, pen, knots, { ...stillPulled(cs[pen.ci], pen.pulled), [i]: [r(to.x - knots[i].x), r(to.y - knots[i].y)] }, i); };
/** Make a point a corner or smooth; either way the handle it was given goes. */
export const fingerTurn = (cs, pen, i, corner) => { const { [i]: _gone, ...pulled } = stillPulled(cs[pen.ci], pen.pulled); return redrawn(cs, pen, fingerKnots(cs[pen.ci]).map((k, j) => (j === i ? { x: k.x, y: k.y, corner } : k)), pulled, i); };
export const fingerBack = (cs, pen) => {
  const knots = fingerKnots(cs[pen.ci]).slice(0, -1); if (!knots.length) return { contours: cs.filter((_, i) => i !== pen.ci), pen: null };
  return redrawn(cs, pen, knots, without(stillPulled(cs[pen.ci], pen.pulled), knots.length), knots.length - 1);
};
/** The shape closed with a curve; one of fewer than three points holds no ink and goes. */
export const fingerClose = (cs, pen) => { const knots = fingerKnots(cs[pen.ci]); return knots.length < 3 ? cs.filter((_, i) => i !== pen.ci) : put(cs, pen.ci, fingerCurve(knots, { closed: true, pulled: stillPulled(cs[pen.ci], pen.pulled) })); };

/** What is marked of an open line: { last, first, handle, before }, or null where nothing stands yet. */
export const penMarksOf = (contours, pen) => {
  const c = pen && contours[pen.ci]; if (!c?.length) return null;
  const last = c[c.length - 1]; const first = c.length > 1 ? c[0] : null; const in1 = c.length > 2 && !c[c.length - 2].on && last.on ? c[c.length - 2] : null;
  return { last, first, handle: pen.handle, before: pen.handle && last.smooth ? in1 : null };
};
