import { describe, it, expect, beforeAll } from 'vitest';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { asLines } from '../src/fontlab/engine/outline.js';
import { BRUSH_SET, brushById, brushPreview, brushStops, coverOf, growthOf, paintStroke, strokeCover, tipRing } from '../src/fontlab/engine/brushes.js';
import { draftPainter, growable, strokeGrower } from '../src/studio/draft.js';

// The stroke in progress for brushes of engine 2 (`version: 2`): what is shown while the hand
// moves must be what the engine then makes of the line.

// A hand's line: a long S with a little shake, a place every 8 ms.
const hand = (n, { shake = 2, press = false } = {}) => Array.from({ length: n }, (_, i) => {
  const t = i / (n - 1); const jig = Math.sin(i * 12.9898) * shake;
  return { x: 100 + 500 * (0.5 + 0.45 * Math.sin(t * 6.5)) + jig, y: 900 - 800 * t + jig * 0.7, t: i * 8, ...(press ? { p: 0.35 + 0.3 * Math.sin(t * 14) } : {}) };
});
// What polygons cover under a non-zero fill, on a grid of 4 units: one bit per cell.
const cells = (list, W = 260, H = 460, cell = 4) => {
  const grid = new Uint8Array(W * H); const rows = Array.from({ length: H }, () => []);
  list.forEach((c) => {
    for (let i = 0; i < c.length; i++) {
      const a = c[i]; const b = c[(i + 1) % c.length]; if (a.y === b.y) continue; const lo = Math.min(a.y, b.y); const hi = Math.max(a.y, b.y);
      for (let gy = Math.max(0, Math.ceil(lo / cell - 0.5)); gy < H && (gy + 0.5) * cell < hi; gy++) { const y = (gy + 0.5) * cell; rows[gy].push([a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x), b.y > a.y ? 1 : -1]); }
    }
  });
  rows.forEach((xs, gy) => { xs.sort((p, q) => p[0] - q[0]); let w = 0; for (let j = 0; j + 1 < xs.length; j++) { w += xs[j][1]; if (!w) continue; for (let gx = Math.max(0, Math.ceil(xs[j][0] / cell - 0.5)); gx <= Math.min(W - 1, Math.floor(xs[j + 1][0] / cell - 0.5)); gx++) grid[gy * W + gx] = 1; } });
  return grid;
};
const count = (g) => g.reduce((s, v) => s + v, 0);
const apart = (a, b) => { let both = 0; let one = 0; for (let i = 0; i < a.length; i++) { if (a[i] && b[i]) both++; else if (a[i] || b[i]) one++; } return one / Math.max(1, both); };
const sound = (list) => list.every(c => c.every(p => Number.isFinite(p.x) && Number.isFinite(p.y)));
/** Paint a line as a hand does, a few places a frame: everything kept, and the last tail. */
const grown = (pts, size, brush, o, per = 3) => { const g = strokeGrower(size, brush, o); const kept = []; let tail = []; let most = 0; for (let n = 1; n <= pts.length; n = Math.min(pts.length, n + per) + (n === pts.length ? 1 : 0)) { const got = g.step(pts.slice(0, n)); kept.push(...got.settle); tail = got.tail; most = Math.max(most, n - g.from()); } return { all: [...kept, ...tail], kept, tail, most, from: g.from() }; };
const o = { steadyBy: 39, unit: 2.2 };
/** The outline the engine makes of the line, as polygons. */
const made = (pts, brush, size = 80) => paintStroke(pts, size, brush, { raw: pts, steadyBy: o.steadyBy }).map(c => asLines(c));

