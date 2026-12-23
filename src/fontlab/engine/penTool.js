// The Pen, step by step, as plain functions on contours. While a shape is being drawn the pen is
//   { ci, handle, handles }
// the contour it adds to, the handle that leaves its last point, and the handle that left the point
// before at every length the contour had, so taking a point back (or undoing) gives the handle back.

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
  const f = pull && c[1] && !c[1].on ? { ...first, smooth: true } : first;
  // a last point set on the first: they become one, and its handle stays
  if (same(first, last) && c.length > 3 && !c[c.length - 2].on) return put(cs, pen.ci, [f, ...c.slice(1, -1)]);
  return put(cs, pen.ci, [f, ...c.slice(1), off(pen.handle || last), off(into || first)]);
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
