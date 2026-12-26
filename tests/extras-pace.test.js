import { describe, it, expect } from 'vitest';
import { STEADY_PACE, paceFactor, paceOf, pointerFactor, steadyFor } from '../src/fontlab/engine/steadyPace.js';
import { steady } from '../src/fontlab/engine/curveFit.js';

// Steady that adapts to the pace of the stroke and to finger, pen or mouse (D26, D27).

const line = (n, step, dt, more = {}) => Array.from({ length: n }, (_, i) => ({ x: i * step, y: 0, t: i * dt, ...more }));

describe('how strongly Steady smooths', () => {
  it('a pen at an ordinary pace gets exactly what every stroke got before', () => {
    for (let level = 0; level <= 10; level++) [0.25, 0.6, 1, 2.5].forEach((zoom) => {
      expect(steadyFor({ level, zoom, pointerType: 'pen', speed: STEADY_PACE.even })).toBe((level * 6) / zoom);
      expect(steadyFor({ level, zoom })).toBe((level * 6) / zoom); // nothing known of the hand
    });
  });

  it('off stays off, and odd values do no harm', () => {
    ['pen', 'touch', 'mouse'].forEach(pointerType => expect(steadyFor({ level: 0, zoom: 0.5, pointerType, speed: 0.05 })).toBe(0));
    expect(steadyFor({ level: 3, zoom: 0 })).toBe(0); expect(steadyFor()).toBe(0);
    expect(steadyFor({ level: 99, zoom: 1 })).toBe(60); expect(steadyFor({ level: -4, zoom: 1 })).toBe(0);
    expect(steadyFor({ level: 3, zoom: 1, pointerType: 'eraser' })).toBe(18);
    expect(paceFactor(NaN)).toBe(1); expect(paceFactor(0)).toBe(1); expect(paceFactor(-1)).toBe(1); expect(paceFactor(Infinity)).toBe(1);
  });

  it('a finger is smoothed more than a mouse, a mouse more than a pen', () => {
    const at = (pointerType) => steadyFor({ level: 3, zoom: 0.5, pointerType, speed: 0.45 });
    expect(at('touch')).toBeGreaterThan(at('mouse')); expect(at('mouse')).toBeGreaterThan(at('pen'));
    expect(at('touch') / at('pen')).toBeCloseTo(1.4, 9); expect(pointerFactor('touch')).toBe(1.4);
  });

  it('slow strokes are smoothed more, fast ones less, and never by a jump', () => {
    let before = Infinity;
    for (let v = 0.02; v < 4; v *= 1.07) {
      const f = paceFactor(v); expect(f).toBeLessThanOrEqual(before + 1e-12); expect(before === Infinity || before - f < 0.05).toBe(true); before = f;
      expect(f).toBeGreaterThanOrEqual(STEADY_PACE.fastBy); expect(f).toBeLessThanOrEqual(STEADY_PACE.slowBy);
    }
    expect(paceFactor(0.05)).toBe(1.4); expect(paceFactor(0.12)).toBeCloseTo(1.4, 9); expect(paceFactor(0.45)).toBeCloseTo(1, 9); expect(paceFactor(1.5)).toBeCloseTo(0.6, 9); expect(paceFactor(9)).toBe(0.6);
    // half-way in ratio between two marks is half-way in the factor
    expect(paceFactor(Math.sqrt(0.45 * 1.5))).toBeCloseTo(0.8, 9);
    expect(steadyFor({ level: 5, zoom: 1, pointerType: 'touch', speed: 0.1 })).toBeCloseTo(5 * 6 * 1.4 * 1.4, 9);
  });

  it('zoomed in, the same shake of the hand is fewer font units', () => {
    expect(steadyFor({ level: 4, zoom: 2, pointerType: 'touch', speed: 0.3 }) * 2).toBeCloseTo(steadyFor({ level: 4, zoom: 1, pointerType: 'touch', speed: 0.3 }), 9);
  });

  it('reads the pace of a stroke from its samples', () => {
    // 4 units every 8 ms at zoom 0.5: 2 px in 8 ms
    expect(paceOf(line(40, 4, 8), 0.5)).toBeCloseTo(0.25, 9);
    expect(paceOf(line(40, 4, 8), 2)).toBeCloseTo(1, 9);
    // a rest in the middle and one burst of late samples do not decide it
    const rested = line(40, 4, 8).map((p, i) => (i >= 20 ? { ...p, t: p.t + 900 } : p)); expect(paceOf(rested, 0.5)).toBeCloseTo(0.25, 9);
    const burst = line(40, 4, 8).map((p, i) => (i > 30 && i < 35 ? { ...p, t: 30 * 8 + (i - 30) * 0.5 } : p)); expect(paceOf(burst, 0.5)).toBeCloseTo(0.25, 9);
    // no time on the samples, or too few of them: not known
    expect(paceOf(line(40, 4, 0), 1)).toBe(null); expect(paceOf([{ x: 0, y: 0 }, { x: 5, y: 0 }], 1)).toBe(null); expect(paceOf([{ x: 0, y: 0, t: 1 }], 1)).toBe(null); expect(paceOf(null)).toBe(null);
    // while drawing: only the newest stretch
    const speeding = [...line(30, 2, 10), ...line(30, 8, 10).map(p => ({ ...p, x: p.x + 60, t: p.t + 300 }))];
    expect(paceOf(speeding, 1, { last: 150 })).toBeCloseTo(0.8, 9); expect(paceOf(speeding, 1)).toBeLessThan(0.8);
  });

  it('the whole of it: a slow shaky finger line comes out calmer than with the old value, a fast pen line keeps more of its bend', () => {
    const shake = (i, a) => a * Math.sin(i * 12.9898) * Math.cos(i * 4.1);
    const rough = (l) => Math.sqrt(l.reduce((s, p) => s + p.y * p.y, 0) / l.length); // (the line is level: all that is left of y is shake)
    const slow = Array.from({ length: 120 }, (_, i) => ({ x: i * 2, y: shake(i, 3), t: i * 16 })); const zoom = 0.6;
    const was = steady(slow, (1 * 6) / zoom); const now = steady(slow, steadyFor({ level: 1, zoom, pointerType: 'touch', speed: paceOf(slow, zoom) }));
    expect(paceOf(slow, zoom)).toBeLessThan(0.12); expect(rough(now)).toBeLessThan(rough(was) * 0.8);
    // a quick hump, 80 units high: Steady flattens it, less so at the new strength
    const hump = Array.from({ length: 61 }, (_, i) => ({ x: i * 12, y: 80 * Math.exp(-(((i - 30) / 5) ** 2)), t: i * 4 }));
    const top = (l) => Math.max(...l.map(p => p.y));
    expect(paceOf(hump, zoom)).toBeGreaterThan(1.5);
    expect(top(steady(hump, steadyFor({ level: 6, zoom, pointerType: 'pen', speed: paceOf(hump, zoom) })))).toBeGreaterThan(top(steady(hump, (6 * 6) / zoom)) + 4);
  });
});
