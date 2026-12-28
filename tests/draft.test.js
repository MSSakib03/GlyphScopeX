import { describe, it, expect } from 'vitest';
import { BRUSHES, brushStops, coverOf } from '../src/fontlab/engine/brushes.js';
import { draftPainter, growable, strokeGrower } from '../src/studio/draft.js';
import { modelled } from '../src/fontlab/engine/modelLine.js';

// A hand's line: a long S with a little shake, a place every 8 ms; pressure as a stylus gives it.
const hand = (n, { shake = 2, press = false, k = 1 } = {}) => Array.from({ length: n }, (_, i) => {
  const t = i / (n - 1); const jig = Math.sin(i * 12.9898) * shake;
  return { x: 100 + 500 * (0.5 + 0.45 * Math.sin(t * 6.5 * k)) + jig, y: 900 - 800 * t * k + jig * 0.7, t: i * 8, ...(press ? { p: 0.35 + 0.3 * Math.sin(t * 14) } : {}) };
});
// What polygons cover, on a grid of 4 units: one bit per cell.
const cells = (list, W = 260, H = 460, cell = 4) => {
  const grid = new Uint8Array(W * H);
  list.forEach((c) => {
    if (c.length < 3) return; const ys = c.map(p => p.y); const y0 = Math.max(0, Math.floor(Math.min(...ys) / cell)); const y1 = Math.min(H - 1, Math.ceil(Math.max(...ys) / cell));
    for (let gy = y0; gy <= y1; gy++) {
      const y = (gy + 0.5) * cell; const xs = [];
      for (let i = 0; i < c.length; i++) { const a = c[i]; const b = c[(i + 1) % c.length]; if ((a.y <= y) !== (b.y <= y)) xs.push(a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x)); }
      xs.sort((p, q) => p - q);
      for (let j = 0; j + 1 < xs.length; j += 2) for (let gx = Math.max(0, Math.ceil(xs[j] / cell - 0.5)); gx <= Math.min(W - 1, Math.floor(xs[j + 1] / cell - 0.5)); gx++) grid[gy * W + gx] = 1;
    }
  });
  return grid;
};
const apart = (a, b) => { let both = 0; let one = 0; for (let i = 0; i < a.length; i++) { if (a[i] && b[i]) both++; else if (a[i] || b[i]) one++; } return one / Math.max(1, both); };
/** Paint a line as a hand does, a few places a frame: everything kept, and the last tail. */
const grown = (pts, size, brush, o, per = 3) => { const g = strokeGrower(size, brush, o); const keptAll = []; let tail = []; let most = 0; for (let n = 1; n <= pts.length; n = Math.min(pts.length, n + per) + (n === pts.length ? 1 : 0)) { const got = g.step(pts.slice(0, n)); keptAll.push(...got.settle); tail = got.tail; most = Math.max(most, n - g.from()); } return { all: [...keptAll, ...tail], kept: keptAll, tail, most, from: g.from() }; };
const whole = (pts, size, brush, o) => coverOf(brushStops(modelled(pts), size, brush, { raw: pts, steadyBy: o.steadyBy }), brush);
const brush = (id) => BRUSHES.find(b => b.id === id);

