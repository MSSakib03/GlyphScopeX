import { describe, it, expect, beforeAll } from 'vitest';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { exactBounds, asLines } from '../src/fontlab/engine/outline.js';
import { strokePiece, drawPiece } from '../src/fontlab/engine/live.js';
import { PLAIN } from '../src/fontlab/engine/brushes.js';
import { anglesOf, arcCubics, catchFigure, dragFigure, endsOf, figureContours, figureLine, figurePoints, isHeld, recognise, stepAngle, tidyLine } from '../src/fontlab/engine/assist.js';
import { BANGLA, along, dice, hand, round } from './aids-hand.js';

const kind = (f) => (!f ? 'as drawn' : f.kind === 'arc' ? `${f.closed ? 'whole ' : ''}${Math.abs(f.rx - f.ry) < 1e-9 ? 'circle' : 'ellipse'}` : f.kind === 'poly' ? `${f.closed ? 'closed ' : ''}${f.pts.length}` : f.kind);
const near = (v, w, by = 0.5) => expect(Math.abs(v - w)).toBeLessThanOrEqual(by);
const between = (a, b, d) => a + (b - a) * d();
const DEG = Math.PI / 180;

// each makes a path and says how large it is and what it should become
const KINDS = {
  line: (d) => { const a = d() * 6.28; const l = between(150, 900, d); return [along([0, 0], [Math.cos(a) * l, Math.sin(a) * l]), l, 'line']; },
  matra: (d) => { const l = between(400, 900, d); return [along([0, 600], [l, 600 + between(-15, 15, d)]), l, 'line']; },
  arc: (d) => { const R = between(80, 400, d); return [round(0, 0, R, R, d() * 360, between(50, 290, d) * (d() < 0.5 ? -1 : 1)), 2 * R, 'circle']; },
  circle: (d) => { const R = between(60, 350, d); return [round(0, 0, R, R, d() * 360, between(345, 385, d)), 2 * R, 'whole circle']; },
  ellipse: (d) => { const R = between(100, 350, d); return [round(0, 0, R, R * between(0.45, 0.78, d), d() * 360, between(348, 380, d), d() < 0.5 ? 0 : between(-40, 40, d)), 2 * R, 'whole ellipse']; },
  'arc of an ellipse': (d) => { const R = between(150, 350, d); return [round(0, 0, R, R * between(0.4, 0.7, d), d() * 360, between(170, 280, d)), 1.6 * R, 'ellipse']; },
  corner: (d) => { const a = between(150, 500, d); const b = between(150, 500, d); const t = between(50, 130, d) * DEG; return [along([0, a], [0, 0], [Math.sin(t) * b, Math.cos(t) * b]), Math.max(a, b), '3']; },
  zigzag: () => [along([0, 0], [150, 400], [300, 0], [450, 400]), 500, '4'],
  triangle: (d) => [along([0, 0], [400, 0], [between(100, 300, d), 350], [0, 0]), 400, 'closed 3'],
  box: (d) => { const w = between(150, 500, d); const h = between(150, 500, d); return [along([0, 0], [w, 0], [w, h], [0, h], [0, 0]), Math.max(w, h), 'closed 4']; },
  S: (d) => { const R = between(80, 200, d); const q = between(80, 200, d); const s = between(90, 200, d); const e = between(90, 200, d); const a = round(0, 0, R, R, 180 - s, s); const b = round(-R - q, 0, q, q, 0, -e); const k = R * s / (R * s + q * e); return [t => (t < k ? a(t / k) : b((t - k) / (1 - k))), R + q, 's']; },
};
// how unsteady: quick shake, slow drift and the hook at the end, as parts of the size
const HANDS = { steady: [0.002, 0.006, 0], usual: [0.004, 0.012, 0.02], shaky: [0.009, 0.02, 0.03] };
const RUNS = 40;
const rate = (make, [tremor, drift, hook], mode, want = null) => { let ok = 0; for (let i = 1; i <= RUNS; i++) { const [p, size, to] = make(dice(i * 7 + 3)); if (kind(recognise(hand(p, { seed: i, tremor: tremor * size, drift: drift * size, hook: hook * size }), { mode, scale: 0.6 })) === (want || to)) ok++; } return ok / RUNS; };

