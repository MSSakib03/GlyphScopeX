// Lines into outlines: Hobby's curves (METAFONT) through the points, drawn with the Studio's
// brush and its slanted nib.

import { brushStroke, removeOverlaps } from '../../src/fontlab/engine/pathops.js';
import { refit } from '../../src/fontlab/engine/curveFit.js';
import { fixOutline } from '../../src/fontlab/engine/outlineChecks.js';

export const PEN = { width: 74, nib: { angle: -28, contrast: 0.54 }, bud: 45, bar: 60 };

/** "x,y x,y! /x,y bx,y z" → knots */
export const parseLine = (text) => {
  let weight = 1; let closed = false; const knots = [];
  text.trim().split(/\s+/).forEach((tok) => {
    if (tok[0] === '*') { weight = +tok.slice(1); return; }
    if (tok === 'z') { closed = true; return; }
    const m = /^(\/?)(b?)(-?[\d.]+),(-?[\d.]+)([!~]?)$/.exec(tok);
    if (!m) throw new Error(`Bad point ${tok} in ${text}`);
    knots.push({ x: +m[3], y: +m[4], corner: m[5] === '!' || !!m[1], line: !!m[1], flow: m[5] === '~', bud: !!m[2] });
  });
  return { weight, closed, knots };
};

const rho = (a, b) => { const s = Math.sin, c = Math.cos, k = Math.SQRT2; return (2 + k * (s(a) - s(b) / 16) * (s(b) - s(a) / 16) * (c(a) - c(b))) / (3 * (1 + 0.5 * (Math.sqrt(5) - 1) * c(a) + 0.5 * (3 - Math.sqrt(5)) * c(b))); };
const wrap = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a <= -Math.PI) a += 2 * Math.PI; return a; };
const solve = (A, d) => { // small dense system
  const n = d.length; const m = A.map((r, i) => [...r, d[i]]);
  for (let i = 0; i < n; i++) { let p = i; for (let j = i + 1; j < n; j++) if (Math.abs(m[j][i]) > Math.abs(m[p][i])) p = j; [m[i], m[p]] = [m[p], m[i]]; for (let j = i + 1; j < n; j++) { const f = m[j][i] / m[i][i]; if (f) for (let k = i; k <= n; k++) m[j][k] -= f * m[i][k]; } }
  const x = Array(n); for (let i = n - 1; i >= 0; i--) { let s = m[i][n]; for (let j = i + 1; j < n; j++) s -= m[i][j] * x[j]; x[i] = s / m[i][i]; }
  return x;
};
/** Smooth cubics through points (open, or closed with the last point equal to the first). */
export const hobby = (P, closed = false) => {
  const n = P.length - 1;
  const d = [], ang = [];
  for (let i = 0; i < n; i++) { const dx = P[i + 1].x - P[i].x, dy = P[i + 1].y - P[i].y; d.push(Math.hypot(dx, dy)); ang.push(Math.atan2(dy, dx)); }
  if (n === 1) return [[P[0], { x: P[0].x + (P[1].x - P[0].x) / 3, y: P[0].y + (P[1].y - P[0].y) / 3 }, { x: P[1].x - (P[1].x - P[0].x) / 3, y: P[1].y - (P[1].y - P[0].y) / 3 }, P[1]]];
  const N = closed ? n : n + 1; const A = Array.from({ length: N }, () => Array(N).fill(0)); const r = Array(N).fill(0);
  const psi = (i) => (closed ? wrap(ang[i % n] - ang[(i - 1 + n) % n]) : i > 0 && i < n ? wrap(ang[i] - ang[i - 1]) : 0);
  for (let i = 0; i < N; i++) {
    if (!closed && i === 0) { A[0][0] = 1; A[0][1] = 1; r[0] = -psi(1); continue; }
    if (!closed && i === n) { A[n][n] = 1; A[n][n - 1] = 1; r[n] = 0; continue; }
    const a = (i - 1 + N) % N, c = (i + 1) % N; const dp = d[(i - 1 + n) % n], dn = d[i % n];
    A[i][a] += 1 / dp; A[i][i] += 2 / dp + 2 / dn; A[i][c] += 1 / dn;
    r[i] = -(2 * psi(i) / dp + psi(i + 1) / dn);
  }
  const th = solve(A, r);
  return Array.from({ length: n }, (_, i) => {
    const t = th[i]; const f = -psi(i + 1) - th[(i + 1) % N]; const F = !closed && i === n - 1 ? -th[n] : f;
    const a = rho(t, F) * d[i], b = rho(F, t) * d[i];
    return [P[i], { x: P[i].x + a * Math.cos(ang[i] + t), y: P[i].y + a * Math.sin(ang[i] + t) }, { x: P[i + 1].x - b * Math.cos(ang[i] - F), y: P[i + 1].y - b * Math.sin(ang[i] - F) }, P[i + 1]];
  });
};
const at = ([a, b, c, d], t) => { const u = 1 - t; const f = (k) => u * u * u * a[k] + 3 * u * u * t * b[k] + 3 * u * t * t * c[k] + t * t * t * d[k]; return { x: f('x'), y: f('y') }; };

