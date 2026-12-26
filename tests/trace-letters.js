// Single letters as a camera sees them, for the skew finder: each a set of shapes in a box of 560 × 600 (y down), painted
// turned by any angle about the middle. Italic ones lean by a shear that keeps every level edge level.
const rect = (x0, y0, x1, y1) => (x, y) => x >= x0 && x <= x1 && y >= y0 && y <= y1;
const ring = (cx, cy, R, t, half = 0) => (x, y) => { const d = Math.hypot(x - cx, y - cy); return d <= R && d >= R - t && (!half || (half > 0 ? x >= cx : x <= cx)); };
const capsule = (x0, y0, x1, y1, t) => (x, y) => { const dx = x1 - x0; const dy = y1 - y0; const k = Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / (dx * dx + dy * dy))); return Math.hypot(x - x0 - k * dx, y - y0 - k * dy) <= t / 2; };
const arch = (x0, x1, y, t) => (x, y1) => { const cx = (x0 + x1) / 2; const R = (x1 - x0) / 2; const d = Math.hypot(x - cx, y1 - y); return y1 <= y && d <= R && d >= R - t; };
const lean = (shape, deg, base) => (x, y) => shape(x - (base - y) * Math.tan((deg * Math.PI) / 180), y);
const any = (...shapes) => (x, y) => shapes.some(s => s(x, y));
// a line drawn along a curve (a canvas stroke): every place nearer than half the width to the curve
const bezier = (p0, p1, p2, p3, t, n = 80) => { const pts = Array.from({ length: n + 1 }, (_, i) => { const u = i / n; const v = 1 - u; return [v * v * v * p0[0] + 3 * v * v * u * p1[0] + 3 * v * u * u * p2[0] + u * u * u * p3[0], v * v * v * p0[1] + 3 * v * v * u * p1[1] + 3 * v * u * u * p2[1] + u * u * u * p3[1]]; }); const segs = pts.slice(1).map((q, i) => capsule(pts[i][0], pts[i][1], q[0], q[1], t)); return (x, y) => segs.some(g => g(x, y)); };
const SERIF = (x, y, w, t) => rect(x - w / 2, y - t / 2, x + w / 2, y + t / 2);

export const LETTERS = {
  P: any(rect(180, 100, 226, 500), ring(226, 200, 100, 46, 1)), // the tester's letter: a bold P, stem and bowl, 46 px stroke
  // the letter of the hands-on test (H2-034): a stem from 150 to 470 with square ends and a bowl drawn as one curve, 46 px wide
  testerP: any(rect(157, 150, 203, 470), bezier([180, 170], [430, 150], [430, 330], [180, 320], 46)),
  n: any(rect(150, 250, 196, 500), rect(364, 320, 410, 500), arch(150, 410, 380, 46)),
  H: any(rect(140, 100, 186, 500), rect(374, 100, 420, 500), rect(186, 280, 374, 320)),
  l: rect(257, 100, 303, 500),
  serifI: any(rect(260, 100, 300, 500), SERIF(280, 110, 140, 20), SERIF(280, 490, 140, 20)),
  b: any(rect(180, 100, 226, 500), ring(280, 400, 100, 46)),
  o: ring(280, 300, 130, 46), // nothing to go by
  brushL: capsule(280, 110, 280, 490, 46), // a stem written with a round pen: no level edge at all
  // upright letters that lean by design, standing on a level line: never to be turned
  italicP: lean(any(rect(180, 100, 226, 500), ring(226, 200, 100, 46, 1)), 11, 500),
  italicH: lean(any(rect(140, 100, 186, 500), rect(374, 100, 420, 500), rect(186, 280, 374, 320)), 12, 500),
  italicn: lean(any(rect(150, 250, 196, 500), rect(364, 320, 410, 500), arch(150, 410, 380, 46)), 9, 500),
  italicl: lean(rect(257, 100, 303, 500), 10, 500),
  backslantH: lean(any(rect(140, 100, 186, 500), rect(374, 100, 420, 500), rect(186, 280, 374, 320)), -8, 500),
};
/** A letter's ink as a mask of 560 × 600, turned `deg` degrees clockwise on screen about the middle. */
export const letterMask = (name, deg = 0, { w = 560, h = 600 } = {}) => {
  const shape = LETTERS[name]; const a = (deg * Math.PI) / 180; const c = Math.cos(a); const s = Math.sin(a); const mask = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const dx = x - w / 2; const dy = y - h / 2; if (shape(w / 2 + dx * c + dy * s, h / 2 - dx * s + dy * c)) mask[y * w + x] = 1; }
  return { mask, w, h };
};
