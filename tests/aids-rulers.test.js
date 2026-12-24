import { describe, it, expect } from 'vitest';
import {
  SHAPES, addCurvePoint, cleanRuler, dragHandle, dropCurvePoint, edgeLength, edgesOf, layOwnRuler, listOwnRulers, markStep, marksOf, moveRuler, nearestEdge, newRuler, packRuler, parallelTo, pinchRuler, placeAt, pullOnto,
  readRulers, removeOwnRuler, rulerFromContour, rulerFromLine, rulerHandles, rulerPath, saveOwnRuler, setField, sizeRuler, turnRuler,
} from '../src/fontlab/engine/rulers.js';
import { figurePoints } from '../src/fontlab/engine/assist.js';
import { along, hand, round } from './aids-hand.js';

const near = (v, w, by = 0.5) => expect(Math.abs(v - w)).toBeLessThanOrEqual(by);
const at = (p, x, y, by = 0.5) => { near(p.x, x, by); near(p.y, y, by); };
const len = (l) => l.reduce((s, p, i) => (i ? s + Math.hypot(p.x - l[i - 1].x, p.y - l[i - 1].y) : 0), 0);
const make = (shape, more) => newRuler(shape, { x: 300, y: 200, ...more });
const contour = [[0, 0, 1], [0, 300, 1], [0, 410, 2], [90, 500, 2], [200, 500, 1], [310, 500, 2], [400, 410, 2], [400, 300, 1], [400, 0, 1]].map(([x, y, k]) => ({ x, y, on: k === 1, ...(k === 2 ? { cubic: true } : {}) }));
const everyShape = () => [...Object.keys(SHAPES).filter(s => s !== 'taken').map(s => make(s, { turn: 20 })), rulerFromContour(contour), rulerFromLine(hand(round(0, 0, 200, 200, 0, 200)))];

describe('the edge of a ruler', () => {
  it('has the length its numbers say', () => {
    near(edgeLength(make('straight', { length: 300, turn: 33 })), 300, 1e-6); near(edgeLength(make('arc', { radius: 200, sweep: 90 })), 100 * Math.PI, 1e-6); near(edgeLength(make('circle', { radius: 100 })), 200 * Math.PI, 1e-6);
    near(edgeLength(make('ellipse', { rx: 300, ry: 100 })), 1336.4893, 0.01); near(edgeLength(make('lines', { length: 400, count: 3 })), 1200, 1e-6); expect(edgesOf(make('lines', { count: 5 })).length).toBe(5);
    const t = edgesOf(make('triangle', { length: 500, angle: 30 })).map(e => e.length); near(t[0], 500, 1e-6); near(t[2], 500 / Math.sqrt(3), 1e-6); near(t[1], 1000 / Math.sqrt(3), 1e-6);
  });
  it('gives the nearest place, how far along it is and the side', () => {
    const r = make('straight', { length: 400 }); expect(nearestEdge([r], { x: 350, y: 230 })).toMatchObject({ x: 350, y: 200, d: 30, s: 250, side: 1 }); expect(nearestEdge([r], { x: 350, y: 190 }).side).toBe(-1); expect(nearestEdge([r], { x: 350, y: 230 }, 20)).toBe(null);
    const c = nearestEdge([make('circle', { radius: 100 })], { x: 300, y: 320 }); at(c, 300, 300, 1e-6); near(c.d, 20, 1e-6); near(c.s % edgeLength(make('circle', { radius: 100 })), 0, 1e-6);
    expect(nearestEdge([{ ...r, hide: true }], { x: 300, y: 200 })).toBe(null);
  });
  it('the place of a length and the length of a place agree, on every shape', () => {
    everyShape().forEach(r => edgesOf(r).forEach((e) => { [0.03, 0.21, 0.5, 0.77, 0.98].forEach((k) => { const p = placeAt(e, e.length * k); near(Math.hypot(p.tx, p.ty), 1, 1e-9); const q = nearestEdge([r], p); near(q.d, 0, 1e-3); if (r.shape !== 'protractor') near(edgesOf(r)[q.path] === e ? q.s : e.length * k, e.length * k, 0.05); }); }));
  });
  it('the nearest place of a leaning ellipse is truly the nearest', () => {
    const r = make('ellipse', { rx: 300, ry: 90, turn: 35 }); const [e] = edgesOf(r); for (let i = 0; i < 40; i++) { const p = { x: 300 + 380 * Math.cos(i), y: 200 + 380 * Math.sin(i * 1.7) }; let d = Infinity; for (let k = 0; k < 4000; k++) { const q = placeAt(e, e.length * k / 4000); d = Math.min(d, Math.hypot(q.x - p.x, q.y - p.y)); } const n = nearestEdge([r], p); expect(n.d).toBeLessThanOrEqual(d + 1e-6); near(n.d, d, 0.02); }
  });
});