describe('what a hand meant', () => {
  // [Gentle: steady, usual, shaky; Exact: the same], the least that must be known
  const LEAST = { line: [1, 1, 0.85, 1, 1, 0.95], matra: [1, 1, 0.85, 1, 1, 0.95], arc: [0.97, 0.8, 0.55, 0.97, 0.75, 0.65], circle: [1, 1, 1, 1, 1, 1], ellipse: [0.95, 0.95, 0.9, 0.95, 0.95, 0.9], 'arc of an ellipse': [0.95, 0.85, 0.7, 0.95, 0.85, 0.7], corner: [1, 0.75, 0.4, 1, 0.95, 0.9], zigzag: [1, 0.9, 0.6, 1, 0.9, 0.9], triangle: [1, 0.95, 0.8, 1, 1, 0.95], box: [1, 0.95, 0.8, 1, 1, 0.95], S: [0.95, 0.9, 0.7, 0.95, 0.95, 0.9] };
  Object.entries(KINDS).forEach(([name, make]) => it(`knows a ${name}`, () => {
    const got = ['gentle', 'exact'].flatMap(mode => Object.values(HANDS).map(h => rate(make, h, mode)));
    if (globalThis.process?.env?.AIDS_RATES) console.log(name, got.map(v => Math.round(v * 100)).join(' '));
    got.forEach((v, i) => expect(v, `${name}: ${got.join(' ')}`).toBeGreaterThanOrEqual(LEAST[name][i]));
  }));
  Object.entries(BANGLA).forEach(([name, path]) => it(`Gentle leaves ${name} as it was drawn`, () => {
    const make = () => [path, 500]; const got = Object.values(HANDS).map(h => rate(make, h, 'gentle', 'as drawn')); if (globalThis.process?.env?.AIDS_RATES) console.log(name, got.map(v => Math.round(v * 100)).join(' '));
    expect(recognise(hand(path, { n: 90 }), { scale: 0.6 })).toBe(null); const least = /^(ক|ব bowl|র)/.test(name) ? [0.9, 0.7, 0.6] : [1, 0.95, 0.9]; got.forEach((v, i) => expect(v, got.join(' ')).toBeGreaterThanOrEqual(least[i]));
  }));
  it('is exact when the hand was', () => {
    const l = recognise(hand(along([10, 20], [410, 320]))); near(l.a.x, 10); near(l.a.y, 20); near(l.b.x, 410); near(l.b.y, 320);
    const c = recognise(hand(round(300, 250, 217, 217, 30, 365))); near(c.cx, 300); near(c.cy, 250); near(c.rx, 217);
    const a = recognise(hand(round(300, 250, 217, 217, 30, -140))); near(a.rx, 217); near(a.sweep / DEG, -140, 0.2); near(a.from / DEG, 30, 0.2);
    const e = recognise(hand(round(300, 250, 220, 130, 0, 362, 25))); near(e.rx, 220); near(e.ry, 130); near(e.rot / DEG, 25, 0.2); near(e.cx, 300); near(e.cy, 250);
    const p = recognise(hand(along([0, 400], [0, 0], [300, 0]), { n: 150 })); [[0, 400], [0, 0], [300, 0]].forEach(([x, y], i) => { near(p.pts[i].x, x, 0.6); near(p.pts[i].y, y, 0.6); });
  });
  it('a shaky circle is still the right one', () => { for (let i = 1; i <= 20; i++) { const c = recognise(hand(round(0, 0, 200, 200, i * 40, 362), { seed: i, tremor: 3 })); near(Math.hypot(c.cx, c.cy), 0, 2.5); near(c.rx, 200, 2.5); } });
  it('small and huge drawings, and other zooms, are known alike', () => {
    [0.05, 1, 40].forEach((k) => { const scale = 0.6 / k; const go = (p) => kind(recognise(hand(p, { seed: 5, tremor: 1.5 * k, drift: 3 * k }), { scale })); expect([go(along([0, 0], [400 * k, 100 * k])), go(round(0, 0, 200 * k, 200 * k, 0, 360)), go(round(0, 0, 200 * k, 200 * k, 0, 200))]).toEqual(['line', 'whole circle', 'circle']); });
  });
  it('overshoot and a small gap still close a round; a C stays open', () => {
    expect([-14, 0, 20, 60].map(o => kind(recognise(hand(round(0, 0, 200, 200, 80, 360 + o)))))).toEqual(Array(4).fill('whole circle')); expect(kind(recognise(hand(round(0, 0, 200, 200, 60, 290))))).toBe('circle');
  });
  it('a box begun in the middle of a side has four corners, and corners overshot are mended', () => {
    const b = recognise(hand(along([200, 0], [400, 0], [400, 300], [0, 300], [0, 0], [210, 0]), { n: 200 })); expect(kind(b)).toBe('closed 4');
    const c = recognise(hand(along([0, 0], [400, 0], [400, 300], [0, 300], [0, -15]), { n: 200 })); expect(kind(c)).toBe('closed 4'); near(Math.min(...c.pts.map(p => p.y)), 0, 1);
  });
  it('nothing comes of a dot, a scribble or broken points', () => {
    expect(recognise([])).toBe(null); expect(recognise([{ x: 1, y: 1 }])).toBe(null); expect(recognise([{ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 2 }])).toBe(null); expect(recognise(Array(9).fill({ x: 5, y: 5 }))).toBe(null);
    const d = dice(4); expect(recognise(Array.from({ length: 90 }, () => ({ x: d() * 400, y: d() * 400 })), { mode: 'exact' })).toBe(null);
    expect(recognise([{ x: NaN, y: 0 }, { x: 0, y: 0 }, { x: 100, y: 0 }]).kind).toBe('line'); expect(tidyLine(hand(along([0, 0], [300, 0])), { mode: 'off' })).toBe(null);
  });
  it('takes no time', () => {
    const lines = [BANGLA['ব bowl'], BANGLA['ল loop'], round(0, 0, 200, 120, 20, 365, 30), along([0, 0], [150, 400], [300, 0], [450, 400])].map((p, i) => hand(p, { seed: i, n: 400, tremor: 2, drift: 5 })); for (let i = 0; i < 12; i++) lines.forEach(l => recognise(l));
    const times = lines.flatMap(l => Array.from({ length: 9 }, () => { const t = performance.now(); recognise(l, { scale: 0.6 }); return performance.now() - t; })).sort((a, b) => a - b); expect(times[Math.floor(times.length / 2)]).toBeLessThan(5);
  });
});

