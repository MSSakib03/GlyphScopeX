import { describe, it, expect } from 'vitest';
import * as opentype from 'opentype.js';
import { makeTestFontBuffer } from './fixture.js';
import { openProject, compileProject } from '../src/fontlab/engine/project.js';
import { addGlyph, setOutline } from '../src/fontlab/engine/edits.js';
import { createFont, METRIC_PRESETS } from '../src/fontlab/engine/newFont.js';
import { buildRuleTables } from '../src/fontlab/engine/rules.js';
import { getName } from '../src/fontlab/engine/tables/name.js';
import { readSfnt } from '../src/fontlab/engine/sfnt.js';
import { getHarfBuzz, layoutLine } from '../src/utils/hb.js';

const parseCff = (b) => opentype.parse(b);
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const BANGLA = [...range(0x0980, 0x09FE).filter(cp => /\p{Script=Bengali}/u.test(String.fromCodePoint(cp))), 0x0964, 0x0965];
const open = (b) => openProject(b, { parseCff });
const names = async (buf, text) => {
  const hb = await getHarfBuzz(); const p = await open(buf);
  return layoutLine(hb, buf, text, { fontSize: p.upm }).glyphs.map(g => p.glyphs[g.id].name);
};
const square = [[{ x: 50, y: 0, on: true }, { x: 450, y: 0, on: true }, { x: 450, y: 400, on: true }, { x: 50, y: 400, on: true }]];

describe('Font Lab: a new font', () => {
  it('starts with named, measured, empty glyphs and the glyphs every font needs', async () => {
    const cps = [...range(0x20, 0x7E), ...BANGLA];
    const p = await createFont({ family: 'Nirob', style: 'Bold', upm: 2048, metrics: METRIC_PRESETS.bangla, cps, opentype, parseCff });
    expect(p.upm).toBe(2048);
    expect(p.os2.sxHeight).toBe(Math.round(520 * 2.048));
    expect(p.os2.usWeightClass).toBe(700);
    expect([1, 2, 4, 6].map(id => getName(p.names, id))).toEqual(['Nirob', 'Bold', 'Nirob Bold', 'Nirob-Bold']);
    const by = (cp) => p.glyphs.find(g => g.unicodes.includes(cp));
    expect(by(0x0995).contours).toEqual([]);
    expect(by(0x09C1).advance).toBe(0); // a vowel sign under the letter starts with no width
    expect(by(0x200D).advance).toBe(0);
    expect(by(0x25CC).contours.length).toBeGreaterThan(4);
    expect(p.glyphs[0].contours.length).toBe(2);
    const back = await open(compileProject(p));
    expect(back.glyphs.length).toBe(p.glyphs.length);
    expect(readSfnt(compileProject(p)).tables.has('glyf')).toBe(true);
  });
});

describe('Font Lab: rules you write', () => {
  it('adds ligatures, conjuncts and kerning that HarfBuzz uses, and keeps them editable in a saved project', async () => {
    let p = await createFont({ family: 'Rules', upm: 1000, metrics: METRIC_PRESETS.bangla, cps: BANGLA.concat([0x66, 0x69, 0x41, 0x56]), opentype, parseCff });
    // draw a few glyphs so they have widths and shapes
    ['uni0995', 'uni09B7', 'uni09CD', 'f', 'i', 'A', 'V'].forEach(n => { const gid = p.glyphs.findIndex(g => g.name === n || g.unicodes.includes({ f: 0x66, i: 0x69, A: 0x41, V: 0x56 }[n])); p = setOutline(p, gid, { contours: square }); });
    p = addGlyph(p, { name: 'ka_ssa', contours: square, advance: 600 });
    p = addGlyph(p, { name: 'f_i', contours: square, advance: 600 });
    const nameOf = (cp) => p.glyphs.find(g => g.unicodes.includes(cp)).name;
    p = { ...p, rules: [
      { kind: 'sub', feature: 'akhn', input: [nameOf(0x0995), nameOf(0x09CD), nameOf(0x09B7)], output: 'ka_ssa' },
      { kind: 'sub', feature: 'liga', input: [nameOf(0x66), nameOf(0x69)], output: 'f_i' },
      { kind: 'kern', feature: 'kern', input: [nameOf(0x41), nameOf(0x56)], value: -70 },
      { kind: 'sub', feature: 'liga', input: ['nothere'], output: 'f_i' },
    ] };
    expect(buildRuleTables(p).problems).toEqual([{ index: 3, message: 'Not in the font: nothere' }]);
    const ttf = compileProject(p);
    expect(await names(ttf, 'ক্ষ')).toEqual(['ka_ssa']);
    expect(await names(ttf, 'ক্ষি')).toEqual(['uni09BF', 'ka_ssa']);
    expect(await names(ttf, 'fi')).toEqual(['f_i']);
    const hb = await getHarfBuzz();
    const av = layoutLine(hb, ttf, 'AV', { fontSize: 1000 }).glyphs;
    expect(av[1].x - av[0].x).toBe(p.glyphs.find(g => g.unicodes.includes(0x41)).advance - 70);
    // saved: rules stay separate and come back as rules, not twice
    const stored = await open(compileProject(p, { forStorage: true }));
    expect(stored.rules).toHaveLength(4);
    expect(stored.raw.GSXr).toBeUndefined();
    expect(await names(compileProject(stored), 'fi')).toEqual(['f_i']);
    expect(readSfnt(ttf).tables.has('GSXr')).toBe(false);
  });
  it('joins rules to a font’s own layout', async () => {
    let p = await open(makeTestFontBuffer());
    p = addGlyph(p, { name: 'A.alt', contours: square });
    p = { ...p, rules: [{ kind: 'sub', feature: 'liga', input: ['A'], output: 'A.alt' }] };
    const ttf = compileProject(p);
    expect(await names(ttf, 'fiA')).toEqual(['f_i', 'A.alt']);
  });
});
