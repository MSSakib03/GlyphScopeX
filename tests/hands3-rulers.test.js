// A ruler belongs to the letter it was laid in (H3-001), and a finger leaves a Firm ruler about as a mouse does (H3-004).
import { describe, it, expect } from 'vitest';
import { cleanRuler, packRuler, readRulers } from '../src/fontlab/engine/rulers.js';
import { gripHold } from '../src/studio/rulerGrip.js';

describe('rulers of one letter', () => {
  const r = { id: 'a', shape: 'straight', x: 100, y: 0, turn: 90, length: 800 };
  it('keeps the letter a ruler was laid in, through packing and reading', () => {
    expect(cleanRuler({ ...r, of: 'ka' }).of).toBe('ka');
    expect(readRulers(JSON.parse(JSON.stringify([packRuler({ ...r, of: 'ka' })])))[0].of).toBe('ka');
  });
  it('a ruler without a letter lies in every letter', () => {
    expect('of' in cleanRuler(r)).toBe(false); expect('of' in cleanRuler({ ...r, of: '' })).toBe(false); expect('of' in cleanRuler({ ...r, of: 7 })).toBe(false);
  });
});

describe('the grip of a finger', () => {
  it('Firm lets a finger go about where it lets a mouse go', () => {
    const touch = gripHold('firm', 'touch', 1); const mouse = gripHold('firm', 'mouse', 1);
    expect(touch.free).toBeGreaterThan(45); expect(touch.free).toBeLessThanOrEqual(60); // out on a pull of 45 to 60 px
    expect(Math.abs(touch.free - mouse.free)).toBeLessThan(10); expect(touch.hold).toBeLessThanOrEqual(mouse.hold);
    expect(touch.far).toBeGreaterThan(110); // a jolt of 110 px that comes back stays on
  });
  it('Firm still holds more than Light, and Locked never lets go', () => {
    expect(gripHold('firm', 'touch', 1).hold).toBeGreaterThan(gripHold('light', 'touch', 1).hold); expect(gripHold('locked', 'touch', 1).far).toBe(Infinity);
  });
});
