import { describe, it, expect } from 'vitest';
import * as opentype from 'opentype.js';
import { makeTestFontBuffer } from './fixture.js';
import { openProject, compileProject } from '../src/fontlab/engine/project.js';
import { autohint, findZones, hasHinting } from '../src/fontlab/engine/autohint.js';
import { buildFontFile } from '../src/fontlab/labExport.js';
import { readSfnt } from '../src/fontlab/engine/sfnt.js';
import { readMaxp } from '../src/fontlab/engine/tables/basic.js';

const open = (b) => openProject(b, { parseCff: (x) => opentype.parse(x) });

describe('Font Lab: simple hinting', () => {
  it('finds the heights to line up', async () => {
    const p = await open(makeTestFontBuffer());
    const zones = findZones(p);
    expect(zones.find(z => z.name === 'baseline').flat).toBe(0);
  });
  it('gives glyphs programs that snap their heights, with cvt, prep and gasp', async () => {
    const p = await open(makeTestFontBuffer());
    expect(hasHinting(p)).toBe(false);
    const { project, report } = autohint(p);
    expect(report.glyphs).toBeGreaterThan(3);
    const B = project.glyphs.find(g => g.name === 'B');
    const prog = [...B.instructions];
    expect(prog[0]).toBe(0x00); // SVTCA[y]
    expect(prog[prog.length - 1]).toBe(0x30); // IUP[y]
    expect(prog.filter(b => b === 0x3F).length).toBeGreaterThanOrEqual(2); // MIAP on the baseline and the top
    const reopened = await open(compileProject(project));
    expect(hasHinting(reopened)).toBe(true);
    const { tables } = readSfnt(compileProject(project));
    ['cvt ', 'prep', 'gasp'].forEach(t => expect(tables.has(t)).toBe(true));
    const maxp = readMaxp(tables.get('maxp'));
    // NPUSHB, how many, the values: a height or stroke and a point for each MIAP and MIRP that follows
    const [, push, n] = prog; const ops = prog.slice(3 + n, -1);
    expect(push).toBe(0x40);
    expect(ops.every(b => b === 0x3F || b === 0xEC)).toBe(true);
    expect(n).toBe(2 * ops.length);
    expect(maxp.maxStackElements).toBeGreaterThanOrEqual(n);
    expect(maxp.maxSizeOfInstructions).toBeGreaterThanOrEqual(prog.length);
  });
  it('adds hinting when the font is downloaded, and takes it out when asked', async () => {
    const p = await open(makeTestFontBuffer());
    const hinted = await open(await buildFontFile(p, { hinting: 'auto' }));
    expect(hasHinting(hinted)).toBe(true);
    const plain = await open(await buildFontFile(hinted, { hinting: 'none' }));
    expect(hasHinting(plain)).toBe(false);
  });
  it('leaves variable fonts alone', async () => {
    const p = await open(makeTestFontBuffer());
    expect(() => autohint({ ...p, gvarInfo: { axisCount: 1, shared: [] } })).toThrow();
  });
});
