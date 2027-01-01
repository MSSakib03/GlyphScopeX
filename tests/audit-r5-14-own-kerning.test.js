// The kerning a font came with is read in pieces (engine/pieces.js) on the pages Kerning and Progress: a font that kerns whole classes held them for seconds.
import { beforeAll, describe, expect, it } from 'vitest';
import * as opentype from 'opentype.js';
import { addGlyph } from '../src/fontlab/engine/edits.js';
import { setKern } from '../src/fontlab/engine/kerning.js';
import { createFont, METRIC_PRESETS } from '../src/fontlab/engine/newFont.js';
import { compileProject, openProject } from '../src/fontlab/engine/project.js';
import { setSource } from '../src/fontlab/engine/source.js';
import { ALL_PAIRS, readKerning, readingKerning } from '../src/fontlab/engine/varLayout.js';
import { ownIsSmall, readOwn, readingOwn } from '../src/studio/ownKerning.js';

const parseCff = b => opentype.parse(b); const steps = (gen) => { let n = 0; for (;;) { const r = gen.next(); if (r.done) return [r.value, n]; n++; } };
let font;
beforeAll(async () => { // two classes of 300 letters each and one pair: some 90,000 pairs
  let p = await createFont({ family: 'T', upm: 1000, metrics: METRIC_PRESETS.latin, cps: [...'AVTo'].map(c => c.codePointAt(0)), opentype, parseCff }); const box = [[[0, 0], [0, 500], [300, 500], [300, 0]].map(([x, y]) => ({ x, y, on: true }))];
  for (let i = 0; i < 600; i++) p = addGlyph(p, { name: `n${i}`, unicodes: [0xE000 + i], contours: box }); const names = (from) => Array.from({ length: 300 }, (_, i) => `n${from + i}`);
  p = setSource(p, { groups: { '@L.a': names(0), '@R.b': names(300) } }); p = setKern(setKern(p, '@L.a', '@R.b', -40), p.glyphs.find(g => g.unicodes.includes(0x41)).name, 'n5', -70); font = await openProject(compileProject(p), { parseCff });
}, 60000);

describe('the kerning a font came with', () => {
  it('is read in pieces, and is the same as in one go', () => {
    const all = readKerning(font, { limit: ALL_PAIRS }); expect(all.size).toBe(90001); const [got, n] = steps(readingKerning(font, { limit: ALL_PAIRS })); expect([...got]).toEqual([...all]); expect(n).toBeGreaterThan(300);
    const [own, m] = steps(readingOwn(font.glyphs, { ...font.raw })); expect(own.ownCount).toBe(90001); expect(own.own).toEqual(readOwn(font.glyphs, font.raw).own); expect(m).toBeGreaterThan(n + 90001 / 256 - 1);
  });
  it('is not read while the page is drawn because its table is small', () => {
    const table = { GPOS: new Uint8Array(30000) }; /* (that of Bahnschrift has 44,000 bytes and 195,000 pairs) */ expect(ownIsSmall(font.glyphs, table)).toBe(false); expect(ownIsSmall(font.glyphs, {})).toBe(true);
  });
});
