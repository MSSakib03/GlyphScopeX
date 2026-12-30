// Fourth look at tracing.
import { describe, it, expect } from 'vitest';
import { preparePicture, labelMask } from '../src/fontlab/engine/tracePrep.js';
import { paint, bar, capsule, arc } from './trace-bitmaps.js';

/** A line of the pen from one place to the next. */
const line = (x0, y0, x1, y1, wide) => capsule(x0, y0, x1, y1, wide / 2);
const parts = (shapes, o) => { const p = preparePicture(paint(400, 420, shapes), { straighten: false, ...o }); return labelMask(p.mask, p.width, p.height).count; };
const stem = bar(180, 130, 220, 380);

describe('a thin mark over a thick letter', () => {
  it('stays: a circumflex, an acute, a breve', () => {
    const hat = [line(140, 100, 200, 60, 8), line(200, 60, 260, 100, 8)];
    expect(parts([stem, hat])).toBe(2);
    expect(parts([stem, line(180, 100, 260, 50, 8)])).toBe(2);
    const breve = arc(200, 40, 60, 0.2, Math.PI - 0.2, 8);
    expect(parts([stem, breve])).toBe(2);
  });
  it('a flat one over the letter stays too', () => {
    expect(parts([stem, bar(145, 80, 255, 88)])).toBe(2);
  });
  it('what is left of ruled or squared paper still goes', () => {
    expect(parts([stem, bar(20, 200, 150, 203), bar(250, 300, 380, 303)])).toBe(1);
    const corner = [bar(260, 200, 380, 203), bar(320, 140, 323, 300)]; // two lines of squared paper that cross
    expect(parts([stem, corner])).toBe(1);
    expect(parts([stem, line(250, 300, 385, 306, 3)])).toBe(1); // a line of a page that lies a little askew
    expect(parts([stem, bar(20, 80, 390, 83)])).toBe(1); // a whole line, over the letter
    expect(parts([stem, bar(120, 80, 390, 83)])).toBe(1); // a piece of one that goes on past the letter
  });
});
