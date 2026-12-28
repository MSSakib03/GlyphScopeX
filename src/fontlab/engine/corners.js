// Corner pieces (C14): one shape set at a corner of an outline, and at every such corner of a font. A corner is where two edges
// meet; what is put there is a list of points in two measures, along the edge that comes in and along the one that goes out.
// They are kept with the live ends (live.js 'ends', entries with `corner`), so they can be changed or taken off later, and one
// made from a glyph of one's own follows that glyph.

const r = Math.round;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const on = (i, o) => ({ i, o, on: true }); const off = (i, o) => ({ i, o, on: false });
export const CORNERS = [
  { id: 'cut', name: 'Cut off', path: [on(1, 0), on(0, 1)] },
  { id: 'round', name: 'Rounded', path: [on(1, 0), off(0.45, 0), off(0, 0.45), on(0, 1)] },
  { id: 'hollow', name: 'Scooped', path: [on(1, 0), off(1, 0.55), off(0.55, 1), on(0, 1)] },
  { id: 'step', name: 'Step', path: [on(1, 0), on(1, 1), on(0, 1)] },
  { id: 'spur', name: 'Spur', path: [on(1.2, 0), off(0.5, 0), on(-0.7, -0.35), off(0, 0.4), on(0, 1.1)] },
  { id: 'trap', name: 'Ink trap', path: [on(0.5, 0), on(-0.55, -0.55), on(0, 0.5)] }, // (for corners where strokes meet: cut into the ink, so that they stay open when they are printed small)
];
const TURN = 0.55; // the least turn of a corner, as the sine of its angle (about 33°)
/** The corners of an outline: [[contour, point], …]. `inner`: also those that turn inwards. */
export const findCorners = (contours, { inner = false, least = 12 } = {}) => contours.flatMap((c, ci) => {
  if (c.length < 3) return []; const area = c.reduce((s, q, i) => { const n = c[(i + 1) % c.length]; return s + q.x * n.y - n.x * q.y; }, 0);
  return c.flatMap((q, i) => {
    if (!q.on) return []; const a = c[(i - 1 + c.length) % c.length]; const b = c[(i + 1) % c.length]; const A = dist(a, q); const B = dist(q, b); if (A < least || B < least) return [];
    const sin = ((q.x - a.x) * (b.y - q.y) - (q.y - a.y) * (b.x - q.x)) / (A * B); return Math.abs(sin) < TURN || (!inner && Math.sign(sin) !== Math.sign(area)) ? [] : [[ci, i]];
  });
});
/**
 * The corners where the white runs into the ink: the crotches of a shape and the corners of its holes, sharp ones too.
 * They are filled with ink in print, and an ink trap keeps them open. [[contour, point], …]
 */
export const findCrotches = (contours, { least = 12 } = {}) => {
  const area = (c) => c.reduce((s, q, i) => { const n = c[(i + 1) % c.length]; return s + q.x * n.y - n.x * q.y; }, 0); const areas = contours.map(area); const big = areas.reduce((m, a) => (Math.abs(a) > Math.abs(m) ? a : m), 0); // (the largest contour is ink: the others run its way, holes against it)
  return contours.flatMap((c, ci) => (c.length < 3 ? [] : c.flatMap((q, i) => {
    if (!q.on) return []; const a = c[(i - 1 + c.length) % c.length]; const b = c[(i + 1) % c.length]; const A = dist(a, q); const B = dist(q, b); if (A < least || B < least) return [];
    const cross = (q.x - a.x) * (b.y - q.y) - (q.y - a.y) * (b.x - q.x); const dot = (q.x - a.x) * (b.x - q.x) + (q.y - a.y) * (b.y - q.y); const turn = (Math.atan2(cross, dot) * 180) / Math.PI;
    return Math.abs(turn) < 40 || Math.abs(turn) > 177 || Math.sign(turn) === Math.sign(big) ? [] : [[ci, i]];
  })));
};
/**
 * A glyph drawn as a corner: the corner of the letter is at 0,0, one edge along the base line to the right and the other
 * straight up. The outline from the one edge to the other is what is put there (not the way past the corner itself, if it was drawn).
 */
const cornerFrom = (contours, unit) => {
  const c = (contours || []).reduce((best, q) => (q.length > (best?.length || 0) ? q : best), null); if (!c) return null; const n = c.length; let X = -1; let Y = -1;
  c.forEach((q, i) => { if (!q.on) return; if (Math.abs(q.y) <= 3 && q.x > 3 && (X < 0 || q.x > c[X].x)) X = i; if (Math.abs(q.x) <= 3 && q.y > 3 && (Y < 0 || q.y > c[Y].y)) Y = i; }); if (X < 0 || Y < 0) return null;
  const way = (d) => { const out = []; for (let i = X; ; i = (i + d + n) % n) { out.push(c[i]); if (i === Y) return out; } }; const deep = (l) => l.slice(1, -1).reduce((s, q) => s + q.x + q.y, 0) / Math.max(1, l.length - 2);
  const past = (l) => l.some(q => Math.abs(q.x) <= 3 && Math.abs(q.y) <= 3); const [a, b] = [way(1), way(-1)]; const l = past(a) ? b : past(b) ? a : deep(a) <= deep(b) ? a : b; return l.map(q => ({ i: q.x / unit, o: q.y / unit, on: q.on !== false, cubic: q.cubic }));
};
/** The points that take the place of corner `i` of a contour, or null. `unit`: how long 1 is, in font units. */
export const cornerPoints = (contour, { i, end, size = 100, flip, unit = 40 }, shapeOf = () => []) => {
  const n = contour.length; const q = contour[i]; if (!q?.on) return null; const a = contour[(i - 1 + n) % n]; const b = contour[(i + 1) % n]; const A = dist(a, q); const B = dist(q, b); if (!A || !B) return null;
  let path = String(end).startsWith('glyph:') ? cornerFrom(shapeOf(end.slice(6)), unit) : CORNERS.find(c => c.id === end)?.path; if (!path) return null; if (flip) path = path.slice().reverse().map(p => ({ ...p, i: p.o, o: p.i }));
  // (on a short edge the piece is made smaller; two corners share an edge between them)
  const reachI = Math.max(0.01, ...path.map(p => p.i)); const reachO = Math.max(0.01, ...path.map(p => p.o)); const k = Math.min((unit * size) / 100, (A * 0.48) / reachI, (B * 0.48) / reachO);
  const ai = { x: (a.x - q.x) / A, y: (a.y - q.y) / A }; const bo = { x: (b.x - q.x) / B, y: (b.y - q.y) / B };
  return path.map(p => ({ x: r(q.x + (ai.x * p.i + bo.x * p.o) * k), y: r(q.y + (ai.y * p.i + bo.y * p.o) * k), on: p.on, ...(!p.on && (p.cubic ?? true) ? { cubic: true } : {}) }));
};