describe('the stroke in progress, for brushes of engine 2', () => {
  beforeAll(() => loadPathOps());
  const pieced = BRUSH_SET.filter(b => growable(b)).map(b => b.id); const whole = BRUSH_SET.filter(b => !growable(b)).map(b => b.id);

  it('knows which brushes can be painted piece by piece', () => {
    expect(pieced).toEqual(expect.arrayContaining(['bangla-reed', 'deva-reed', 'slant', 'reed', 'broad', 'italic', 'round', 'marker', 'ribbon', 'scroll', 'technical', 'ball']));
    // the pace of the whole stroke, its share done, a rough edge, hairs, a broken or a hollow line: painted whole each frame
    expect(whole).toEqual(expect.arrayContaining(['nastaliq', 'brush', 'dry', 'ruling', 'chalk', 'crayon', 'charcoal', 'tube', 'dotted', 'dashed', 'stitches', 'pointed']));
    expect(pieced.length).toBeGreaterThan(20);
  });

  it.each(pieced)('piece by piece %s covers what the engine then paints', (id) => {
    const b = brushById(id); const pts = hand(420, { press: true }); const got = grown(pts, 80, b, o);
    expect(sound(got.all)).toBe(true);
    expect(got.kept.length).toBeGreaterThan(20); // most of it was kept, not painted again
    const shown = cells(got.all); const ink = cells(made(pts, b));
    expect(count(ink)).toBeGreaterThan(200);
    expect(apart(shown, ink)).toBeLessThan(0.04);
    expect(Math.abs(count(shown) / count(ink) - 1)).toBeLessThan(0.03); // the area, within a few percent
    // and what all the pieces at once cover
    expect(apart(shown, cells(coverOf(brushStops(pts, 80, b, { raw: pts, steadyBy: o.steadyBy }), b)))).toBeLessThan(0.02);
  });

  it.each(whole)('painted whole %s is the outline the engine makes', (id) => {
    const b = brushById(id); const pts = hand(420, { press: true }); const shown = strokeCover(pts, 80, b, { raw: pts, steadyBy: o.steadyBy });
    expect(shown.length).toBeGreaterThan(0); expect(sound(shown)).toBe(true);
    const a = cells(shown); const ink = cells(made(pts, b));
    expect(apart(a, ink)).toBeLessThan(0.03); expect(Math.abs(count(a) / count(ink) - 1)).toBeLessThan(0.02);
  });

  it('works out only the end of the line each time, however long the line is', () => {
    const b = brushById('bangla-reed'); const short = grown(hand(300), 80, b, o); const long = grown(hand(1200), 80, b, o);
    expect(short.most).toBeLessThan(170); expect(long.most).toBeLessThan(short.most * 4.5); expect(long.from).toBeGreaterThan(1000);
  });

  it('shows ends that are cut square as cut, and a ball as a ball', () => {
    const down = Array.from({ length: 31 }, (_, i) => ({ x: 300, y: 700 - i * 20, t: i * 9 }));
    const top = (id) => Math.max(...strokeCover(down, 80, brushById(id)).flat().map(p => p.y)); const pieceTop = (id) => Math.max(...grown(down, 80, brushById(id), { steadyBy: 0, unit: 2 }).all.flat().map(p => p.y));
    expect(top('round')).toBeCloseTo(740, 0); expect(pieceTop('round')).toBeCloseTo(740, 0);
    expect(top('technical')).toBeCloseTo(700, 0); expect(pieceTop('technical')).toBeCloseTo(700, 0);
    expect(pieceTop('ball')).toBeGreaterThan(760);
  });

  it('gives no path with a number that is none, for any brush, any length of line', () => {
    BRUSH_SET.forEach((b) => [1, 2, 5, 40, 200].forEach((n) => {
      const pts = hand(420).slice(0, n); const d = brushPreview(pts, 60, b, { raw: pts, steadyBy: 20 });
      expect(d, `${b.id} ${n}`).not.toMatch(/NaN|Infinity|undefined/); expect(d, `${b.id} ${n}`).toMatch(/^M.*Z$/);
      if (growable(b)) expect(sound(grown(pts, 60, b, o).all), `${b.id} ${n}`).toBe(true);
    }));
  });

  it('shows the nib itself at the pointer: one polygon for each tine, turned to the pen angle', () => {
    BRUSH_SET.forEach((b) => { const tips = tipRing(b, 80, 30); expect(tips.length, b.id).toBe(b.nib.tines); expect(sound(tips), b.id).toBe(true); tips.forEach(t => expect(t.length, b.id).toBeGreaterThan(3)); });
    // the Bangla reed pen at 135°: its long side runs from the lower right to the upper left
    const tip = tipRing(brushById('bangla-reed'), 100)[0]; const far = tip.reduce((m, p) => (Math.hypot(p.x, p.y) > Math.hypot(m.x, m.y) ? p : m));
    expect(Math.hypot(far.x, far.y)).toBeGreaterThan(49); expect(far.x * far.y).toBeLessThan(0); expect(Math.abs(Math.abs(far.x) - Math.abs(far.y))).toBeLessThan(8);
    // a pointed pen shows its full nib, not the hairline it begins with
    const dot = tipRing(brushById('pointed'), 80)[0]; expect(Math.max(...dot.map(p => p.x)) - Math.min(...dot.map(p => p.x))).toBeGreaterThan(70);
  });

  it('knows how far back the end of a stroke still changes', () => {
    const g = growthOf(brushById('thuluth'), 100); expect(g.pieces).toBe(true); expect(g.outL).toBeCloseTo(140, 5); expect(g.inL).toBe(0); expect(g.later.ends.entry.kind).toBe('nib');
    expect(growthOf(brushById('fountain'), 100).reach).toBeCloseTo(75, 5); // pressure is evened out over three quarters of the size
  });
});

