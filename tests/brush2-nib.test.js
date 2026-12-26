import { describe, it, expect } from 'vitest';
import { cleanNib, edgeAngle, hullOf, nibShape, nibThickness, reachOf, supportOf, tineShapes } from '../src/fontlab/engine/nib.js';
import { nibDot, nibRing, paintNib } from '../src/fontlab/engine/strokeOutline.js';
import { brushById, cleanRecord, readBrush } from '../src/fontlab/engine/brushSet.js';
import { asLines, signedArea } from '../src/fontlab/engine/outline.js';
import { stem, bar } from './brush2-lines.js';

// The nib: how thick it writes in each direction, and that a stroke comes out that thick.

const flat = (angle, more = {}) => cleanNib({ shape: 'rect', thinness: 10 / 120, round: 0, angle, ...more });
/** How wide the painted shape is across a level (or an upright) line through it. */
const across = (contours, at, level = true) => {
  const xs = [];
  contours.forEach((c) => { const l = asLines(c); l.forEach((a, i) => { const b = l[(i + 1) % l.length]; const [u0, u1, v0, v1] = level ? [a.y, b.y, a.x, b.x] : [a.x, b.x, a.y, b.y]; if ((u0 - at) * (u1 - at) < 0) xs.push(v0 + ((at - u0) / (u1 - u0)) * (v1 - v0)); }); });
  return Math.max(...xs) - Math.min(...xs);
};
const own = (nib, more = {}) => readBrush(cleanRecord({ id: 't', nib, least: 0, ...more }));
const painted = (line, size, rec) => paintNib(line, size, rec, { raw: line }).parts.flatMap(p => p.contours || []);

