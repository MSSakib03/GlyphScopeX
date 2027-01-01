// A phone on its side: the bar of the letter and the round buttons at the foot do not lie on each other.
import { describe, expect, it } from 'vitest';
import { lowCanvas } from '../src/studio/canvasRules.js';

describe('a low canvas', () => {
  const finger = { docked: false, coarse: true };
  it('is one where the bar and the buttons have no room beside each other: phones on their side', () => {
    [[740, 212], [772, 227], [668, 197], [800, 300], [860, 267]].forEach(([w, h]) => expect(lowCanvas({ w, h }, finger)).toBe(true));
  });
  it('is not one that is high enough, narrow, or used with a mouse', () => {
    expect(lowCanvas({ w: 740, h: 400 }, finger)).toBe(false); expect(lowCanvas({ w: 360, h: 300 }, finger)).toBe(false); expect(lowCanvas({ w: 740, h: 230 }, { ...finger, coarse: false })).toBe(false); expect(lowCanvas({ w: 740, h: 300 }, { docked: true, coarse: true })).toBe(false);
  });
});
