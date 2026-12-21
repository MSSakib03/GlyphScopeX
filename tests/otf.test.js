import { describe, it, expect } from 'vitest';
import * as opentype from 'opentype.js';
import { makeTestFontBuffer } from './fixture.js';
import { openProject } from '../src/fontlab/engine/project.js';
import { readSfnt } from '../src/fontlab/engine/sfnt.js';
import { buildOtf } from '../src/fontlab/engine/otf.js';
import { getHarfBuzz } from '../src/utils/hb.js';

const open = (buf) => openProject(buf, { parseCff: (b) => opentype.parse(b) });

describe('OTF (CFF) export', () => {
  it('writes PostScript outlines and keeps the other tables', async () => {
    const p = await open(makeTestFontBuffer());
    const otf = buildOtf(p, opentype);
    const { flavor, tables } = readSfnt(otf);
    expect(flavor).toBe(0x4F54544F);
    expect(tables.has('CFF ')).toBe(true);
    expect(tables.has('glyf')).toBe(false);
    expect(tables.has('GSUB')).toBe(true);
    const f = opentype.parse(otf);
    expect(f.outlinesFormat).toBe('cff');
    expect(f.glyphs.length).toBe(p.glyphs.length);
    const A = f.charToGlyph('A');
    expect(A.name).toBe('A');
    const bb = A.getBoundingBox();
    expect([bb.x1, bb.y1, bb.x2, bb.y2]).toEqual([50, 0, 550, 700]);
    // shaping still uses the font's own rules
    const hb = await getHarfBuzz();
    const font = new hb.Font(new hb.Face(new hb.Blob(otf)));
    const buf = new hb.Buffer(); buf.addText('fi'); buf.guessSegmentProperties(); hb.shape(font, buf);
    expect(buf.getGlyphInfos().map(x => p.glyphs[x.codepoint].name)).toEqual(['f_i']);
    // a reopened project reads it back as CFF
    const q = await open(otf);
    expect(q.source).toBe('cff');
  });
});
