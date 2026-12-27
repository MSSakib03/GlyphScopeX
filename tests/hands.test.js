import { describe, it, expect } from 'vitest';
import { tapDown, tapMove, tapUp } from '../src/fontlab/engine/touchGuard';
import { HANDS, fingerMoves, readHands, toggleStrip } from '../src/studio/hands';
import { deadPressure, padFacts, padSays } from '../src/studio/penPad';

const down = (s, id, t, x = id * 40, y = 0) => tapDown(s, { id, x, y, t }); const up = (s, id, t, x = id * 40, y = 0) => tapUp(s, { id, x, y, t });
const tap = (n, { gap = 10, hold = 80 } = {}) => { let s = null; for (let i = 0; i < n; i++) s = down(s, i, i * gap); let got = null; for (let i = 0; i < n; i++) { got = up(s, i, n * gap + hold + i * 5); s = got.state; } return got; };

describe('a tap with several fingers', () => {
  it('counts the fingers', () => { expect(tap(2)).toEqual({ state: null, fingers: 2 }); expect(tap(3).fingers).toBe(3); expect(tap(1).fingers).toBe(0); });
  it('is none when it lasts, when the fingers come one after the other, or when one moves', () => {
    expect(tap(2, { hold: 600 }).fingers).toBe(0); expect(tap(2, { gap: 260 }).fingers).toBe(0);
    let s = down(down(null, 0, 0), 1, 10); s = tapMove(s, { id: 1, x: 70, y: 0 }); s = up(s, 0, 60).state; expect(up(s, 1, 70, 70).fingers).toBe(0);
  });
  it('knows nothing of a finger it never saw land', () => { expect(tapUp(null, { id: 4, x: 0, y: 0, t: 0 })).toEqual({ state: null, fingers: 0 }); });
});
describe('the choices of the hands', () => {
  it('are read back, and what is not known is as it begins', () => { expect(readHands(null)).toEqual(HANDS); expect(readHands({ finger: 'toes', barrel: 'erase', left: true, strip: ['pen', 'pen', 4] })).toEqual({ ...HANDS, barrel: 'erase', left: true, strip: ['pen'] }); });
  it('a finger moves the page once a pen was seen, always, or never', () => { expect(fingerMoves(HANDS, false)).toBe(false); expect(fingerMoves(HANDS, true)).toBe(true); expect(fingerMoves({ ...HANDS, finger: 'draw' }, true)).toBe(false); expect(fingerMoves({ ...HANDS, finger: 'move' }, false)).toBe(true); });
  it('the strip of a phone holds one to six tools', () => { expect(toggleStrip(['pen'], 'pen')).toEqual(['pen']); expect(toggleStrip(['pen', 'brush'], 'pen')).toEqual(['brush']); expect(toggleStrip(HANDS.strip, 'pen')).toBe(HANDS.strip); expect(toggleStrip(['pen'], 'knife')).toEqual(['pen', 'knife']); });
});
describe('the trial pad', () => {
  const pen = (o) => ({ pointerType: 'pen', type: 'pointermove', buttons: 1, button: -1, pressure: 0.5, tiltX: 0, tiltY: 0, twist: 0, ...o }); const all = (l) => l.reduce(padFacts, null); const says = (f, id) => padSays(f).find(q => q.id === id);
  it('says what this pen tells', () => {
    const f = all([pen({ buttons: 0 }), pen({ pressure: 0.2 }), pen({ pressure: 0.9, tiltX: 30, tiltY: 40 }), pen({ buttons: 32 }), pen({ buttons: 2, twist: 20 })]);
    expect(says(f, 'pressure')).toMatchObject({ seen: true, of: { a: 20, b: 90 } }); expect(says(f, 'tilt').of.a).toBe(50); ['twist', 'eraser', 'barrel', 'hover'].forEach(k => expect(says(f, k).seen).toBe(true));
  });
  it('finds a pen whose pressure never changes; a mouse has none', () => { const f = all(Array.from({ length: 30 }, () => pen())); expect(deadPressure(f)).toBe(true); expect(says(f, 'pressure').says).toMatch(/never changes/); expect(says(padFacts(null, { pointerType: 'mouse', buttons: 1, pressure: 0.5 }), 'pressure').says).toMatch(/mouse/); expect(padSays(null).every(q => !q.seen)).toBe(true); });
});