describe('caught by what is on the page', () => {
  const L = (x0, y0, x1, y1) => ({ kind: 'line', a: { x: x0, y: y0 }, b: { x: x1, y: y1 } });
  it('a line goes level, upright or to an angle of the font within 4°, else keeps its own', () => {
    const lv = catchFigure(L(0, 600, 500, 620)); expect(lv.a.y).toBe(lv.b.y); near(lv.a.y, 610); const up = catchFigure(L(100, 500, 90, 0)); expect(up.a.x).toBe(up.b.x);
    const it12 = catchFigure(L(0, 0, 90, 500), { angles: [78] }); near(Math.atan2(it12.b.y - it12.a.y, it12.b.x - it12.a.x) / DEG, 78, 0.01);
    const own = catchFigure(L(0, 0, 400, 100)); expect([own.a, own.b]).toEqual([{ x: 0, y: 0 }, { x: 400, y: 100 }]);
  });
  it('a matra hangs from the headline by its edge, and ends on the side lines', () => {
    const m = catchFigure(L(5, 572, 588, 566), { ys: [600, 0], xs: [0, 590], tol: 12, width: 60, cap: 0 }); expect([m.a, m.b]).toEqual([{ x: 0, y: 570 }, { x: 590, y: 570 }]);
  });
  it('ends meet other strokes; a level line stays level all the same', () => {
    expect(catchFigure(L(4, 3, 300, 201), { points: [{ x: 0, y: 0 }, { x: 306, y: 196 }], tol: 10 })).toMatchObject({ a: { x: 0, y: 0 }, b: { x: 306, y: 196 } });
    const l = catchFigure(L(4, 3, 300, 8), { points: [{ x: 0, y: 0 }], tol: 10 }); expect([l.a.x, l.a.y, l.b.y]).toEqual([0, 0, 0]);
    const s = catchFigure(L(100, 505, 200, 6), { ys: [500, 0], tol: 10 }); near(s.a.y, 500, 1e-6); near(s.b.y, 0, 1e-6);
  });
  it('a round fits between two lines, its numbers whole', () => {
    const c = catchFigure({ kind: 'arc', cx: 250.4, cy: 252, rx: 246.3, ry: 246.3, rot: 0, from: 0, sweep: 2 * Math.PI, closed: true }, { ys: [0, 500], tol: 10 }); expect([c.cx, c.cy, c.rx, c.ry]).toEqual([250, 250, 250, 250]);
    const w = catchFigure({ ...c, cy: 251 }, { ys: [0, 500], tol: 10, width: 60 }); expect([w.cy, w.ry]).toEqual([251, 250]); const t = catchFigure({ ...c, rx: 222, ry: 222 }, { ys: [0, 500], tol: 10, width: 60 }); expect([t.cy, t.ry]).toEqual([250, 220]);
  });
  it('an arc keeps its form between the places its ends meet; Exact makes a half round of 176°', () => {
    const f = recognise(hand(round(300, 0, 200, 200, 0, 180))); const g = catchFigure(f, { points: [{ x: 505, y: 4 }, { x: 98, y: -3 }], tol: 12 }); const [a, b] = endsOf(g); near(a.x, 505, 0.01); near(a.y, 4, 0.01); near(b.x, 98, 0.01); expect(g.rx).toBe(g.ry);
    const h = tidyLine(hand(round(300, 0, 200, 200, 2, 176)), { mode: 'exact' }).figure; near(h.sweep / DEG, 180, 1e-6); expect([h.cx, h.cy, h.rx]).toEqual([300, 0, 200]);
  });
  it('a box drawn askew is square to the page', () => {
    const b = tidyLine(hand(along([0, 0], [400, 9], [396, 300], [-6, 297], [0, 0]), { n: 200, tremor: 1 })).figure; expect(kind(b)).toBe('closed 4'); expect(new Set(b.pts.map(p => p.x)).size).toBe(2); expect(new Set(b.pts.map(p => p.y)).size).toBe(2);
  });
  it('reads the angles a font uses from its straight edges', () => {
    const P = (x, y) => ({ x, y, on: true }); expect(anglesOf([[P(0, 0), P(100, 500), P(160, 500), P(60, 0)]])).toEqual([78.69, 0]); expect(anglesOf([])).toEqual([]); expect(anglesOf([[P(0, 0), P(500, 1), P(500, 60), P(0, 60)]])[0]).toBeLessThan(1);
  });
  it('steps of 15°, or the angle of the italic', () => { const a = { x: 0, y: 0 }; const b = stepAngle(a, { x: 100, y: 8 }); expect([Math.round(b.x), Math.round(b.y)]).toEqual([100, 0]); const c = stepAngle(a, { x: 100, y: 480 }, { angles: [78] }); near(Math.atan2(c.y, c.x) / DEG, 78, 1e-6); const down = stepAngle(a, { x: -100, y: -480 }, { angles: [78] }); near(Math.atan2(down.y, down.x) / DEG, -102, 1e-6); });
});

