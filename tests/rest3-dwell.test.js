// Pressing by resting: what may be pressed (the pressing itself is tried in a browser).
import { describe, it, expect } from 'vitest';
import { DWELLS, dwellTime, pressable } from '../src/studio/dwell.js';

const el = (o = {}) => { const e = { disabled: false, getAttribute: () => null, ...o }; e.closest = (s) => (s.startsWith('svg') ? o.canvas || null : o.none ? null : e); return e; };
describe('pressing by resting', () => {
  it('presses a button, never the drawing, nor what is switched off, nor plain writing', () => { const b = el(); expect(pressable(b)).toBe(b); expect(pressable(el({ disabled: true }))).toBe(null); expect(pressable(el({ getAttribute: () => 'true' }))).toBe(null); expect(pressable(el({ canvas: {} }))).toBe(null); expect(pressable(el({ none: true }))).toBe(null); expect(pressable(null)).toBe(null); });
  it('is off until somebody switches it on', () => { expect(dwellTime()).toBe(0); expect(DWELLS[0][0]).toBe(0); });
});