/** The points of a line, close together. */
export const flatten = ({ knots, closed }, step = 7) => {
  const out = [knots[0]]; let run = [knots[0]];
  const push = (cs) => cs.forEach((c) => { const L = Math.hypot(c[3].x - c[0].x, c[3].y - c[0].y); const n = Math.max(3, Math.ceil(L / step)); for (let i = 1; i <= n; i++) out.push(at(c, i / n)); });
  for (let i = 1; i < knots.length; i++) {
    const k = knots[i];
    if (k.line) { if (run.length > 1) push(hobby(run)); const a = out[out.length - 1]; if (k.flow) { const L = Math.hypot(k.x - a.x, k.y - a.y); const q = { ...k, x: k.x - (k.x - a.x) * 24 / L, y: k.y - (k.y - a.y) * 24 / L }; out.push(q); run = [q, k]; continue; } const n = Math.max(1, Math.round(Math.hypot(k.x - a.x, k.y - a.y) / 12)); for (let j = 1; j <= n; j++) out.push({ x: a.x + (k.x - a.x) * j / n, y: a.y + (k.y - a.y) * j / n }); run = [k]; continue; }
    run.push(k);
    if (k.corner) { push(hobby(run)); run = [k]; }
  }
  if (run.length > 1) push(hobby(run, closed && run.length === knots.length));
  return out.map(({ x, y }) => ({ x, y }));
};

const disc = (x, y, r) => brushStroke([{ x, y }], 2 * r);

/** One line as outlines; `map` moves its points first (the pen keeps its size). */
export const draw = (text, { pen = PEN, map = (p) => p, scale = 1 } = {}) => {
  if (text.startsWith('o ')) { const [x, y, r] = text.slice(2).split(/[ ,]+/).map(Number); const p = map({ x, y }); return disc(p.x, p.y, r * (0.45 + 0.55 * scale)); }
  const line = parseLine(text); const knots = line.knots.map(k => ({ ...k, ...map(k) }));
  const pts = flatten({ ...line, knots });
  const w = pen.width * line.weight * scale;
  return [...brushStroke(pts, w, { nib: pen.nib, tolerance: 0.5, closed: line.closed }), ...knots.filter(k => k.bud).flatMap(k => disc(k.x, k.y, pen.bud * scale * line.weight))];
};
export const headline = (a, b, pen = PEN) => { const y = 590; const h = pen.bar; return brushStroke([{ x: a, y }, { x: b, y }], h, { tolerance: 0.5 }); };
/** The lines joined, with few points, at the extremes. */
export const unite = (cs) => { const out = refit(removeOverlaps(cs.filter(c => c.length > 2)), 0.7, { always: true }); return ['close', 'flat', 'straight', 'kink'].reduce((c, k) => fixOutline(c, k) || c, out); };

/** A letter { w, m, s } as outlines: its lines, its headline, joined. */
export const drawGlyph = (g, opts = {}) => {
  const bars = !g.m ? [] : g.m === 'all' ? [[0, g.w]] : Array.isArray(g.m[0]) ? g.m : [g.m];
  const cs = g.s.flatMap(t => draw(t, opts));
  bars.forEach(([a, b]) => { if (b > a) cs.push(...headline(a, b)); });
  return { contours: unite(cs), advance: g.w };
};
