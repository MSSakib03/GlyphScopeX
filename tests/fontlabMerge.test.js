import { describe, it, expect } from 'vitest';
import * as opentype from 'opentype.js';
import { makeTestFontBuffer } from './fixture.js';
import { openProject, compileProject } from '../src/fontlab/engine/project.js';
import { mergeFonts, groupCharacters, matchScale, kernAsGposFile } from '../src/fontlab/engine/merge.js';
import { readKernPairs, kernToGpos, readLayout, mergeGdef, readGdef } from '../src/fontlab/engine/layoutMerge.js';
import { readSfnt, writeSfnt } from '../src/fontlab/engine/sfnt.js';
import { subsetFont, getHarfBuzz, layoutLine } from '../src/utils/hb.js';

const parseCff = (b) => opentype.parse(b);
const open = (b) => openProject(b, { parseCff });
/** The fixture with an old-style kern table: A V −80. */
const withKern = () => {
  const { tables, flavor } = readSfnt(makeTestFontBuffer());
  const k = new Uint8Array(4 + 14 + 6);
  const v = new DataView(k.buffer);
  v.setUint16(2, 1); // version 0, one subtable
  v.setUint16(6, 20); v.setUint16(8, 1); // length, horizontal format 0
  v.setUint16(10, 1); // one pair
  v.setUint16(18, 2); v.setUint16(20, 3); v.setInt16(22, -80);
  tables.set('kern', k);
  return writeSfnt(tables, flavor);
};
const shapeNames = async (buf, text) => {
  const hb = await getHarfBuzz();
  const p = await open(buf);
  const line = layoutLine(hb, buf, text, { fontSize: p.upm });
  return { names: line.glyphs.map(g => p.glyphs[g.id].name), line };
};

describe('Font Lab: joining layout tables', () => {
  it('turns an old kern table into GPOS kerning that shapes the same', async () => {
    const buf = withKern();
    const kern = readSfnt(buf).tables.get('kern');
    expect([...readKernPairs(kern)]).toEqual([[(2 << 16) | 3, -80]]);
    const gpos = kernToGpos(kern);
    const L = readLayout(gpos, 'GPOS');
    expect(L.features.map(f => f.tag)).toEqual(['kern']);
    expect(L.lookups).toHaveLength(1);
    expect(L.lookups[0].type).toBe(2);
    const converted = kernAsGposFile(buf);
    expect(readSfnt(converted).tables.has('kern')).toBe(false);
    const hb = await getHarfBuzz();
    const plain = layoutLine(hb, makeTestFontBuffer(), 'AV', { fontSize: 1000 });
    const after = layoutLine(hb, converted, 'AV', { fontSize: 1000 });
    expect(after.glyphs[1].x).toBe(plain.glyphs[1].x - 80);
  });
  it('joins GDEF classes, moving the second font’s glyphs and mark classes', () => {
    const w = (classes) => {
      // tiny GDEF: version 1.0 with a glyph ClassDef format 2
      const entries = Object.entries(classes);
      const bytes = new Uint8Array(12 + 4 + entries.length * 6);
      const v = new DataView(bytes.buffer);
      v.setUint16(0, 1); v.setUint16(4, 12);
      v.setUint16(12, 2); v.setUint16(14, entries.length);
      entries.forEach(([g, c], i) => { v.setUint16(16 + i * 6, +g); v.setUint16(18 + i * 6, +g); v.setUint16(20 + i * 6, c); });
      return bytes;
    };
    const { bytes } = mergeGdef(w({ 3: 3 }), w({ 1: 1, 2: 3 }), 10);
    expect([...readGdef(bytes).glyphClasses]).toEqual([[3, 3], [11, 1], [12, 3]]);
  });
});

describe('Font Lab: joining fonts', () => {
  it('takes characters with their ligatures and kerning, scaled to the first font', async () => {
    const a = await open(makeTestFontBuffer());
    const bBuf = withKern();
    const b = await open(bBuf);
    const groups = groupCharacters(a, b);
    expect(groups.map(g => g.id)).toEqual(['latin', 'common']);
    expect(groups[0].shared.length).toBe(groups[0].cps.length);
    expect(matchScale(a, b, 'em')).toBe(1);
    const take = ['A', 'V', 'f', 'i'].map(c => c.codePointAt(0));
    const { project, report } = await mergeFonts(a, bBuf, { take, scale: 1.5, family: 'Joined', parseCff, subsetFont });
    expect(report.characters).toBe(4);
    expect(report.replaced).toBe(4);
    const out = compileProject(project);
    const { names: lig } = await shapeNames(out, 'fi');
    expect(lig).toEqual(['f_i.b']);
    const { names, line } = await shapeNames(out, 'AV');
    expect(names).toEqual(['A.b', 'V.b']);
    // kerning came along, scaled with the glyphs: A's advance less 80 × 1.5
    const p = await open(out);
    const A = p.glyphs.findIndex(g => g.name === 'A.b');
    expect(line.glyphs[1].x - line.glyphs[0].x).toBe(p.glyphs[A].advance - 120);
    expect(p.glyphs[A].advance).toBe(Math.round(a.glyphs[2].advance * 1.5));
    // B and space still come from the first font
    const { names: kept } = await shapeNames(out, 'B ');
    expect(kept).toEqual(['B', 'space']);
    expect(p.names.find(r => r.nameID === 1 && r.platformID === 3).value).toBe('Joined');
  });
});
