import { describe, it, expect } from 'vitest';
import { keyPointerDoes, sayPointer, stepOf } from '../src/studio/keyPointer';
import { leavesLetter, pinchDoes } from '../src/studio/gridPinch';
import { leanAt } from '../src/fontlab/engine/writingGuides';

describe('a pointer moved by the keys', () => {
  const at = { x: 100, y: 50, down: false };
  it('goes 10 units, far with Shift, one with Alt', () => {
    expect(keyPointerDoes({ key: 'ArrowRight' }, at)).toEqual({ x: 110, y: 50 }); expect(keyPointerDoes({ key: 'ArrowUp', shiftKey: true }, at)).toEqual({ x: 100, y: 100 }); expect(stepOf({ altKey: true })).toBe(1);
  });
  it('puts the tool down and lifts it, clicks, and ends', () => {
    expect(keyPointerDoes({ key: ' ' }, at)).toEqual({ down: true }); expect(keyPointerDoes({ key: ' ' }, { ...at, down: true })).toEqual({ down: false }); expect(keyPointerDoes({ key: ' ', repeat: true }, at)).toEqual({});
    expect(keyPointerDoes({ key: 'Enter' }, at)).toEqual({ click: 1 }); expect(keyPointerDoes({ key: 'Enter' }, { ...at, down: true })).toEqual({ down: false }); expect(keyPointerDoes({ key: 'Escape' }, at)).toEqual({ off: 1 });
  });
  it('leaves every other key alone', () => { expect(keyPointerDoes({ key: 'b' }, at)).toBe(null); expect(keyPointerDoes({ key: 'ArrowUp', ctrlKey: true }, at)).toBe(null); expect(keyPointerDoes({ key: 'Escape' }, { ...at, down: true })).toBe(null); });
  it('leaves nothing of itself on the element', () => { const had = globalThis.PointerEvent; globalThis.PointerEvent = class { constructor(type, o) { Object.assign(this, o, { type }); } }; const got = []; const el = { dispatchEvent: e => got.push(e) }; sayPointer(el, 'down', { x: 3, y: 4 }, true); expect(got[0]).toMatchObject({ type: 'pointerdown', clientX: 3, buttons: 1 }); expect(Object.keys(el)).toEqual(['dispatchEvent']); globalThis.PointerEvent = had; });
});
describe('two fingers between a letter and all glyphs', () => {
  it('make the cells larger, then open one', () => { expect(pinchDoes(1.5, 72)).toEqual({ cell: 112, open: false }); expect(pinchDoes(3, 72)).toEqual({ cell: 160, open: true }); expect(pinchDoes(0.2, 72)).toEqual({ cell: 48, open: false }); });
  it('leave the letter only when it is as small as a cell and was much larger', () => { expect(leavesLetter(300, 90)).toBe(true); expect(leavesLetter(300, 150)).toBe(false); expect(leavesLetter(120, 100)).toBe(false); });
});
describe('the room of an italic', () => {
  it('leans about half the x-height, and not at all when the font is upright', () => { const p = { upm: 1000, os2: { sxHeight: 500 }, post: { italicAngle: -12 } }; expect(leanAt(p, 250)).toBeCloseTo(0); expect(leanAt(p, 700)).toBeGreaterThan(90); expect(leanAt(p, 0)).toBeLessThan(0); expect(leanAt({ ...p, post: {} }, 700)).toBe(0); });
});
