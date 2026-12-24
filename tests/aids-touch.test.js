import { describe, it, expect } from 'vitest';
import { guardCancel, guardDown, guardMove, guardPinch, guardUp, newGuard, secondTouch } from '../src/fontlab/engine/touchGuard.js';

const tap = (s, x, y, t, ms, by = 0, more = {}) => { let q = guardDown(s, { id: 1, x, y, t, ...more }); if (by) q = guardMove(q, { id: 1, x: x + by, y, t: t + ms / 2 }); return guardUp(q, { id: 1, x: x + by, y, t: t + ms }); };

describe('stray touches', () => {
  it('a short touch that hardly moved makes no mark; one held a moment is a dot', () => {
    expect(tap(newGuard(), 50, 50, 1000, 60)).toMatchObject({ mark: false, why: 'short' }); expect(tap(newGuard(), 50, 50, 1000, 120, 2)).toMatchObject({ mark: false });
    expect(tap(newGuard(), 50, 50, 1000, 300)).toMatchObject({ mark: true, dot: true }); expect(tap(newGuard(), 50, 50, 1000, 60, 20)).toMatchObject({ mark: true, dot: false });
  });
  it('a second tap on the same place is a dot, elsewhere or later it is not; a third begins anew', () => {
    const one = tap(newGuard(), 50, 50, 1000, 60).state; const two = tap(one, 58, 52, 1300, 60);
    expect(two).toMatchObject({ mark: true, dot: true }); expect(tap(two.state, 58, 52, 1600, 60).mark).toBe(false);
    expect(tap(one, 150, 50, 1300, 60).mark).toBe(false); expect(tap(one, 50, 50, 3000, 60).mark).toBe(false);
  });
  it('a stylus and a mouse always make a mark', () => { ['pen', 'mouse'].forEach(type => expect(tap(newGuard(), 50, 50, 1000, 10, 0, { type })).toMatchObject({ mark: true, dot: true })); });
  it('a finger that comes back to where it began has moved', () => { let s = guardDown(newGuard(), { id: 1, x: 0, y: 0, t: 0 }); s = guardMove(s, { id: 1, x: 40, y: 0, t: 40 }); expect(guardUp(s, { id: 1, x: 0, y: 0, t: 80 })).toMatchObject({ mark: true, dot: false }); });
  it('a finger beside another one makes no mark, the first goes on', () => {
    let s = guardDown(newGuard(), { id: 1, x: 0, y: 0, t: 0 }); s = guardMove(s, { id: 1, x: 90, y: 0, t: 400 });
    expect(secondTouch(s, { id: 2, x: 300, y: 300, t: 500 })).toBe('palm'); s = guardDown(s, { id: 2, x: 300, y: 300, t: 500 });
    const two = guardUp(guardMove(s, { id: 2, x: 340, y: 300, t: 700 }), { id: 2, x: 340, y: 300, t: 900 }); expect(two).toMatchObject({ mark: false, why: 'beside' }); expect(guardUp(two.state, { id: 1, x: 120, y: 0, t: 1000 }).mark).toBe(true);
  });
  it('two fingers that land together move the page: neither marks, nor does one that follows at once', () => {
    let s = guardDown(newGuard(), { id: 1, x: 0, y: 0, t: 0 }); s = guardMove(s, { id: 1, x: 5, y: 0, t: 60 }); expect(secondTouch(s, { id: 2, x: 100, y: 0, t: 90 })).toBe('pinch');
    s = guardPinch(guardDown(s, { id: 2, x: 100, y: 0, t: 90 })); const a = guardUp(s, { id: 1, x: 50, y: 50, t: 400 }); const b = guardUp(a.state, { id: 2, x: 200, y: 50, t: 410 }); expect([a.mark, b.mark]).toEqual([false, false]);
    expect(tap(b.state, 80, 80, 480, 300).why).toBe('after'); expect(tap(b.state, 80, 80, 900, 300).mark).toBe(true);
  });
  it('a palm makes no mark; a touch taken away leaves nothing behind; an unknown one is let be', () => {
    expect(tap(newGuard(), 0, 0, 0, 500, 80, { size: 90 })).toMatchObject({ mark: false, why: 'palm' });
    const s = guardCancel(guardDown(newGuard(), { id: 4, x: 0, y: 0, t: 0 }), 4); expect(s.down).toEqual({}); expect(tap(s, 0, 0, 100, 300).mark).toBe(true); expect(guardUp(s, { id: 9, x: 0, y: 0, t: 1 }).mark).toBe(false);
  });
});
