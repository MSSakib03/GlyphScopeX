import { describe, it, expect } from 'vitest';
import { cleanOf, findMade, pencilShape, readyLine, redrawOn, unitFor } from '../src/studio/pencilLine';
import { reverseContour } from '../src/fontlab/engine/outline';
import { at, nearestOnPieces, piecesOf } from '../src/fontlab/engine/curveMath';

const K = 0.5522847498;
const on = (x, y, smooth) => ({ x, y, on: true, ...(smooth ? { smooth: true } : {}) });
const h = (x, y) => ({ x, y, on: false, cubic: true });
const circle = (R = 200, cx = 0, cy = 0) => [
  on(cx, cy + R, true), h(cx + R * K, cy + R), h(cx + R, cy + R * K), on(cx + R, cy, true), h(cx + R, cy - R * K), h(cx + R * K, cy - R),
  on(cx, cy - R, true), h(cx - R * K, cy - R), h(cx - R, cy - R * K), on(cx - R, cy, true), h(cx - R, cy + R * K), h(cx - R * K, cy + R),
].map(p => ({ ...p, x: Math.round(p.x), y: Math.round(p.y) }));
/** A hand that shakes: the same every time. */
const shake = (i, by = 3) => ({ x: Math.sin(i * 12.9898) * by, y: Math.cos(i * 78.233) * by });
/** An S of two half circles, drawn in `n` places, 8 ms apart. */
const shakyS = (n = 160, by = 3) => Array.from({ length: n }, (_, i) => { const u = i / (n - 1); const a = u * 2 * Math.PI; const s = shake(i, by); return u < 0.5 ? { x: 200 * Math.cos(Math.PI / 2 + a * 1) + s.x, y: 200 + 200 * Math.sin(Math.PI / 2 + a) + s.y, t: i * 8 } : { x: -200 * Math.cos(Math.PI / 2 + a) + s.x, y: -200 + 200 * Math.sin(Math.PI / 2 - a) * -1 + s.y, t: i * 8 }; });
const ring = (n = 120, R = 200, by = 2) => Array.from({ length: n }, (_, i) => { const a = (i / n) * 2 * Math.PI; const s = shake(i, by); return { x: R * Math.cos(a) + s.x, y: R * Math.sin(a) + s.y, t: i * 8 }; });
const nodes = (c) => c.filter(p => p.on).length;
const farFrom = (c, raw, closed) => { const ps = piecesOf(c, closed); return Math.max(...raw.map(p => nearestOnPieces(ps, p).d)); };
const area = (c) => { const pts = piecesOf(c).flatMap(s => (s.line ? [s.P[0]] : Array.from({ length: 16 }, (_, k) => at(s.P, k / 16)))); return Math.abs(pts.reduce((a, p, i) => { const q = pts[(i + 1) % pts.length]; return a + p.x * q.y - q.x * p.y; }, 0) / 2); };