// A canvas that writes down what is asked of it.
const fakeCanvas = () => { const calls = []; const g = new Proxy({}, { get: (t, name) => (name in t ? t[name] : (...a) => { calls.push([name, ...a]); }), set: (t, name, v) => { t[name] = v; return true; } }); return { width: 0, height: 0, style: {}, getContext: () => g, calls, g }; };
class FakePath { constructor(d) { this.ops = d ? [['d', d]] : []; } moveTo(x, y) { this.ops.push(['M', x, y]); } lineTo(x, y) { this.ops.push(['L', x, y]); } closePath() { this.ops.push(['Z']); } addPath(p) { this.ops.push(...p.ops); } }
const painter = () => {
  const p = draftPainter({ frame: () => 1, unframe: () => {}, Path: FakePath });
  const els = { ink: { style: {} }, kept: fakeCanvas(), tail: fakeCanvas(), over: fakeCanvas(), probes: [] };
  p.attach(els); p.resize(800, 600, 2); p.set({ place: { x: 100, y: 500, s: 0.5 } });
  return { p, els };
};
const named = (c, name) => c.calls.filter(x => x[0] === name);
const numbers = (path) => path.ops.flatMap(op => op.slice(1)).every(v => Number.isFinite(v));

describe('the painter of the draft, with brushes of engine 2', () => {
  it('keeps the settled part of a reed pen stroke and paints only its tail each frame', () => {
    const { p, els } = painter(); const pts = hand(600); const d = {}; let tailOps = 0; let ok = true;
    for (let n = 3; n <= pts.length; n += 3) { p.set({ stroke: { id: d, kind: 'brush', pts: pts.slice(0, n), grow: true, size: 80, brush: brushById('bangla-reed'), steadyBy: 39 } }); p.paint(); const path = named(els.tail, 'fill').pop()[1]; tailOps = Math.max(tailOps, path.ops.length); ok = ok && numbers(path); }
    const fills = named(els.kept, 'fill'); expect(ok).toBe(true); expect(fills.every(f => numbers(f[1]))).toBe(true);
    expect(fills.length).toBeGreaterThan(8); expect(fills.length).toBeLessThan(60); expect(named(els.tail, 'fill').length).toBe(200); expect(tailOps).toBeLessThan(4000);
  });
  it('paints a brush that cannot grow by pieces whole, as its outline', () => {
    const { p, els } = painter(); const pts = hand(200);
    p.set({ stroke: { id: {}, kind: 'brush', pts, grow: true, size: 80, brush: brushById('tube'), steadyBy: 39 } }); p.paint();
    const path = named(els.tail, 'fill').pop()[1]; expect(numbers(path)).toBe(true); expect(named(els.kept, 'fill').length).toBe(0);
    expect(path.ops.filter(op => op[0] === 'M').length).toBe(2); // the tube's outside and its inside
  });
  it('rings the pointer with the nib: both edges of a scroll nib', () => {
    const { p, els } = painter(); p.set({ ring: { kind: 'brush', sx: 300, sy: 200, size: 80, brush: brushById('scroll') } }); p.paint();
    expect(named(els.over, 'closePath').length).toBe(2); expect(named(els.over, 'lineTo').every(c => Number.isFinite(c[1]) && Number.isFinite(c[2]))).toBe(true); expect(named(els.over, 'stroke').length).toBe(1);
  });
});
