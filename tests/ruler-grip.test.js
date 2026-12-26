import { describe, it, expect } from 'vitest';
import { newRuler, onRuler, pullOnto, rulerHold } from '../src/fontlab/engine/rulers.js';
import { AIDS, readAids } from '../src/fontlab/engine/aids.js';
import { GRIP, GRIPS, gripHold, gripOf, laidRuler, layChoices, signOf, stretchOf } from '../src/studio/rulerGrip.js';

// The ruler's grip (Light, Firm, Locked), the stretch that lights up, and rulers laid in one action.

const r = newRuler('straight', { x: 300, y: 200, length: 600 }); // from 0 to 600 at y 200
const rnd = (seed) => { let v = seed; return () => { v = (Math.imul(v, 1664525) + 1013904223) >>> 0; return v / 4294967296; }; };
/** A hand along the ruler, a sample every 4 px, off the edge by `off(x)`. */
const along = (x0, x1, off = () => 0) => { const out = []; for (let x = x0; x <= x1; x += 4) out.push({ x, y: 200 + off(x) }); return out; };
const shake = (amp, seed = 3) => { const f = rnd(seed); return (x) => (x < 20 ? 0 : (f() * 2 - 1) * amp); };
/** Along the edge to `x1`, then straight away from it to `out`. */
const hook = (x1, out) => [...along(6, x1), ...Array.from({ length: Math.ceil(out / 4) }, (_, i) => ({ x: x1 + i * 0.4, y: 200 + (i + 1) * 4 }))];
const stays = (pts, hold) => onRuler([r], pts, hold).on && pullOnto([r], pts, hold).pts.every(p => p.y === 200);

describe('the grip of a ruler', () => {
  it('three grips, Firm to begin with; what is kept on the device is read back', () => {
    expect(GRIPS.map(g => g[0])).toEqual(['light', 'firm', 'locked']); expect(GRIP).toBe('firm'); expect(AIDS.grip).toBe('firm');
    expect(gripOf({})).toBe('firm'); expect(gripOf({ grip: 'locked' })).toBe('locked'); expect(gripOf({ grip: 'iron' })).toBe('firm'); expect(gripOf(null)).toBe('firm');
    expect(readAids({ grip: 'light' }).grip).toBe('light'); expect(readAids({ grip: 7 }).grip).toBe('firm'); expect(readAids(undefined).grip).toBe('firm');
  });

  it('Light is the engine’s hold; Firm reaches as far and lets go much later; Locked never lets go', () => {
    ['pen', 'touch', 'mouse'].forEach((kind) => {
      const l = gripHold('light', kind); const f = gripHold('firm', kind); const k = gripHold('locked', kind);
      expect(l).toEqual(rulerHold(kind));
      expect(f.reach).toBeGreaterThanOrEqual(l.reach); expect(f.free).toBeGreaterThan(l.free); // (a finger is let go on a clear pull of about 50 px that is held: nearer to Light than a pen or a mouse is)
      const [far, hold] = kind === 'touch' ? [1.4, 1.4] : [1.8, 2.5]; expect(f.far).toBeGreaterThan(l.far * far); expect(f.hold).toBeGreaterThan(l.hold * hold);
      expect(k.far).toBe(Infinity); expect(k.hold).toBe(Infinity); expect(k.reach).toBe(f.reach);
    });
    // a finger is held from further than a pen; an unknown pointer is a pen; zoomed in twice the same pixels are half the units
    expect(gripHold('firm', 'touch').reach).toBeGreaterThan(gripHold('firm', 'pen').reach); expect(gripHold('firm', 'eraser')).toEqual(gripHold('firm', 'pen'));
    expect(gripHold('firm', 'pen', 2)).toEqual({ reach: 7, free: 24.5, far: 63, hold: 45 });
  });

  it('Firm: shakes of up to 45 px and a jolt stay on the edge; a clear pull away leaves it', () => {
    ['pen', 'touch', 'mouse'].forEach((kind) => {
      const f = gripHold('firm', kind);
      [12, 30, 45].forEach(amp => expect(stays(along(6, 590, shake(amp)), f)).toBe(true));
      const jolt = (x) => (Math.abs(x - 300) < 6 ? 100 : 0); expect(stays(along(6, 590, jolt), f)).toBe(true);
      expect(stays(hook(300, 60), f)).toBe(true); // out by 60 px: still held
      const gone = pullOnto([r], hook(300, 220), f); expect(onRuler([r], hook(300, 220), f).on).toBe(false); expect(gone.on).toBe(null);
      expect(gone.touched).toBe(true); expect(gone.pts.at(-1).y).toBeGreaterThan(400); // the same line goes on freely, the stretch on the edge is kept
      expect(gone.pts.filter(p => p.y === 200).length).toBeGreaterThan(1);
    });
  });

  it('Light leaves where Firm holds; Locked holds whatever the hand does', () => {
    const wild = along(6, 590, shake(45)); const away = hook(300, 400);
    expect(stays(wild, gripHold('light', 'mouse'))).toBe(false); expect(stays(wild, gripHold('firm', 'mouse'))).toBe(true);
    expect(stays(hook(300, 90), gripHold('light', 'pen'))).toBe(false); expect(stays(hook(300, 90), gripHold('firm', 'pen'))).toBe(true);
    ['pen', 'touch', 'mouse'].forEach((kind) => { expect(stays(away, gripHold('locked', kind))).toBe(true); expect(stays(away, gripHold('firm', kind))).toBe(false); });
    expect(onRuler([r], hook(300, 60), gripHold('firm', 'pen')).leaving).toBeGreaterThan(0); expect(onRuler([r], away, gripHold('locked', 'pen')).leaving).toBeLessThanOrEqual(0.01);
  });
});