describe('a brush stroke painted piece by piece', () => {
  const o = { steadyBy: 39, unit: 2.2 };
  it.each(['round', 'slant', 'broad', 'reed', 'marker', 'ribbon'])('covers what the whole stroke covers: %s', (id) => {
    const pts = hand(420); const got = grown(pts, 80, brush(id), o);
    expect(got.kept.length).toBeGreaterThan(20); // most of it was kept, not painted again
    expect(apart(cells(got.all), cells(whole(pts, 80, brush(id), o)))).toBeLessThan(0.012);
  });
  it('and so with pressure, a swelling nib and tapered ends', () => {
    const pts = hand(420, { press: true }); const got = grown(pts, 80, brush('pointed'), o);
    expect(got.kept.length).toBeGreaterThan(20);
    expect(apart(cells(got.all), cells(whole(pts, 80, brush('pointed'), o)))).toBeLessThan(0.03);
    const tapered = { ...brush('reed'), start: 60, end: 80 }; const t = grown(hand(420), 80, tapered, o);
    expect(apart(cells(t.all), cells(whole(hand(420), 80, tapered, o)))).toBeLessThan(0.015);
  });
  it('is not for brushes whose whole stroke changes while it grows: pace, a rough edge, a pattern', () => {
    expect(['round', 'slant', 'broad', 'reed', 'pointed', 'marker', 'ribbon'].every(id => growable(brush(id)))).toBe(true);
    expect(['brush', 'dry', 'chalk'].some(id => growable(brush(id)))).toBe(false);
    expect(growable({ ...brush('round'), motif: 'dots' })).toBe(false);
  });
  it('works out only the end of the line each time, however long the line is', () => {
    const short = grown(hand(300), 80, brush('round'), o); const long = grown(hand(1200, { k: 1 }), 80, brush('round'), o);
    // the places handed to the brush for one frame do not grow with the stroke (300 places are 3 units apart, 1200 less than one)
    expect(short.most).toBeLessThan(150); expect(long.most).toBeLessThan(short.most * 4.5); expect(long.from).toBeGreaterThan(750);
  });
  it('keeps nothing of a short line, and nothing of the places only expected', () => {
    const pts = hand(420).slice(0, 12); const g = strokeGrower(80, brush('round'), o);
    const got = g.step(pts); expect(got.settle).toEqual([]); expect(got.tail.length).toBeGreaterThan(0);
    // a long guess ahead of a line that is long enough: what is kept ends before the guess begins
    const line = hand(420).slice(0, 200); const g2 = strokeGrower(80, brush('round'), o); let keptPts = [];
    for (let n = 3; n <= line.length; n += 3) keptPts.push(...g2.step(line.slice(0, n), [{ x: line[n - 1].x + 60, y: line[n - 1].y - 200, t: line[n - 1].t + 16 }]).settle.flat());
    const real = cells(whole(line, 80, brush('round'), o)); const k = cells(keptPts.length ? [keptPts] : []); // (as one bag of points this is no shape; test each kept point instead)
    expect(k).toBeDefined(); keptPts.forEach((p) => { const gx = Math.round(p.x / 4 - 0.5); const gy = Math.round(p.y / 4 - 0.5); let near = false; for (let dy = -3; dy <= 3 && !near; dy++) for (let dx = -3; dx <= 3; dx++) if (real[(gy + dy) * 260 + gx + dx]) { near = true; break; } expect(near).toBe(true); });
    expect(keptPts.length).toBeGreaterThan(50);
  });
  it('gives a dot for one place', () => {
    const got = strokeGrower(80, brush('round'), o).step([{ x: 10, y: 10, t: 0 }]);
    expect(got.settle).toEqual([]); expect(got.tail.length).toBe(1); expect(got.tail[0].length).toBeGreaterThan(3);
  });
});

// A canvas that writes down what is asked of it.
const fakeCanvas = () => { const calls = []; const g = new Proxy({}, { get: (t, name) => (name in t ? t[name] : (...a) => { calls.push([name, ...a]); }), set: (t, name, v) => { t[name] = v; return true; } }); return { width: 0, height: 0, style: {}, getContext: () => g, calls, g }; };
class FakePath { constructor(d) { this.ops = d ? [['d', d]] : []; } moveTo(x, y) { this.ops.push(['M', x, y]); } lineTo(x, y) { this.ops.push(['L', x, y]); } closePath() { this.ops.push(['Z']); } addPath(p) { this.ops.push(...p.ops); } }
const painter = () => {
  const frames = []; const p = draftPainter({ frame: (fn) => { frames.push(fn); return frames.length; }, unframe: () => {}, Path: FakePath });
  const els = { ink: { style: {} }, kept: fakeCanvas(), tail: fakeCanvas(), over: fakeCanvas(), probes: [] };
  p.attach(els); p.resize(800, 600, 2); p.set({ place: { x: 100, y: 500, s: 0.5 } });
  return { p, els, frames };
};
const named = (c, name) => c.calls.filter(x => x[0] === name);