describe('the nib', () => {
  it('writes W·|sin(direction − angle)| + h·|cos(direction − angle)| thick when it is a flat edge', () => {
    // the table of the design: an edge of 120 by 10
    expect(nibThickness(flat(45), 90) * 120).toBeCloseTo(91.9, 1);
    expect(nibThickness(flat(45), 0) * 120).toBeCloseTo(91.9, 1);
    expect(nibThickness(flat(35), 90) * 120).toBeCloseTo(104.0, 1);
    expect(nibThickness(flat(35), 0) * 120).toBeCloseTo(77.0, 1);
    // along its own edge it leaves only its thickness, across it the whole edge
    expect(nibThickness(flat(0), 0) * 120).toBeCloseTo(10, 5);
    expect(nibThickness(flat(0), 90) * 120).toBeCloseTo(120, 5);
    for (const a of [0, 20, 45, 110, 135, 170]) for (const d of [0, 30, 90, 150]) {
      const t = ((d - a) * Math.PI) / 180;
      expect(nibThickness(flat(a), d) * 120).toBeCloseTo(120 * Math.abs(Math.sin(t)) + 10 * Math.abs(Math.cos(t)), 5);
    }
  });

  it('writes √(W²sin² + h²cos²) thick when it is an oval', () => {
    const oval = cleanNib({ shape: 'ellipse', thinness: 0.4, angle: 30 });
    for (const d of [0, 30, 75, 120, 165]) { const t = ((d - 30) * Math.PI) / 180; expect(nibThickness(oval, d)).toBeCloseTo(Math.hypot(Math.sin(t), 0.4 * Math.cos(t)), 5); }
    expect(nibThickness(cleanNib({ shape: 'ellipse', thinness: 1 }), 37)).toBeCloseTo(1, 6);
  });

  it('paints a stem and a bar as thick as the table says', () => {
    for (const angle of [45, 35, 135, 0, 90]) {
      const nib = flat(angle); const rec = own(nib);
      // (points sit on whole units: each edge may be half a unit off)
      expect(Math.abs(across(painted(stem, 120, rec), 400.3) - nibThickness(nib, 90) * 120)).toBeLessThan(1.05);
      expect(Math.abs(across(painted(bar, 120, rec), 400.3, false) - nibThickness(nib, 0) * 120)).toBeLessThan(1.05);
    }
    const oval = cleanNib({ shape: 'ellipse', thinness: 0.5, angle: 30 }); const rec = own(oval);
    expect(Math.abs(across(painted(stem, 100, rec), 400.3) - nibThickness(oval, 90) * 100)).toBeLessThan(1.3);
    expect(Math.abs(across(painted(bar, 100, rec), 400.3, false) - nibThickness(oval, 0) * 100)).toBeLessThan(1.3);
  });

  it('holds the Bangla and the Devanagari reed at 135°, the reverse of a Latin pen, and lets the angle be turned', () => {
    const bangla = brushById('bangla-reed'); const deva = brushById('deva-reed'); const latin = brushById('broad');
    expect(bangla.nib.angle).toBe(135); expect(deva.nib.angle).toBe(135);
    // at 135° a stroke from upper left to lower right is the thin one, the one from lower left to upper right the thick one
    expect(nibThickness(bangla.nib, 135)).toBeLessThan(0.15);
    expect(nibThickness(bangla.nib, 45)).toBeGreaterThan(0.95);
    expect(nibThickness(latin.nib, latin.nib.angle)).toBeLessThan(0.2);
    // stem and headline come out alike
    expect(nibThickness(bangla.nib, 90)).toBeCloseTo(nibThickness(bangla.nib, 0), 5);
    // the angle is a setting like any other
    const turned = cleanRecord({ ...bangla, nib: { ...bangla.nib, angle: 120 } });
    expect(turned.nib.angle).toBe(120);
    expect(nibThickness(turned.nib, 90)).toBeLessThan(nibThickness(turned.nib, 0));
  });

  it('keeps an angle between 0° and 180°, an edge having no front and back', () => {
    expect(edgeAngle(190)).toBe(10); expect(edgeAngle(-45)).toBe(135); expect(edgeAngle(180)).toBe(0); expect(edgeAngle('x')).toBe(0);
    expect(cleanNib({ shape: 'rect', angle: 315 }).angle).toBe(135);
    expect(cleanNib(null).shape).toBe('ellipse');
    expect(cleanNib({ shape: 'star' }).shape).toBe('ellipse');
    const n = cleanNib({ shape: 'rect', thinness: 9, round: -3, tines: 40 }); expect(n.thinness).toBeLessThanOrEqual(1); expect(n.round).toBeGreaterThanOrEqual(0); expect(n.tines).toBeLessThanOrEqual(8);
  });

  it('gives the farthest point of its shape in any direction', () => {
    const s = nibShape(flat(0));
    expect(reachOf(s, 1, 0)).toBeCloseTo(1, 6); expect(reachOf(s, 0, 1)).toBeCloseTo(10 / 120, 6);
    const [x, y] = supportOf(s, 1, 1); expect(x).toBeCloseTo(1, 6); expect(y).toBeCloseTo(10 / 120, 6);
    const round = nibShape(cleanNib({ shape: 'ellipse', thinness: 1 }));
    for (const a of [0, 1, 2.5, 4]) expect(reachOf(round, Math.cos(a), Math.sin(a))).toBeCloseTo(1, 6);
    expect(hullOf([{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 4 }, { x: 0, y: 4 }, { x: 2, y: 2 }, { x: 1, y: 3 }])).toHaveLength(4);
  });

  it('splits into tines that lie side by side along the edge', () => {
    const three = tineShapes(cleanNib({ shape: 'rect', thinness: 0.1, round: 0, tines: 3, gap: 0.5 }));
    expect(three).toHaveLength(3);
    const ring = nibRing(readBrush(brushById('music')), 100);
    expect(ring).toHaveLength(3);
    ring.forEach(poly => poly.forEach((p) => { expect(Number.isFinite(p.x)).toBe(true); expect(Number.isFinite(p.y)).toBe(true); }));
    // no two tines lie on each other
    const mids = ring.map(poly => ({ x: poly.reduce((s, p) => s + p.x, 0) / poly.length, y: poly.reduce((s, p) => s + p.y, 0) / poly.length }));
    expect(Math.hypot(mids[0].x - mids[1].x, mids[0].y - mids[1].y)).toBeGreaterThan(10);
    expect(Math.hypot(mids[1].x - mids[2].x, mids[1].y - mids[2].y)).toBeGreaterThan(10);
  });

  it('leaves a rhombus as its dot when it is a reed, a round dot when it is round', () => {
    const dot = nibDot(readBrush(brushById('bangla-reed')), 80);
    expect(dot).toHaveLength(1); expect(dot[0]).toHaveLength(4);
    expect(dot[0].every(p => p.on)).toBe(true);
    // four equal sides, as long as the nib is wide
    const sides = dot[0].map((p, i) => Math.hypot(p.x - dot[0][(i + 1) % 4].x, p.y - dot[0][(i + 1) % 4].y));
    sides.forEach(s => expect(Math.abs(s - 80)).toBeLessThan(9));
    expect(Math.abs(signedArea(asLines(dot[0])))).toBeGreaterThan(80 * 80 * 0.8);
    const round = nibDot(readBrush(brushById('round')), 80);
    expect(round).toHaveLength(1);
    expect(Math.abs(Math.abs(signedArea(asLines(round[0]))) - Math.PI * 40 * 40)).toBeLessThan(Math.PI * 40 * 40 * 0.02);
    // the dot sits where it is asked for
    const moved = nibDot(readBrush(brushById('bangla-reed')), 80, { at: { x: 500, y: 300 } });
    expect(moved[0].reduce((s, p) => s + p.x, 0) / 4).toBeCloseTo(500, 0); expect(moved[0].reduce((s, p) => s + p.y, 0) / 4).toBeCloseTo(300, 0);
  });
});
