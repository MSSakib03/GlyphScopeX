import { describe, it, expect } from 'vitest';
import * as opentype from 'opentype.js';
import { createFont, METRIC_PRESETS } from '../src/fontlab/engine/newFont.js';
import { compileProject, openProject } from '../src/fontlab/engine/project.js';
import { setMeta } from '../src/fontlab/engine/source.js';
import { readCarets, gdefWithDesign } from '../src/fontlab/engine/gdef.js';
import { readGdef } from '../src/fontlab/engine/layoutMerge.js';

const parseCff = (b) => opentype.parse(b);

describe('glyph classes and ligature carets', () => {
  it('writes carets and classes into GDEF and reads them back', async () => {
    let p = await createFont({ family: 'Carets', upm: 1000, metrics: METRIC_PRESETS.latin, cps: [0x66, 0x69, 0x301], opentype, parseCff });
    const f = p.glyphs.findIndex(g => g.unicodes.includes(0x66));
    const acute = p.glyphs.findIndex(g => g.unicodes.includes(0x301));
    p = setMeta(p, [f], { carets: [300], gdef: 'ligature' });
    p = setMeta(p, [acute], { gdef: 'mark' });
    const gdef = gdefWithDesign(p, null);
    expect(readCarets(gdef).get(f)).toEqual([300]);
    const back = await openProject(compileProject(p), { parseCff });
    const classes = readGdef(back.raw.GDEF).glyphClasses;
    expect(classes.get(f)).toBe(2);
    expect(classes.get(acute)).toBe(3);
    expect(readCarets(back.raw.GDEF).get(f)).toEqual([300]);
  });
});

describe('kerning groups for accented letters', () => {
  it('puts À and Á with A on both sides', async () => {
    const { groupAccented } = await import('../src/fontlab/engine/kernGroups.js');
    const { kernGroupOf } = await import('../src/fontlab/engine/source.js');
    const p = await createFont({ family: 'K', upm: 1000, metrics: METRIC_PRESETS.latin, cps: [0x41, 0xC0, 0xC1, 0x42], opentype, parseCff });
    const res = groupAccented(p);
    const name = (cp) => p.glyphs.find(g => g.unicodes.includes(cp)).name;
    expect(res.groups).toBe(1);
    expect(kernGroupOf(res.project, name(0xC1), 'left')).toBe('A');
    expect(kernGroupOf(res.project, name(0xC0), 'right')).toBe('A');
    expect(kernGroupOf(res.project, name(0x42), 'left')).toBe('');
  });
});

describe('PANOSE from the font', () => {
  it('reads the weight and a monospaced font', async () => {
    const { guessPanose } = await import('../src/fontlab/engine/panose.js');
    const p = await createFont({ family: 'P', upm: 1000, metrics: METRIC_PRESETS.latin, cps: [0x41, 0x42], opentype, parseCff });
    const bold = { ...p, os2: { ...p.os2, usWeightClass: 700 }, glyphs: p.glyphs.map(g => ({ ...g, advance: 600 })) };
    const pan = guessPanose(bold);
    expect(pan[0]).toBe(2);
    expect(pan[2]).toBe(8);
    expect(pan[3]).toBe(9);
  });
});
