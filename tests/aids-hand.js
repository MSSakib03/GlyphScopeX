// A hand that draws: lines with shake, drift, a changing pace, hooks and overshoot, the same every run.

/** Random numbers from 0 to 1, the same for the same seed. */
export const dice = (seed) => { let a = seed * 2654435761 >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

/**
 * Points of a hand going along `path` (t 0…1 → { x, y }).
 * tremor: units of quick shake; drift: units it slowly strays; pace: how uneven the speed is (0…1)
 */
export const hand = (path, { seed = 1, n = 70, tremor = 0, drift = 0, pace = 0.6, hook = 0 } = {}) => {
  const d = dice(seed); const f = [0, 1, 2, 3].map(() => [0.6 + d() * 1.6, d() * 7, d() - 0.5]); const g = d() * 6; const out = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n; const t = u + pace * Math.sin(u * Math.PI * 2 + g) / (Math.PI * 2) * 0.9 - pace * Math.sin(g) / (Math.PI * 2) * 0.9;
    const p = path(Math.max(0, Math.min(1, t))); const s = (k) => f.slice(k, k + 2).reduce((a, [w, o, m]) => a + Math.sin(u * w * 6.28 + o) * m, 0) * 2;
    out.push({ x: p.x + drift * s(0) + tremor * (d() - 0.5) * 2, y: p.y + drift * s(2) + tremor * (d() - 0.5) * 2, t: Math.round(u * 700) });
  }
  if (hook) { const a = d() * 6.28; out.push({ x: out[n].x + Math.cos(a) * hook, y: out[n].y + Math.sin(a) * hook, t: 710 }); }
  return out;
};

/** A path through points: straight from one to the next, evenly in length. */
export const along = (...pts) => {
  const s = [0]; pts.forEach((p, i) => { if (i) s.push(s[i - 1] + Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1])); }); const L = s[s.length - 1];
  return (t) => { let i = 1; while (i < pts.length - 1 && s[i] < t * L) i++; const u = (t * L - s[i - 1]) / (s[i] - s[i - 1]); return { x: pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * u, y: pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * u }; };
};
/** Part of an ellipse; degrees. */
export const round = (cx, cy, rx, ry, from, sweep, rot = 0) => (t) => { const a = (from + sweep * t) * Math.PI / 180; const k = rot * Math.PI / 180; const x = rx * Math.cos(a); const y = ry * Math.sin(a); return { x: cx + Math.cos(k) * x - Math.sin(k) * y, y: cy + Math.sin(k) * x + Math.cos(k) * y }; };
/** Cubics end to end: [x0, y0, x1, y1, x2, y2, x3, y3, x4, …]. */
export const curves = (...v) => {
  const n = (v.length - 2) / 6; const pts = [];
  for (let k = 0; k < n; k++) for (let i = k ? 1 : 0; i <= 40; i++) { const t = i / 40; const u = 1 - t; const c = v.slice(k * 6, k * 6 + 8); const m = (j) => u * u * u * c[j] + 3 * u * u * t * c[j + 2] + 3 * u * t * t * c[j + 4] + t * t * t * c[j + 6]; pts.push([m(0), m(1)]); }
  return along(...pts);
};

/** Strokes of Bangla letters that are none of the plain shapes, drawn about 500 units high. */
export const BANGLA = {
  // the bowl of ব: down to the left in a bent line, round the low point and up to the stem
  'ব bowl': curves(420, 560, 330, 480, 200, 400, 90, 330, 60, 310, 70, 290, 100, 280, 230, 240, 340, 170, 430, 60),
  // ব in one go: the bowl and the stem
  'ব whole': curves(420, 600, 330, 500, 200, 420, 90, 350, 60, 330, 70, 300, 100, 290, 230, 250, 340, 170, 420, 60, 420, 200, 420, 400, 420, 600),
  // the hook of ত: a tight turn that opens into a wide bowl
  'ত hook': curves(250, 330, 200, 400, 110, 380, 110, 280, 110, 120, 260, 40, 380, 60, 520, 90, 560, 260, 490, 400),
  'অ/আ bowl': curves(120, 420, 60, 380, 60, 300, 130, 290, 210, 280, 230, 370, 180, 420, 90, 200, 250, 40, 400, 60, 480, 80, 500, 200, 480, 330),
  'ে sign': curves(300, 560, 160, 520, 60, 380, 80, 220, 90, 100, 200, 60, 250, 140, 280, 210, 200, 270, 130, 220),
  'ি sign': curves(120, 0, 120, 200, 120, 400, 120, 560, 130, 760, 330, 780, 420, 580),
  'ল loop': curves(80, 300, 60, 420, 190, 470, 230, 330, 260, 200, 200, 60, 260, 60, 340, 60, 300, 420, 400, 420, 470, 420, 470, 250, 470, 60),
  'ক arm': curves(300, 420, 420, 520, 560, 440, 520, 300, 500, 220, 420, 200, 380, 240),
  'ও curl': curves(120, 500, 260, 560, 330, 420, 200, 370, 420, 380, 440, 80, 220, 60, 100, 50, 40, 130, 90, 190),
  'র, a stroke with a bend': curves(400, 560, 300, 460, 160, 420, 80, 330, 200, 300, 330, 210, 400, 40),
};