describe('held, sized and turned', () => {
  it('knows a finger that rests, also when it sends nothing more', () => {
    const l = hand(along([0, 0], [300, 0])); const t = l[l.length - 1].t; expect(isHeld(l, t + 100)).toBe(false); expect(isHeld(l, t + 520)).toBe(true);
    const rest = [...l, { x: 301, y: 1, t: t + 200 }, { x: 299, y: 0, t: t + 480 }]; expect(isHeld(rest, t + 510)).toBe(true); expect(isHeld([...rest, { x: 340, y: 0, t: t + 500 }], t + 530)).toBe(false); expect(isHeld([{ x: 0, y: 0, t: 0 }, { x: 1, y: 0, t: 5 }, { x: 0, y: 0, t: 9 }], 900)).toBe(false);
  });
  it('a line turns about its beginning, a circle grows about its middle, an arc about its beginning', () => {
    expect(dragFigure({ kind: 'line', a: { x: 0, y: 0 }, b: { x: 100, y: 0 } }, { x: 98, y: 3 }, { x: 98, y: 103 })).toMatchObject({ a: { x: 0, y: 0 }, b: { x: 100, y: 100 } });
    const c = { kind: 'arc', cx: 50, cy: 50, rx: 100, ry: 100, rot: 0, from: 0, sweep: 2 * Math.PI, closed: true }; expect(dragFigure(c, { x: 150, y: 50 }, { x: 250, y: 50 })).toMatchObject({ cx: 50, cy: 50, rx: 200, ry: 200 });
    const a = { kind: 'arc', cx: 0, cy: 0, rx: 100, ry: 100, rot: 0, from: 0, sweep: Math.PI }; const [s, e] = endsOf(a); const [s2, e2] = endsOf(dragFigure(a, e, { x: 100, y: 200 })); near(s2.x, s.x, 1e-6); near(s2.y, s.y, 1e-6); near(e2.x, 100, 1e-6); near(e2.y, 200, 1e-6);
    const o = dragFigure({ ...c, ry: 60 }, { x: 150, y: 50 }, { x: 50, y: 150 }); near(o.rot, Math.PI / 2, 1e-9); expect(dragFigure(c, { x: 50, y: 50 }, { x: 9, y: 9 })).toBe(c);
  });
});

