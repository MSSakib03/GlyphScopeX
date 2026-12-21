import { describe, it, expect } from 'vitest';
import * as opentype from 'opentype.js';
import { makeTestFontBuffer } from './fixture.js';
import { openProject } from '../src/fontlab/engine/project.js';
import { transformGlyphs } from '../src/fontlab/engine/edits.js';
import { applyBatch, familyExtent, fixAllProblems } from '../src/fontlab/engine/batch.js';
import { checkProject } from '../src/fontlab/engine/health.js';
import { getName } from '../src/fontlab/engine/tables/name.js';

const open = (b) => openProject(b, { parseCff: (x) => opentype.parse(x) });

describe('Font Lab: many fonts at once', () => {
  it('gives every font the same line spacing, fitting the tallest and deepest glyph of all', async () => {
    const a = await open(makeTestFontBuffer());
    let b = await open(makeTestFontBuffer());
    b = transformGlyphs(b, [4], { sy: 1.5, dy: -100 });
    const ext = familyExtent([a, b]);
    expect(ext.top).toBe(950);
    expect(ext.bottom).toBe(-100);
    const ops = { spacing: { ...ext, lineGap: 0, upm: 1000 } };
    const [pa, pb] = [a, b].map(p => applyBatch(p, ops).project);
    [pa, pb].forEach(p => {
      expect([p.hhea.ascender, p.hhea.descender, p.os2.sTypoAscender, p.os2.usWinAscent, p.os2.usWinDescent]).toEqual([950, -100, 950, 950, 100]);
      expect(p.os2.fsSelection & 128).toBe(128);
    });
  });
  it('renames the family keeping each style, and sets version, vendor, names and embedding', async () => {
    const p = await open(makeTestFontBuffer());
    const { project, changes } = applyBatch(p, { family: 'House Sans', version: '2.5', vendor: 'ABC', names: { 9: 'MS Sakib', 13: '' }, fsType: 8 });
    expect(getName(project.names, 1)).toBe('House Sans');
    expect(getName(project.names, 2)).toBe('Regular');
    expect(getName(project.names, 5)).toBe('Version 2.500');
    expect(project.head.fontRevision).toBe(2.5);
    expect(project.os2.achVendID).toBe('ABC ');
    expect(getName(project.names, 9)).toBe('MS Sakib');
    expect(project.os2.fsType).toBe(8);
    expect(changes).toEqual(['family name', 'vendor', 'version', 'names', 'embedding']);
  });
  it('fixes what Check recommends', async () => {
    let p = await open(makeTestFontBuffer());
    p = transformGlyphs(p, [4], { sy: 2 }); // B now reaches above the Windows limit
    const before = checkProject(p).filter(i => i.severity === 'error').length;
    expect(before).toBeGreaterThan(0);
    expect(checkProject(fixAllProblems(p)).filter(i => i.severity === 'error').length).toBeLessThan(before);
  });
});