describe('drawing along it', () => {
  const r = make('straight', { length: 300 }); // from 150 to 450 at y 200
  it('a shaky line near a ruler runs exactly along it, and is as long as the ruler', () => {
    const got = pullOnto([r], hand(along([146, 206], [470, 195]), { tremor: 4 })); expect(got.pts.map(({ x, y }) => [x, y])).toEqual([[150, 200], [450, 200]]); expect(got.on).toMatchObject({ length: 300, from: 0, to: 300, angle: 0, whole: false });
    expect(pullOnto([r], hand(along([470, 206], [140, 195]))).on.angle).toBe(180);
  });
  it('gives the length drawn so far, in whole units or in steps, and going back shortens it', () => {
    expect(pullOnto([r], [{ x: 200, y: 203 }, { x: 300.4, y: 198 }]).on.length).toBe(100); expect(pullOnto([r], [{ x: 200, y: 203 }, { x: 309, y: 198 }], { step: 25 }).on.length).toBe(100);
    const back = pullOnto([r], [{ x: 200, y: 203 }, { x: 400, y: 200 }, { x: 260, y: 200 }]); expect(back.pts.map(p => p.x)).toEqual([200, 260]);
  });
  it('away from the edge drawing is free, the very same points', () => { const l = hand(along([100, 400], [500, 420])); const got = pullOnto([r], l); expect(got.pts).toBe(l); expect(got.touched).toBe(false); expect(pullOnto([], l).pts).toBe(l); });
  it('a line that crosses the ruler is left alone; one that leaves it goes on free', () => {
    const over = hand(along([300, 60], [310, 340])); expect(pullOnto([r], over).touched).toBe(false);
    const off = pullOnto([r], hand(along([156, 204], [320, 202], [360, 420]), { n: 90 })); expect(off.touched).toBe(true); expect(off.on).toBe(null); expect(off.pts[0]).toMatchObject({ x: 150, y: 200 }); near(off.pts[off.pts.length - 1].y, 420, 1e-6);
    const start = hand(along([300, 204], [303, 400])); expect(pullOnto([r], start).pts).toBe(start);
  });
  it('comes to the edge from afar when it runs along it', () => { const got = pullOnto([r], hand(along([200, 300], [260, 210], [420, 203]), { n: 90 })); expect(got.touched).toBe(true); expect(got.pts[got.pts.length - 1].y).toBe(200); near(got.pts[0].y, 300); });
  it('the stroke may lie beside the edge, on the side of the hand, and touch it', () => {
    const up = pullOnto([r], hand(along([150, 206], [450, 206])), { side: 'outside', width: 60 }); up.pts.forEach(p => near(p.y, 230, 1e-6)); const low = pullOnto([r], hand(along([150, 195], [450, 195])), { side: 'outside', width: 60 }); low.pts.forEach(p => near(p.y, 170, 1e-6));
    const c = make('circle', { radius: 100 }); const o = pullOnto([c], hand(round(300, 200, 107, 107, 10, 200), { n: 90 }), { side: 'outside', width: 40 }); o.pts.forEach(p => near(Math.hypot(p.x - 300, p.y - 200), 120, 1e-6));
  });
  it('an arc drawn quickly follows the edge between the places the hand was seen at', () => {
    const c = make('circle', { radius: 200 }); const got = pullOnto([c], [0, 40, 80, 120, 160].map(a => round(300, 200, 206, 206, a, 0)(0))); got.pts.forEach(p => near(Math.hypot(p.x - 300, p.y - 200), 200, 1e-6)); near(got.on.length, 200 * Math.PI * 160 / 180, 1); near(len(got.pts), got.on.length, 0.2);
  });
  it('all the way round a circle is a whole one that closes, either way', () => {
    [358, -358, 380].forEach((sweep) => { const got = pullOnto([make('circle', { radius: 150 })], hand(round(300, 200, 153, 153, 40, sweep), { n: 120, tremor: 1 })); expect(got.on.whole).toBe(true); near(got.on.length, 300 * Math.PI, 1e-6); expect(got.pts[0]).toMatchObject({ x: got.pts[got.pts.length - 1].x, y: got.pts[got.pts.length - 1].y }); });
  });
  it('keeps the pressure of the hand, and its time', () => {
    const got = pullOnto([r], Array.from({ length: 31 }, (_, i) => ({ x: 150 + i * 10, y: 202, p: i / 30, t: i * 8, turn: 40 }))); expect(got.pts.length).toBeGreaterThan(20); got.pts.forEach((p) => { near(p.p, (p.x - 150) / 300, 0.01); near(p.t, (p.x - 150) * 0.8, 0.5); expect(p.turn).toBe(40); expect(p.y).toBe(200); });
  });
  it('beside a corner of a taken shape the stroke keeps its distance', () => {
    const box = rulerFromContour([[0, 0], [0, 300], [300, 300], [300, 0]].map(([x, y]) => ({ x, y, on: true }))); const go = (d) => pullOnto([box], hand(along([-d, 40], [-d, 300 + d], [250, 300 + d]), { n: 160, pace: 0 }), { side: 'outside', width: 40 }).pts.map(p => [Math.round(p.x), Math.round(p.y)]);
    expect(go(4)).toEqual([[-20, 40], [-20, 320], [250, 320]]); expect(go(-4)).toEqual([[20, 40], [20, 280], [250, 280]]);
  });
  it('each of parallel lines is an edge of its own', () => { const p = make('lines', { count: 3, gap: 100, length: 400 }); expect(pullOnto([p], hand(along([110, 296], [480, 305]))).pts.map(q => q.y)).toEqual([300, 300]); expect(pullOnto([p], hand(along([110, 104], [480, 97]))).pts.map(q => q.y)).toEqual([100, 100]); });
  it('follows every shape all along, never more than a hair off it', () => {
    everyShape().forEach(ruler => edgesOf(ruler).forEach((e) => { if (ruler.shape === 'protractor' && e.ray) return; const n = 80; const l = Array.from({ length: n + 1 }, (_, i) => placeAt(e, e.length * (0.02 + 0.9 * i / n))); const got = pullOnto([ruler], l.map(({ x, y }) => ({ x, y })), { reach: 6, free: 15 }); expect(got.touched).toBe(true); got.pts.forEach(p => near(nearestEdge([ruler], p).d, 0, 0.01)); near(len(got.pts), e.length * 0.9, Math.max(6, e.length * 0.012)); }));
  });
  it('takes no time, on a shape of many pieces too', () => {
    const wavy = rulerFromLine(Array.from({ length: 300 }, (_, i) => ({ x: i * 4, y: 60 * Math.sin(i / 9) }))); const l = Array.from({ length: 400 }, (_, i) => ({ x: i * 3, y: 60 * Math.sin(i * 0.75 / 9) + 3 })); pullOnto([wavy], l); pullOnto([wavy], l);
    const times = Array.from({ length: 15 }, () => { const t = performance.now(); pullOnto([wavy], l); return performance.now() - t; }).sort((a, b) => a - b); expect(times[0]).toBeLessThan(16); // within a frame of the screen (the quickest run: the others wait on the tests beside this one)
  });
});

