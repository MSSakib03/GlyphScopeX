// FreeType (Linux and many apps) takes a font without fpgm whose prep has 7 bytes or fewer for one without hints
// (FT_Load_Glyph), and hints it in its own way: ours must be longer, and say the same.
import { beforeAll, describe, expect, it } from 'vitest';
import * as opentype from 'opentype.js';
import { autohint } from '../src/fontlab/engine/autohint.js';
import { compileProject, openProject } from '../src/fontlab/engine/project.js';
import { readSfnt } from '../src/fontlab/engine/sfnt.js';
import { hintedFont } from '../src/fontlab/engine/ttInterp.js';
import { makeTestFontBuffer } from './fixture.js';

const SHORT = [0xB8, 0x01, 0xFF, 0x85, 0xB0, 0x04, 0x8D]; // drop-out control, as it was
let tables; beforeAll(async () => { const p = await openProject(makeTestFontBuffer(), { parseCff: (b) => opentype.parse(b) }); tables = readSfnt(compileProject(autohint(p).project)).tables; });

describe('automatic hinting', () => {
  it('is long enough for FreeType to use it', () => { expect(tables.has('fpgm')).toBe(false); expect(tables.get('prep').length).toBeGreaterThan(7); });
  it('says what it said: the same drop-out control, then only a value pushed and taken off', () => {
    const prep = [...tables.get('prep')]; expect(prep.slice(0, 7)).toEqual(SHORT); expect(prep.slice(7)).toEqual([0xB0, 0x00, 0x21]);
  });
  it('gives the same pixels as with the short one', () => {
    const [now, was] = [tables, new Map(tables).set('prep', new Uint8Array(SHORT))].map(t => hintedFont(t)); const n = tables.get('maxp')[4] * 256 + tables.get('maxp')[5];
    [9, 12, 16, 24].forEach((size) => { const [a, b] = [now.at(size), was.at(size)]; expect(a.failed).toBe(b.failed); for (let g = 0; g < n; g++) { expect(a.glyph(g).failed).toBeUndefined(); expect(a.glyph(g)).toEqual(b.glyph(g)); } });
  });
});