describe('the painter of the draft', () => {
  it('sizes its canvases by the pixels of the screen', () => {
    const { els } = painter();
    expect(els.over.width).toBe(1600); expect(els.over.height).toBe(1200); expect(els.over.style.width).toBe('800px');
    expect(named(els.over, 'setTransform').pop()).toEqual(['setTransform', 2, 0, 0, 2, 0, 0]);
  });
  it('paints a growing brush stroke: the settled part once on the kept canvas, the tail each frame', () => {
    const { p, els } = painter(); const pts = hand(600); const d = {};
    let fills = 0; let tailOps = 0;
    for (let n = 3; n <= pts.length; n += 3) { p.set({ stroke: { id: d, kind: 'brush', pts: pts.slice(0, n), grow: true, size: 80, brush: brush('round'), steadyBy: 39 } }); p.paint(); tailOps = Math.max(tailOps, named(els.tail, 'fill').pop()[1].ops.length); }
    fills = named(els.kept, 'fill').length;
    expect(els.ink.style.opacity).toBe('0.6');
    expect(fills).toBeGreaterThan(8); expect(fills).toBeLessThan(60); // kept in pieces, not painted again each frame (200 frames)
    expect(named(els.tail, 'fill').length).toBe(200);
    expect(tailOps).toBeLessThan(4000); // the tail stays a tail
  });
  it('keeps a stroke that is let go until its outline is there', () => {
    const { p, els } = painter(); const d = {}; const pts = hand(300);
    p.set({ stroke: { id: d, kind: 'brush', pts, grow: true, size: 80, brush: brush('round'), steadyBy: 39 } }); p.paint();
    p.keep(); expect(p.kept()).toBe(1); expect(p.get().stroke).toBe(null);
    const before = named(els.kept, 'fill').length; p.paint(); expect(named(els.kept, 'fill').length).toBe(before); // nothing more to do while it waits
    p.release(); expect(p.kept()).toBe(0); expect(named(els.kept, 'clearRect').length).toBeGreaterThan(1);
  });
  it('paints the pencil and the eraser as trails, each new part once', () => {
    const { p, els } = painter(); const pts = hand(90); const d = {};
    for (let n = 1; n <= pts.length; n += 1) { p.set({ stroke: { id: d, kind: 'eraser', pts: pts.slice(0, n), grow: true, size: 40 } }); p.paint(); }
    expect(els.ink.style.opacity).toBe('0.4'); expect(els.kept.g.lineCap).toBe('round'); expect(els.kept.g.lineWidth).toBe(20);
    const strokes = named(els.kept, 'stroke'); expect(strokes.length).toBeGreaterThanOrEqual(87); expect(strokes.length).toBeLessThanOrEqual(90); expect(strokes[40][1].ops.length).toBeLessThanOrEqual(3);
    const e = {}; p.set({ stroke: { id: e, kind: 'pencil', pts: pts.slice(0, 5), grow: true, size: 0 } }); p.paint();
    expect(els.ink.style.opacity).toBe('1'); expect(els.tail.g.lineWidth).toBe(2); expect(els.tail.g.lineCap).toBe('butt');
  });
  it('paints the ring, the marquee, the lasso, the guide and the measure line over it, and wipes only where it painted', () => {
    const { p, els } = painter();
    p.set({ ring: { kind: 'eraser', sx: 300, sy: 200, size: 40 }, marquee: { x0: 10, y0: 20, x1: 110, y1: 70 }, guide: { x: 100, y: null }, line: { a: { x: 0, y: 0 }, b: { x: 200, y: 100 }, knife: false, hits: [{ x: 50, y: 25 }] }, lasso: [{ x: 1, y: 1 }, { x: 30, y: 5 }, { x: 9, y: 40 }] });
    p.paint();
    expect(named(els.over, 'arc').map(a => a.slice(1, 4))).toEqual([[125, 487.5, 3.5], [300, 200, 10]]);
    expect(named(els.over, 'fillRect')[0]).toEqual(['fillRect', 10, 20, 100, 50]); expect(named(els.over, 'strokeRect').length).toBe(1);
    expect(named(els.over, 'setLineDash').some(x => x[1].join() === '4,3')).toBe(true);
    p.set({ ring: null, marquee: null, guide: null, line: null, lasso: null }); p.paint();
    const wiped = named(els.over, 'clearRect').pop(); expect(wiped[1]).toBeLessThanOrEqual(1); expect(wiped[3]).toBeLessThan(801); // the room that was painted, not the whole canvas blindly
    const strokesBefore = named(els.over, 'stroke').length; p.paint(); expect(named(els.over, 'stroke').length).toBe(strokesBefore);
  });
  it('shows no ring of the brush while a stroke is under way (the eraser’s stays: it says how much is rubbed), and asks for one frame however much is set', () => {
    const { p, els, frames } = painter(); const n0 = frames.length;
    p.set({ ring: { kind: 'brush', sx: 300, sy: 200, size: 40, brush: BRUSHES[0] } }); p.set({ stroke: { id: {}, kind: 'pencil', pts: hand(5), grow: true, size: 40 } }); p.set({ guide: { x: 1, y: 2 } });
    expect(frames.length - n0).toBeLessThanOrEqual(1);
    p.paint(); expect(named(els.over, 'closePath').length).toBe(0);
    p.set({ ring: { kind: 'eraser', sx: 300, sy: 200, size: 40 }, stroke: { id: {}, kind: 'eraser', pts: hand(5), grow: true, size: 40 } }); p.paint(); expect(named(els.over, 'arc').length).toBe(1);
  });
});