describe('the Pencil on the canvas', () => {
  it('reads the slider: Smooth at one end, True to hand at the other, the middle when it was never moved', () => {
    expect(cleanOf({ pencilTrue: 0 })).toBe(1); expect(cleanOf({ pencilTrue: 100 })).toBe(0); expect(cleanOf({})).toBeCloseTo(0.55); expect(cleanOf({ pencilTrue: 400 })).toBe(0);
  });
  it('smooths a finger and a mouse more than a pen, and a slow hand more than a quick one; not at all when that is switched off', () => {
    const quick = ring(60).map((p, i) => ({ ...p, t: i * 4 })); const slow = ring(60).map((p, i) => ({ ...p, t: i * 60 }));
    expect(unitFor(quick, 0.5, 'touch')).toBeGreaterThan(unitFor(quick, 0.5, 'pen')); expect(unitFor(quick, 0.5, 'mouse')).toBeGreaterThan(unitFor(quick, 0.5, 'pen'));
    expect(unitFor(slow, 0.5, 'pen')).toBeGreaterThanOrEqual(unitFor(quick, 0.5, 'pen'));
    expect(unitFor(quick, 0.5, 'touch', false)).toBe(2); expect(unitFor([], 0.5, 'pen')).toBeGreaterThan(1);
  });
  it('fits a shaky S with fewer points the smoother the slider stands, and keeps to the hand the truer it stands', () => {
    const raw = readyLine(shakyS(), 0.5); const smooth = pencilShape(raw, 0.9, { close: 'near', unit: 2 }); const true2 = pencilShape(raw, 0.05, { close: 'near', unit: 2 });
    expect(smooth.closed).toBe(false); expect(true2.closed).toBe(false);
    expect(smooth.nodes).toBeLessThan(true2.nodes); expect(smooth.nodes).toBeLessThanOrEqual(7);
    expect(farFrom(true2.contour, raw, false)).toBeLessThanOrEqual(farFrom(smooth.contour, raw, false) + 0.5);
    expect(farFrom(smooth.contour, raw, false)).toBeLessThan(16);
  });
  it('closes a shape always, and a line only when its ends meet', () => {
    const o = ring(); const gap = o.slice(0, 80);
    expect(pencilShape(o, 0.5, { close: 'always', unit: 2 }).closed).toBe(true); expect(pencilShape(o, 0.5, { close: 'near', unit: 2 }).closed).toBe(true);
    expect(pencilShape(gap, 0.5, { close: 'near', unit: 2 }).closed).toBe(false); expect(pencilShape(gap, 0.5, { close: 'always', unit: 2 }).closed).toBe(true);
    expect(pencilShape([{ x: 0, y: 0 }], 0.5)).toBeNull();
  });
  it('plants a corner where the hand rested in the middle of a round stroke, none where it rested before lifting', () => {
    const n = 90; const arc = Array.from({ length: n }, (_, i) => { const a = (i / (n - 1)) * Math.PI; return { x: 200 * Math.cos(a), y: 200 * Math.sin(a), t: i * 8 }; });
    const rested = arc.flatMap((p, i) => (i === 45 ? Array.from({ length: 50 }, (_, k) => ({ ...p, x: p.x + (k % 2) * 0.2, t: p.t + k * 8 })) : [{ ...p, t: p.t + (i > 45 ? 400 : 0) }]));
    const line = readyLine(rested, 1); const marks = line.filter(p => p.corner); expect(marks).toHaveLength(1); expect(Math.hypot(marks[0].x - arc[45].x, marks[0].y - arc[45].y)).toBeLessThan(3);
    const res = pencilShape(line, 0.6, { close: 'never', unit: 1 }); const k = res.contour.find(p => p.on && Math.hypot(p.x - arc[45].x, p.y - arc[45].y) < 3);
    expect(k).toBeTruthy(); expect(k.smooth).toBeUndefined(); expect(res.corners).toBeGreaterThanOrEqual(1);
    const none = pencilShape(readyLine(arc, 1), 0.6, { close: 'never', unit: 1 }); expect(none.contour.filter(p => p.on && !p.smooth && Math.hypot(p.x - arc[45].x, p.y - arc[45].y) < 3)).toHaveLength(0);
    expect(readyLine(rested, 1, { pause: false }).some(p => p.corner)).toBe(false);
    const atEnd = [...arc, ...Array.from({ length: 50 }, (_, k) => ({ ...arc[n - 1], t: arc[n - 1].t + (k + 1) * 8 }))]; expect(readyLine(atEnd, 1).filter(p => p.corner)).toHaveLength(0);
  });
  it('keeps a stretch drawn with Shift straight between two corners', () => {
    const wave = Array.from({ length: 40 }, (_, i) => ({ x: i * 5, y: 30 * Math.sin(i / 6), t: i * 8 })); const a = { ...wave[39], corner: true }; const b = { x: 500, y: 200, t: 700, corner: true };
    const tail = Array.from({ length: 40 }, (_, i) => ({ x: 500 + i * 5, y: 200 + 30 * Math.sin(i / 6), t: 710 + i * 8 }));
    const raw = readyLine([...wave.slice(0, 39), a, b, ...tail], 1); const res = pencilShape(raw, 0.5, { close: 'never', unit: 1 });
    const i = res.contour.findIndex(p => p.on && p.x === Math.round(a.x) && p.y === Math.round(a.y)); expect(i).toBeGreaterThanOrEqual(0);
    expect(res.contour[i + 1]).toMatchObject({ x: 500, y: 200, on: true }); expect(res.contour[i].smooth).toBeUndefined();
  });
  it('redraws a piece of an outline when the line begins and ends on it; elsewhere it does not', () => {
    const c = circle(); const bulge = Array.from({ length: 40 }, (_, i) => { const a = Math.PI / 2 - (i / 39) * (Math.PI / 2); const r = 200 + 80 * Math.sin((i / 39) * Math.PI); return { x: r * Math.cos(a), y: r * Math.sin(a) }; });
    const res = redrawOn([circle(100, 900, 0), c], bulge, { reach: 14, unit: 1 }); expect(res).not.toBeNull(); expect(res.ci).toBe(1);
    expect(area(res.contours[1])).toBeGreaterThan(area(c) + 5000); expect(res.contours[0]).toHaveLength(12);
    expect(res.contours[1].includes(c[6])).toBe(true); // (the far side keeps its very points)
    expect(redrawOn([c], bulge.map(p => ({ x: p.x + 600, y: p.y })), { reach: 14, unit: 1 })).toBeNull();
    expect(redrawOn([c], bulge, { reach: 14, unit: 1, set: new Set([5]) })).toBeNull();
    expect(redrawOn([c], bulge.slice(0, 2), { reach: 14 })).toBeNull();
  });
  it('finds the last shape again in the letter: as it was made, as an equal copy, or turned round as a hole', () => {
    const made = circle(); const copy = made.map(p => ({ ...p }));
    expect(findMade([circle(50), made], made)).toEqual({ at: 1, turned: false }); expect(findMade([copy], made)).toEqual({ at: 0, turned: false });
    expect(findMade([reverseContour(copy)], made)).toEqual({ at: 0, turned: true }); expect(findMade([circle(50)], made).at).toBe(-1); expect(findMade([made], null).at).toBe(-1);
  });
});
