import { describe, it, expect } from 'vitest';
import { GUARD, guardDown, guardUp, newGuard } from '../src/fontlab/engine/touchGuard.js';

// The drawing window asks the touch guard for no dot from two quick taps (they fit the view): a dot needs the hold.
const tapAt = (s, t, rules) => { const down = guardDown(s, { id: 1, x: 100, y: 100, t, type: 'touch', size: 10 }); const st = down.state || down; return guardUp(st, { id: 1, x: 100, y: 100, t: t + 60, type: 'touch', size: 10 }, rules); };
describe('two quick taps with a finger', () => {
  it('by the guard’s own rules the second tap is a dot', () => { const a = tapAt(newGuard(), 0); expect(a).toMatchObject({ mark: false, why: 'short' }); expect(tapAt(a.state, 200).mark).toBe(true); });
  it('with `again` below zero it never is: both taps are strays, and the place of the last is kept', () => {
    const rules = { ...GUARD, again: -1 }; const a = tapAt(newGuard(), 0, rules); const b = tapAt(a.state, 200, rules);
    expect(b).toMatchObject({ mark: false, dot: true, why: 'short' }); expect(b.state.tap).toMatchObject({ x: 100, y: 100 }); expect(a.state.tap.t).toBe(60);
  });
  it('a finger held a moment still makes its dot', () => { const rules = { ...GUARD, again: -1 }; const down = guardDown(newGuard(), { id: 1, x: 5, y: 5, t: 0, type: 'touch', size: 10 }); expect(guardUp(down.state || down, { id: 1, x: 5, y: 5, t: 400, type: 'touch', size: 10 }, rules)).toMatchObject({ mark: true, dot: true }); });
});