describe('moved, turned and sized', () => {
  it('two fingers move, turn and grow it; a locked one stays', () => {
    const r = make('straight', { length: 200 }); const p = pinchRuler(r, { x: 200, y: 200 }, { x: 400, y: 200 }, { x: 300, y: 100 }, { x: 300, y: 500 }); expect(p).toMatchObject({ turn: 90, length: 400 }); at(p, 300, 300, 1e-6);
    expect(pinchRuler(r, { x: 200, y: 200 }, { x: 400, y: 200 }, { x: 200, y: 200 }, { x: 400, y: 204 }).turn).toBe(0); const l = { ...r, lock: true }; [moveRuler(l, 5, 5), turnRuler(l, 5), sizeRuler(l, 2), pinchRuler(l, r, r, r, r), dragHandle(l, 'a', { x: 0, y: 0 })].forEach(q => expect(q).toBe(l)); expect(rulerHandles(l)).toEqual([]);
  });
  it('every handle, dragged to where it is, changes nothing; dragged elsewhere it goes there', () => {
    everyShape().map(r => ({ ...r, turn: 20 })).forEach(r => rulerHandles(r).forEach((h) => { const q = dragHandle(r, h.id, h); const now = rulerHandles(q).find(x => x.id === h.id); at(now, h.x, h.y, 2); at(q, r.x, r.y, 1); near(q.turn, 20, 0.1); }));
    const s = dragHandle(make('straight', { length: 300 }), 'b', { x: 150, y: 600 }); expect(s).toMatchObject({ turn: 90, length: 400 }); at(rulerHandles(s)[0], 150, 200, 1e-6);
    expect(dragHandle(make('arc', { radius: 100, sweep: 90 }), 'sweep', { x: 400, y: 200 }).sweep).toBe(180); expect(dragHandle(make('protractor'), 'angle', { x: 300, y: 500 }).angle).toBe(90);
    const g = make('lines', { count: 2, gap: 100 }); const g2 = dragHandle(g, 'gap', { x: 300, y: 90 }); expect(g2.gap).toBe(160); at(rulerHandles(g2)[0], rulerHandles(g)[0].x, rulerHandles(g)[0].y, 1e-6);
  });
  it('numbers stay within what they may be', () => { const r = make('arc'); expect(setField(r, 'sweep', 900).sweep).toBe(359); expect(setField(r, 'radius', -3).radius).toBe(5); expect(setField(r, 'radius', NaN).radius).toBe(300); expect(setField(make('lines'), 'count', 3.4).count).toBe(3); expect(setField(r, 'turn', 270).turn).toBe(-90); });
  it('a curve takes a point more where its edge is, and gives it back', () => {
    const r = make('curve'); const more = addCurvePoint(r, { x: 300, y: 200 }); expect(more.points.length).toBe(5); near(nearestEdge([r], { x: 300 + more.points[2][0], y: 200 + more.points[2][1] }).d, 0, 0.01); expect(dropCurvePoint(more, 2).points).toEqual(r.points); expect(dropCurvePoint({ ...r, points: r.points.slice(0, 2) }, 0).points.length).toBe(2);
    const moved = dragHandle(r, 'p1', { x: 200, y: 330 }); expect(moved.points[1]).toEqual([-100, 130]);
  });
  it('a curve through points of a circle is nearly that circle', () => { const pts = Array.from({ length: 8 }, (_, i) => [200 * Math.cos(i * Math.PI / 4), 200 * Math.sin(i * Math.PI / 4)]); const r = make('curve', { x: 0, y: 0, closed: true, points: pts }); const [e] = edgesOf(r); for (let i = 0; i < 50; i++) { const p = placeAt(e, e.length * i / 50); near(Math.hypot(p.x, p.y), 200, 0.1); } });
});

