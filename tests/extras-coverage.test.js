import { describe, it, expect } from 'vitest';
import { LANGUAGES, languageCoverage, languageCoverageSlow } from '../src/studio/glyphSets.js';

// The languages a font writes, as the Progress tab asks after every change: the same answer as before, quickly.

const box = [{ x: 0, y: 0, on: true }, { x: 0, y: 500, on: true }, { x: 400, y: 500, on: true }, { x: 400, y: 0, on: true }];
const rnd = (seed) => { let v = seed; return () => { v = (Math.imul(v, 1664525) + 1013904223) >>> 0; return v / 4294967296; }; };
const RANGES = [[0x20, 0x250], [0x300, 0x530], [0x590, 0x700], [0x900, 0xE00], [0x1E00, 0x2000]];
const glyph = (cp, drawn = true) => ({ name: `u${cp.toString(16)}`, unicodes: [cp], advance: 500, contours: drawn ? [box] : [], components: [] });
/** A font with a share of the characters of the ranges, some of them not drawn yet. */
const font = (seed, { keep = 1, drawn = 1, ranges = RANGES } = {}) => {
  const f = rnd(seed); const glyphs = [{ name: '.notdef', unicodes: [], advance: 500, contours: [], components: [] }];
  ranges.forEach(([a, b]) => { for (let cp = a; cp < b; cp++) if (f() < keep) glyphs.push(glyph(cp, f() < drawn)); });
  return { upm: 1000, os2: {}, hhea: {}, rules: [], raw: {}, glyphs };
};
const best = (f, n = 7) => { let t = Infinity; for (let i = 0; i < n; i++) { const s = performance.now(); f(); t = Math.min(t, performance.now() - s); } return t; };

describe('the languages a font writes, quickly', () => {
  it('says exactly what it said before, for fonts of every kind', () => {
    const fonts = [
      font(1), font(2, { keep: 0.97 }), font(3, { keep: 0.9, drawn: 0.8 }), font(4, { drawn: 0.95 }), font(5, { keep: 0.5 }), font(6, { ranges: [[0x20, 0x180]] }), font(7, { ranges: [[0x20, 0x80], [0x980, 0xA00]], drawn: 0.9 }),
      font(8, { ranges: [[0x41, 0x5B]] }), font(9, { ranges: [] }), font(10, { keep: 0.99, drawn: 0.99 }), font(11, { ranges: [[0x20, 0x250], [0x300, 0x370]] }), font(12, { ranges: [[0x400, 0x530]], drawn: 0 }),
    ];
    let found = 0;
    fonts.forEach((p, i) => {
      [undefined, { nearLimit: 2 }, { nearLimit: 12 }].forEach((opts) => { const got = languageCoverage(p, opts); expect(got, `font ${i + 1}`).toEqual(languageCoverageSlow(p, opts)); found += got.supported.length + got.near.length + got.toDraw.length; });
    });
    expect(found).toBeGreaterThan(300); // (the fonts do write languages, lack a few letters of others, and wait for drawings)
    expect(languageCoverage(font(1)).supported.length).toBeGreaterThan(LANGUAGES.length / 3);
    // letters made of a letter and its marks, removed glyphs, glyphs without a character
    const parts = font(13, { ranges: [[0x20, 0x80], [0x300, 0x370]] }); expect(languageCoverage(parts)).toEqual(languageCoverageSlow(parts));
    const gone = { ...font(1), glyphs: font(1).glyphs.map((g, i) => (i % 7 === 3 ? { ...g, removed: true } : g)) }; expect(languageCoverage(gone)).toEqual(languageCoverageSlow(gone));
  });

  it('a change that leaves the characters as they were gives the very same answer back', () => {
    const p = font(1); const first = languageCoverage(p);
    // a drawing changed, a glyph without a character added, the project made anew
    const drawnAgain = { ...p, glyphs: p.glyphs.map((g, i) => (i === 40 ? { ...g, contours: [box, box] } : g)) }; expect(languageCoverage(drawnAgain)).toBe(first);
    expect(languageCoverage({ ...p, glyphs: [...p.glyphs, { name: 'a.alt', unicodes: [], advance: 500, contours: [box], components: [] }] })).toBe(first);
    // another limit, a character more, a drawing rubbed out: a new answer, and the right one
    expect(languageCoverage(p, { nearLimit: 2 })).not.toBe(first); expect(languageCoverage(p)).toEqual(first);
    const more = { ...p, glyphs: [...p.glyphs, glyph(0x10A0)] }; expect(languageCoverage(more)).not.toBe(languageCoverage(p));
    const empty = { ...p, glyphs: p.glyphs.map(g => (g.unicodes[0] === 0x61 ? { ...g, contours: [] } : g)) }; const got = languageCoverage(empty);
    expect(got).toEqual(languageCoverageSlow(empty)); expect(got.toDraw.length).toBeGreaterThan(50); expect(got.supported.length).toBeLessThan(first.supported.length);
    // and back again
    expect(languageCoverage(p)).toEqual(first);
  });

  it('is many times quicker than it was, changed characters or not', () => {
    const a = font(1); const b = { ...a, glyphs: a.glyphs.filter(g => g.unicodes[0] !== 0x62) }; languageCoverage(a); // (the languages' letters are worked out at the first call)
    const slow = best(() => languageCoverageSlow(a), 5);
    let flip = false; const changed = best(() => { flip = !flip; languageCoverage(flip ? b : a); }, 15); // every call with other characters than the last
    const same = best(() => languageCoverage({ ...a }), 15);
    console.log(`languageCoverage: ${LANGUAGES.length} languages, ${a.glyphs.length} glyphs: was ${slow.toFixed(1)} ms; now ${changed.toFixed(2)} ms when the characters changed, ${same.toFixed(2)} ms when they did not`);
    expect(changed).toBeLessThan(slow / 4); expect(same).toBeLessThan(slow / 4); expect(changed).toBeLessThan((12 * LANGUAGES.length) / 296); // (12 ms was set with 296 languages: the work grows with their number)
  });
});
