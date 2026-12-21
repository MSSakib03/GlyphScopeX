import { describe, it, expect } from 'vitest';
import * as opentype from 'opentype.js';
import { makeTestFontBuffer } from './fixture.js';
import { openProject, compileProject } from '../src/fontlab/engine/project.js';
import { setMeta } from '../src/fontlab/engine/source.js';
import { readSfnt } from '../src/fontlab/engine/sfnt.js';
import { readCarets } from '../src/fontlab/engine/anchors.js';
import { readGdef } from '../src/fontlab/engine/layoutMerge.js';

const open = (buf) => openProject(buf, { parseCff: (b) => opentype.parse(b) });

describe('ligature carets', () => {
  it('writes the carets into GDEF and classes the glyph as a ligature', async () => {
    let p = await open(makeTestFontBuffer());
    const fi = p.glyphs.findIndex(g => g.name === 'f') >= 0 ? p.glyphs.findIndex(g => g.name === 'f') : 1;
    p = setMeta(p, [fi], { carets: [300] });
    const gdef = readSfnt(compileProject(p)).tables.get('GDEF');
    expect(gdef).toBeTruthy();
    expect(readCarets(gdef).get(fi)).toEqual([300]);
    expect(readGdef(gdef).glyphClasses.get(fi)).toBe(2);
  });
});
