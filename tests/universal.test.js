import { describe, it, expect } from 'vitest';
import * as opentype from 'opentype.js';
import { createFont, METRIC_PRESETS } from '../src/fontlab/engine/newFont.js';
import { compileProject } from '../src/fontlab/engine/project.js';
import { getHarfBuzz } from '../src/utils/hb.js';
import { joiningType, makeJoiningForms } from '../src/fontlab/engine/joining.js';
import { testJoining, testConjuncts, clusterScriptsOf, clusterList, viramaOf } from '../src/fontlab/engine/conjuncts.js';
import { kindOf } from '../src/fontlab/engine/ligature.js';
import { ruleScriptsOf } from '../src/fontlab/engine/rules.js';

const parseCff = (b) => opentype.parse(b);
const box = (p) => ({ ...p, glyphs: p.glyphs.map((g, i) => (i && g.unicodes.length && !g.contours.length ? { ...g, contours: [[{ x: 50, y: 0, on: true }, { x: 50, y: 500, on: true }, { x: 400, y: 500, on: true }, { x: 400, y: 0, on: true }]] } : g)) });

describe('joining scripts', () => {
  it('knows joining types', () => {
    expect(joiningType(0x0628)).toBe('D'); // beh
    expect(joiningType(0x0627)).toBe('R'); // alef
    expect(joiningType(0x0621)).toBe('U'); // hamza
    expect(joiningType(0x41)).toBe('U');
    expect(joiningType(0x07CA)).toBe('D'); // N'Ko a
  });
  it('makes positional forms that the shaper picks', async () => {
    let p = await createFont({ family: 'J', upm: 1000, metrics: METRIC_PRESETS.latin, cps: [0x0628, 0x0627, 0x0621, 0x200D], opentype, parseCff });
    p = box(p);
    const hb = await getHarfBuzz();
    const before = testJoining(hb, compileProject(p), p);
    expect(before.find(r => r.cp === 0x0628).missing).toEqual(['init', 'medi', 'fina']);
    const res = makeJoiningForms(p);
    expect(res.added).toBe(4); // beh: init medi fina; alef: fina
    expect(ruleScriptsOf(res.project)).toContain('arab');
    const after = testJoining(hb, compileProject(res.project), res.project);
    expect(after.every(r => r.status === 'ok')).toBe(true);
    expect(after.find(r => r.cp === 0x0628).glyphs.join(' ')).toMatch(/init.*medi.*fina/);
  });
});

describe('clusters in any virama script', () => {
  it('finds viramas and sorts rules', () => {
    expect(viramaOf('क्ष')).toBe(0x094D);
    expect(viramaOf('ស្ដ')).toBe(0x17D2);
    expect(kindOf('्र').feature).toBe('blwf');
    expect(kindOf('क्ष').feature).toBe('akhn');
    expect(kindOf('្ដ').feature).toBe('blwf'); // Khmer subscript
    expect(kindOf('لا').feature).toBe('rlig');
    expect(kindOf('fi').feature).toBe('liga');
  });
  it('tests Devanagari clusters made from the font’s consonants', async () => {
    let p = await createFont({ family: 'D', upm: 1000, metrics: METRIC_PRESETS.latin, cps: [0x0915, 0x0937, 0x094D, 0x25CC], opentype, parseCff });
    p = box(p);
    expect(clusterScriptsOf(p).map(s => s.id)).toEqual(['Deva']);
    const list = clusterList(p, 'Deva');
    expect(list).toContain('क्ष');
    const hb = await getHarfBuzz();
    const r = testConjuncts(hb, compileProject(p), p, ['क्ष']);
    expect(r[0].status).toBe('broken');
  });
});

describe('half and below forms', () => {
  it('half forms make every Devanagari pair shape without the virama', async () => {
    const { makeClusterForms } = await import('../src/fontlab/engine/conjuncts.js');
    let p = await createFont({ family: 'H', upm: 1000, metrics: METRIC_PRESETS.latin, cps: [0x0915, 0x0916, 0x0930, 0x094D, 0x25CC], opentype, parseCff });
    p = box(p);
    const res = makeClusterForms(p, 'Deva');
    expect(res.kind).toBe('half');
    expect(res.rules).toBe(4); // ka, kha half forms; ra's reph and below form
    const hb = await getHarfBuzz();
    const r = testConjuncts(hb, compileProject(res.project), res.project, ['क्ख', 'ख्क', 'र्क', 'क्र']);
    expect(r.map(x => x.status)).toEqual(['ok', 'ok', 'ok', 'ok']);
    expect(r[0].glyphs.join(' ')).toMatch(/\.half/);
  });
  it('below forms make Khmer pairs stack', async () => {
    const { makeClusterForms } = await import('../src/fontlab/engine/conjuncts.js');
    let p = await createFont({ family: 'K', upm: 1000, metrics: METRIC_PRESETS.latin, cps: [0x1780, 0x1781, 0x17D2, 0x25CC], opentype, parseCff });
    p = box(p);
    const res = makeClusterForms(p, 'Khmr');
    expect(res.kind).toBe('below');
    const hb = await getHarfBuzz();
    const r = testConjuncts(hb, compileProject(res.project), res.project, ['ក្ខ']);
    expect(r[0].status).toBe('ok');
  });
});