describe('marks', () => {
  it('stand 1, 2 or 5 apart by the zoom, every tenth with its number', () => {
    expect([markStep(8), markStep(1), markStep(0.6), markStep(0.1)]).toEqual([1, 10, 10, 100]); const m = marksOf(make('straight', { length: 300 }), { scale: 1 }); expect(m.length).toBe(31); expect(m.filter(x => x.label).map(x => x.label)).toEqual(['0', '100', '200', '300']); at(m[10], 250, 200, 1e-6); expect(m[5].size).toBe(1);
    expect(marksOf(make('straight', { length: 20000 }), { scale: 50 }).length).toBeLessThanOrEqual(1501); const deg = marksOf(make('protractor', { radius: 300 })).filter(x => x.path === 1); expect(deg[0].label).toBe('0°'); expect(deg[deg.length - 1].at).toBe(180);
  });
  it('can be drawn', () => { everyShape().forEach(r => expect(rulerPath(r)).toMatch(/^M[-\d.]+ [-\d.]+L/)); expect(rulerPath(make('circle')).endsWith('Z')).toBe(true); expect(rulerPath(make('straight', { length: 100 }), x => x * 2, y => -y)).toBe('M500.0 -200.0L700.0 -200.0'); });
});

describe('taken from the letter, and kept', () => {
  it('a contour becomes a ruler that lies on it', () => { const r = rulerFromContour(contour); near(nearestEdge([r], { x: 0, y: 150 }).d, 0, 1e-6); near(nearestEdge([r], { x: 200, y: 500 }).d, 0, 1e-6); expect(edgesOf(r)[0].closed).toBe(true); expect(rulerFromContour([])).toBe(null); });
  it('contours of TrueType curves too, also without a point on the line', () => { const r = rulerFromContour([[0, 0], [0, 200], [200, 200], [200, 0]].map(([x, y]) => ({ x, y, on: false }))); near(nearestEdge([r], { x: 0, y: 100 }).d, 0, 1e-6); near(nearestEdge([r], { x: 100, y: 200 }).d, 0, 1e-6); });
  it('a stroke becomes one, open or closed', () => {
    const l = figurePoints({ kind: 'arc', cx: 300, cy: 200, rx: 200, ry: 200, rot: 0, from: 0, sweep: Math.PI }); const r = rulerFromLine(l); expect(edgesOf(r)[0].closed).toBe(false); near(edgeLength(r), 200 * Math.PI, 1.5); l.forEach(p => near(nearestEdge([r], p).d, 0, 0.8));
    const o = rulerFromLine(figurePoints({ kind: 'arc', cx: 300, cy: 200, rx: 200, ry: 200, rot: 0, from: 0, sweep: 2 * Math.PI, closed: true })); expect(edgesOf(o)[0].closed).toBe(true); near(edgeLength(o), 400 * Math.PI, 3); expect(rulerFromLine([{ x: 1, y: 1 }])).toBe(null);
  });
  it('parallels begin where the straight ruler lies', () => { const r = make('straight', { length: 300, turn: 90 }); const p = parallelTo(r, { gap: 80, count: 3 }); const xs = edgesOf(p).map(e => Math.round(placeAt(e, 0).x)); expect(xs).toEqual([300, 380, 460]); expect(parallelTo(make('circle'))).toBe(null); });
  it('comes back from a file as it was, and what is damaged is left out', () => {
    const all = everyShape(); const back = readRulers(JSON.parse(JSON.stringify(all.map(packRuler)))); expect(back.length).toBe(all.length); back.forEach((r, i) => { expect(r.shape).toBe(all[i].shape); near(edgeLength(r), edgeLength(all[i]), 0.5); });
    expect(readRulers([null, 5, {}, { shape: 'toString' }, { shape: 'curve', points: 'no' }, { shape: 'taken', contour: [[1, 2]] }, { shape: 'circle', radius: 'x' }]).map(r => r.radius)).toEqual([250]); expect(readRulers('x')).toEqual([]); const twice = readRulers([{ id: 'a', shape: 'circle' }, { id: 'a', shape: 'circle' }]); expect(twice[0].id).not.toBe(twice[1].id);
    expect(cleanRuler({ shape: 'circle', x: Infinity, turn: 'z', lock: 1, name: '  Bowl  ' })).toMatchObject({ x: 0, turn: 0, lock: true, name: 'Bowl' });
  });
  it('own rulers by name, sized for the font they are laid in', () => {
    const kept = {}; const store = { getItem: k => kept[k] ?? null, setItem: (k, v) => { kept[k] = v; } }; expect(saveOwnRuler(' Bowl ', make('circle', { radius: 500, lock: true }), 2000, store)).toBe(true); expect(saveOwnRuler('bowl', make('circle', { radius: 600 }), 2000, store)).toBe(true);
    const list = listOwnRulers(store); expect(list.length).toBe(1); expect(list[0]).toMatchObject({ name: 'bowl', radius: 300 }); expect(layOwnRuler(list[0], { x: 5, y: 6, upm: 2000 })).toMatchObject({ x: 5, y: 6, radius: 600 }); expect(removeOwnRuler(list[0].id, store)).toEqual([]); expect(saveOwnRuler('  ', make('circle'), 1000, store)).toBe(false); expect(listOwnRulers({ getItem: () => '{' })).toEqual([]);
  });
  it('a new one is sized for the font', () => { expect(newRuler('straight', { upm: 2000 }).length).toBe(1200); expect(newRuler('curve', { upm: 2000 }).points[0]).toEqual([-500, -240]); expect(newRuler('taken')).toBe(null); });
});