describe('as a stroke and as an outline', () => {
  beforeAll(() => loadPathOps());
  const FIGURES = [{ kind: 'arc', cx: 300, cy: 250, rx: 217, ry: 217, rot: 0, from: 0.4, sweep: 2 * Math.PI, closed: true }, { kind: 'arc', cx: 300, cy: 250, rx: 900, ry: 900, rot: 0, from: 0.3, sweep: -4 }, { kind: 'arc', cx: 0, cy: 0, rx: 320, ry: 90, rot: 0.7, from: 1, sweep: 2 * Math.PI, closed: true }, { kind: 'arc', cx: 0, cy: 0, rx: 200, ry: 120, rot: -0.3, from: 1, sweep: 2.5 }];
  const offEllipse = (f, p) => { const c = Math.cos(f.rot); const s = Math.sin(f.rot); const x = c * (p.x - f.cx) + s * (p.y - f.cy); const y = c * (p.y - f.cy) - s * (p.x - f.cx); const u = x / f.rx; const v = y / f.ry; return Math.abs((u * u + v * v - 1) / (2 * Math.hypot(u / f.rx, v / f.ry))); };
  it('the points of a round lie on it, close together', () => { FIGURES.forEach((f) => { const l = figurePoints(f); l.forEach(p => near(offEllipse(f, p), 0, 1e-6)); l.slice(1).forEach((p, i) => near(offEllipse(f, { x: (p.x + l[i].x) / 2, y: (p.y + l[i].y) / 2 }), 0, 0.08)); if (f.closed) expect(l[0]).toEqual(l[l.length - 1]); }); });
  it('its cubics stay within half a unit, with points at the outermost places', () => {
    FIGURES.forEach((f) => {
      arcCubics(f).forEach(([a, b, c, d]) => { for (let i = 0; i <= 20; i++) { const t = i / 20; const u = 1 - t; near(offEllipse(f, { x: u * u * u * a.x + 3 * u * u * t * b.x + 3 * u * t * t * c.x + t * t * t * d.x, y: u * u * u * a.y + 3 * u * u * t * b.y + 3 * u * t * t * c.y + t * t * t * d.y }), 0, 0.5); } });
      const [c] = figureContours(f, { whole: false }); const b = exactBounds([c]); const on = c.filter(p => p.on); near(Math.max(...on.map(p => p.x)), b.xMax, 1.5); near(Math.min(...on.map(p => p.y)), b.yMin, 1.5);
    });
    const [c] = figureContours(FIGURES[0]); expect(c.filter(p => p.on).map(p => [p.x, p.y]).sort((a, b) => a[0] - b[0] || a[1] - b[1])).toEqual([[83, 250], [300, 33], [300, 467], [517, 250]]);
  });
  it('a line holds no ink for the pencil; corners stay corners', () => { expect(figureContours({ kind: 'line', a: { x: 0, y: 0 }, b: { x: 9, y: 9 } })).toEqual([]); expect(figureContours({ kind: 'poly', closed: true, pts: [{ x: 0, y: 0 }, { x: 0, y: 90 }, { x: 90, y: 0 }] })).toEqual([[{ x: 0, y: 0, on: true }, { x: 0, y: 90, on: true }, { x: 90, y: 0, on: true }]]); });
  it('an S flows: the way is the same on both sides of the meeting', () => {
    const f = recognise(hand(KINDS.S(dice(9))[0])); expect(f.kind).toBe('s'); const l = figurePoints(f); let sharp = 0; for (let i = 1; i < l.length - 1; i++) sharp = Math.max(sharp, Math.abs(Math.sin(Math.atan2(l[i + 1].y - l[i].y, l[i + 1].x - l[i].x) - Math.atan2(l[i].y - l[i - 1].y, l[i].x - l[i - 1].x)))); expect(sharp).toBeLessThan(0.12);
  });
  it('painted as a live stroke, a circle is as large as it says, to half a unit', () => {
    const t = tidyLine(hand(round(300, 250, 217, 217, 90, 361), { tremor: 1 })); expect([t.kind, t.closed, t.label]).toEqual(['arc', true, 'Circle']); const { cx, cy, rx } = t.figure;
    const b = exactBounds(drawPiece({ glyphs: [] }, strokePiece({ line: t.pts, size: 60, brush: PLAIN, tolerance: 1 }))); near(b.xMin, cx - rx - 30, 1); near(b.xMax, cx + rx + 30, 1); near(b.yMin, cy - rx - 30, 1); near(b.yMax, cy + rx + 30, 1);
  });
  it('painted with corners, a line keeps them', () => { const cs = drawPiece({ glyphs: [] }, strokePiece({ line: figureLine({ kind: 'poly', closed: false, pts: [{ x: 0, y: 400 }, { x: 0, y: 0 }, { x: 300, y: 0 }] }).pts, size: 40, brush: PLAIN, tolerance: 1 })); const b = exactBounds(cs); [[b.xMin, -20], [b.yMin, -20], [b.xMax, 320], [b.yMax, 420]].forEach(([v, w]) => near(v, w, 1)); expect(asLines(cs[0]).some(p => Math.hypot((p.x ?? p[0]) - 20, (p.y ?? p[1]) - 20) < 2)).toBe(true); });
});
