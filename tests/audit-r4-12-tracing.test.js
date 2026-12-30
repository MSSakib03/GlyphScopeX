// Fourth look at tracing.
import { describe, it, expect } from 'vitest';
import { preparePicture, labelMask } from '../src/fontlab/engine/tracePrep.js';
import { segmentSheet } from '../src/fontlab/engine/imageTrace.js';
import { NO_EDITS, boxKey, columnSheet, reviewOf } from '../src/studio/traceReview.js';
import { letterSpan, fitPicture } from '../src/fontlab/engine/pictureFit.js';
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

describe('a sheet read in columns or squares', () => {
  it('knows nothing of joins and cuts made while it was read in rows', () => {
    const m = new Uint8Array(100 * 200); const ink = (x0, y0, x1, y1) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) m[y * 100 + x] = 1; };
    ink(20, 20, 80, 80); ink(20, 120, 80, 180);
    const sheet = columnSheet(segmentSheet(m, 100, 200, { direction: 'ttb', square: true }), ['一', '二']); const [a, b] = sheet.boxes.map(boxKey);
    const seen = (edits) => reviewOf(sheet, { ...NO_EDITS, ...edits }).items.map(it => [it.letter, it.y0, it.y1, it.atoms.length, it.split]);
    const plain = [['一', 20, 80, 1, false], ['二', 120, 180, 1, false]]; expect(seen({})).toEqual(plain);
    expect(seen({ merges: [[a, b]] })).toEqual(plain); // (shown as one box, the second would be left out of the font without a word)
    expect(seen({ splits: { [a]: [50] } })).toEqual(plain); // (shown as two halves, each would be traced whole)
    expect(reviewOf(sheet, { ...NO_EDITS, merges: [[a, b]], typed: { [a]: '三' } }).items[0].letter).toBe('三'); // what goes with one box holds
  });
});

describe('where a picture of one letter goes', () => {
  const p = { upm: 1000, hhea: { ascender: 900, descender: -250 }, os2: { sCapHeight: 680 }, glyphs: [] }; const top = (ch) => letterSpan(p, ch.codePointAt(0)).top; const bottom = (ch) => letterSpan(p, ch.codePointAt(0)).bottom;
  it('a letter whose flourish goes over the headline gets the room of ি, in other scripts that of ि', () => {
    for (const [list, sign] of [['ইঈউঊঐঔটঠৈৌী', 'ি'], ['ईऐओऔोॐਇਉਓએઓોൺൻർൽൾ', 'ि']]) for (const ch of list) { expect(top(ch), ch).toBe(top(sign)); expect(bottom(ch), ch).toBe(0); }
    for (const ch of 'কখঅআএওগপেোकअआਕਅકഅ') expect(top(ch), ch).toBe(680);
    // a photo of ই, 140 pixels high with its headline 100 over its foot: the headline comes near to that of ক
    const at = fitPicture(p, 'ই'.codePointAt(0), { width: 200, height: 200 }, { x0: 40, x1: 140, y0: 30, y1: 170 }); expect(Math.abs((100 * at.h) / 200 - 680)).toBeLessThan(60);
  });
  it('a Bengali flourish goes as high over ক as in the fonts of the script, wherever the ascender is', () => {
    for (const ascender of [600, 900, 1100]) { const q = { ...p, hhea: { ...p.hhea, ascender } }; for (const ch of 'ইঈউঊঐঔটঠৈৌিী') expect(letterSpan(q, ch.codePointAt(0)).top / letterSpan(q, 0x995).top, ch).toBeCloseTo(1.46, 2); }
    expect(top('ि')).toBe(900); expect(top('ൺ')).toBe(900); expect(top('ঁ')).toBe(900);
  });
  it('signs stand where the fonts of their script have them', () => {
    expect([bottom('ঀ'), top('ঀ')]).toEqual([0, 680]); expect([bottom('ఁ'), top('ఁ')]).toEqual([0, 680]); // a sign as tall as a letter, a ring on the line
    for (const ch of ['\u0900', '\u0C00', '\u0D00', '\u0D4E', '\u09FE']) expect(bottom(ch), ch).toBeGreaterThan(680);
    for (const ch of 'ௗൌൗ') expect([bottom(ch), top(ch)], ch).toEqual([0, 680]);
  });
});