describe('the sign on the ruler', () => {
  it('the stretch in use, as points on the edge', () => {
    expect(stretchOf(r, 0, 100, 400)).toEqual([{ x: 100, y: 200 }, { x: 400, y: 200 }]); expect(stretchOf(r, 0, 400, 100)).toEqual([{ x: 100, y: 200 }, { x: 400, y: 200 }]);
    expect(stretchOf(r, 0, -50, 900)).toEqual([{ x: 0, y: 200 }, { x: 600, y: 200 }]); expect(stretchOf(r, 3, 0, 10)).toEqual([]);
    const c = newRuler('circle', { x: 0, y: 0, radius: 100 }); const arc = stretchOf(c, 0, 0, 157, 10);
    expect(arc.length).toBeGreaterThan(10); arc.forEach(p => expect(Math.hypot(p.x, p.y)).toBeCloseTo(100, 3));
    expect(stretchOf(c, 0, 600, 640, 10).every(p => Number.isFinite(p.x))).toBe(true); // past the whole way round: it goes on
  });
  it('what the sign is told: whole numbers, so that it is not drawn again for a hair’s breadth', () => {
    const on = { ...pullOnto([r], along(100, 334), gripHold('firm', 'pen')).on, from: 6.4, to: 333.6 }; const held = onRuler([r], along(100, 334), gripHold('firm', 'pen'));
    expect(held.on).toBe(true); const s = signOf(on, held); expect(s).toEqual({ id: r.id, path: 0, from: 6, to: 334, leaving: 0, hover: false });
    expect(signOf(null)).toBe(null); expect(signOf(on, { on: true, leaving: 0.4321 }).leaving).toBe(0.4);
  });
});

describe('a ruler laid in one action', () => {
  const box = { x0: 0, x1: 500, y0: -250, y1: 900 };
  it('level on a line of the font, over the letter’s width and a little more', () => {
    const hl = laidRuler({ y: 520 }, box, 1000); expect(hl).toMatchObject({ shape: 'straight', x: 250, y: 520, turn: 0, length: 650 });
    expect(pullOnto([hl], [{ x: 0, y: 523 }, { x: 100, y: 517 }, { x: 300, y: 524 }], gripHold('firm', 'pen')).pts.every(p => p.y === 520)).toBe(true);
    expect(laidRuler({ y: 0 }, { ...box, x1: 100 }, 1000).length).toBe(300); // never a stub
  });
  it('upright through the letter, over the font’s height', () => {
    const up = laidRuler({ x: 250 }, box, 1000); expect(up).toMatchObject({ shape: 'straight', x: 250, y: 325, turn: 90 }); expect(up.length).toBe(1495);
    expect(pullOnto([up], [{ x: 247, y: 0 }, { x: 254, y: 200 }, { x: 250, y: 400 }], gripHold('firm', 'pen')).pts.every(p => Math.abs(p.x - 250) < 1e-6)).toBe(true);
  });
  it('the choices: the headline where the font has one, else the heights of Latin; the last stroke when there is one', () => {
    expect(layChoices({ headline: 520, xHeight: 520, capHeight: 650 }).map(c => c[0])).toEqual(['headline', 'baseline', 'upright']);
    expect(layChoices({ xHeight: 500, capHeight: 700, stroke: true }).map(c => c[0])).toEqual(['xheight', 'baseline', 'cap', 'upright', 'stroke']);
    expect(layChoices().map(c => c[0])).toEqual(['baseline', 'upright']); layChoices({ headline: 1, stroke: true }).forEach(c => expect(c).toHaveLength(3));
  });
});
