import { describe, it, expect } from 'vitest';
import * as opentype from 'opentype.js';
import { makeTestFontBuffer } from './fixture.js';
import { openProject, compileProject, glyphBounds } from '../src/fontlab/engine/project.js';
import { setKernGroup } from '../src/fontlab/engine/source.js';
import { setKern, kernFor, flattenKerning } from '../src/fontlab/engine/kerning.js';
import { autoSpace, opticalKern, sideProfile } from '../src/fontlab/engine/spacing.js';
import { renameGlyph } from '../src/fontlab/engine/edits.js';
import { getHarfBuzz } from '../src/utils/hb.js';

const open = (buf) => openProject(buf, { parseCff: (b) => opentype.parse(b) });
const gid = (p, n) => p.glyphs.findIndex(g => g.name === n);
const advances = async (buffer, text) => {
  const hb = await getHarfBuzz();
  const font = new hb.Font(new hb.Face(new hb.Blob(buffer)));
  const buf = new hb.Buffer(); buf.addText(text); buf.guessSegmentProperties(); hb.shape(font, buf);
  return buf.getGlyphPositions().map(x => x.xAdvance);
};

describe('kerning with groups', () => {
  it('applies group pairs and lets exceptions win, and reaches the font', async () => {
    let p = await open(makeTestFontBuffer({ kerning: false }));
    p = setKernGroup(p, 'A', 'left', 'A'); p = setKernGroup(p, 'B', 'left', 'A');
    p = setKern(p, 'A', 'V', -60); // goes on the group @kern1.A
    expect(Object.keys(p.design.kerning)).toEqual(['@kern1.A|V']);
    p = setKern(p, 'B', 'V', -20, { exception: true });
    expect(kernFor(p, 'A', 'V').value).toBe(-60);
    expect(kernFor(p, 'B', 'V')).toEqual({ value: -20, key: 'B|V' });
    const flat = flattenKerning(p);
    expect(flat.get(gid(p, 'A'))).toEqual([[gid(p, 'V'), -60]]);
    expect(flat.get(gid(p, 'B'))).toEqual([[gid(p, 'V'), -20]]);
    const adv = await advances(compileProject(p), 'AVBV');
    expect(adv[0]).toBe(600 - 60);
    expect(adv[2]).toBe(600 - 20);
    // saved and opened again
    const q = await open(compileProject(p, { forStorage: true }));
    expect(kernFor(q, 'A', 'V').value).toBe(-60);
    // renaming keeps pairs
    const r = renameGlyph(q, gid(q, 'V'), 'Vee');
    expect(kernFor(r, 'A', 'Vee').value).toBe(-60);
  });
});

describe('optical spacing', () => {
  it('reads side profiles and spaces glyphs like the reference', async () => {
    const p = await open(makeTestFontBuffer());
    const prof = sideProfile(p, gid(p, 'A'), 0, 500);
    // a triangle: deeper on the left at the bottom than at the top
    expect(prof.rows[0].left).toBeLessThan(prof.rows[prof.rows.length - 1].left);
    const { project, changed } = autoSpace(p, [gid(p, 'A'), gid(p, 'f')], { ref: gid(p, 'B') });
    expect(changed).toEqual([gid(p, 'A'), gid(p, 'f')]);
    const bf = glyphBounds(project, gid(project, 'f'));
    // f is a box like B: it gets B's bearings
    expect(Math.round(bf.xMin)).toBe(100);
    expect(project.glyphs[gid(project, 'f')].advance - Math.round(bf.xMax)).toBe(100);
  });
  it('kerns a pair to a target gap', async () => {
    const p = await open(makeTestFontBuffer());
    const k = opticalKern(p, gid(p, 'A'), gid(p, 'V'), { target: 100 });
    expect(k).toBeLessThan(0);
  });
});
