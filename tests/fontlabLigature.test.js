import { describe, it, expect } from 'vitest';
import * as opentype from 'opentype.js';
import { makeTestFontBuffer } from './fixture.js';
import { openProject, compileProject } from '../src/fontlab/engine/project.js';
import { addGlyph } from '../src/fontlab/engine/edits.js';
import { kindOf, planLigatures, makeLigatures, parseSvgName, importSvgSet } from '../src/fontlab/engine/ligature.js';

const open = (buf) => openProject(buf, { parseCff: (b) => opentype.parse(b) });
const rect = '<svg viewBox="0 0 100 100"><rect x="10" y="10" width="80" height="80"/></svg>';

describe('Font Lab: ligatures and conjuncts', () => {
  it('works out the kind of rule from the letters', () => {
    expect(['ক্ষ', 'র্', '্র', '্য', 'ক্', 'রু', 'fi', 'न्त', 'र्'].map(t => kindOf(t).feature))
      .toEqual(['akhn', 'rphf', 'blwf', 'pstf', 'half', 'pres', 'liga', 'akhn', 'rphf']);
  });
  it('knows a letter with the dot below, typed as two characters', () => {
    expect(['\u09A1\u09BC', '\u09AF\u09BC', '\u0921\u093C'].map(t => kindOf(t).feature)).toEqual(['nukt', 'nukt', 'nukt']);
  });
  it('makes glyphs started from their letters, with their rules, that survive a build', async () => {
    let p = await open(makeTestFontBuffer());
    const plan = planLigatures(p, 'AB  AB ∞A');
    expect(plan.map(x => [x.text, x.feature, x.missing.length])).toEqual([['AB', 'liga', 0], ['∞A', 'liga', 1]]);
    const made = makeLigatures(p, plan);
    expect(made.gids).toHaveLength(1);
    const g = made.project.glyphs[made.gids[0]];
    expect(g.contours.length).toBeGreaterThan(0);
    expect(made.project.rules).toEqual([{ kind: 'sub', feature: 'liga', input: ['A', 'B'], output: g.name }]);
    expect(planLigatures(made.project, 'AB')[0].exists).toBe(true);
    p = await open(compileProject(made.project, { forStorage: true }));
    expect(p.rules).toHaveLength(1);
  });
  it('reads what SVG file names stand for', () => {
    expect(parseSvgName('A.svg')).toEqual({ cp: 65 });
    expect(parseSvgName('U+0995 KA.svg')).toEqual({ cp: 0x995 });
    expect(parseSvgName('0995.svg')).toEqual({ cp: 0x995 });
    expect(parseSvgName('face.svg')).toEqual({ name: 'face' });
    expect(parseSvgName('ক্ষ.svg')).toEqual({ seq: 'ক্ষ' });
    expect(parseSvgName('uni0995_uni09CD_uni09B7.svg')).toEqual({ seq: 'ক্ষ' });
    expect(parseSvgName('folder/B.svg')).toEqual({ cp: 66 });
  });
  it('puts many SVGs in place at once, adding characters and ligatures it needs', async () => {
    let p = await open(makeTestFontBuffer());
    p = addGlyph(p, { name: 'spare' });
    const res = importSvgSet(p, [
      { name: 'A.svg', text: rect }, { name: 'U+0995.svg', text: rect }, { name: 'AB.svg', text: rect },
      { name: 'ক্ষ.svg', text: rect }, { name: 'spare.svg', text: rect }, { name: 'empty.svg', text: '<svg/>' },
    ]);
    expect(res.done).toBe(5);
    expect(res.skipped).toEqual(['empty.svg']);
    const q = res.project;
    expect(q.glyphs.some(g => g.unicodes.includes(0x995) && g.contours.length)).toBe(true);
    expect([0x9CD, 0x9B7].every(cp => q.glyphs.some(g => g.unicodes.includes(cp)))).toBe(true);
    expect(q.rules.map(r => r.feature)).toEqual(['akhn']);
    // a plain ASCII name is a glyph name, not a sequence
    expect(q.glyphs.some(g => g.name === 'AB' && g.contours.length)).toBe(true);
    const lig = q.glyphs.find(g => g.name === q.rules.find(r => r.feature === 'akhn').output);
    expect(lig.contours.length).toBe(1);
    // the same sequence again goes to the glyph already made
    const again = importSvgSet(q, [{ name: 'ক্ষ.svg', text: rect }]);
    expect(again.added).toBe(0);
    expect(again.project.rules).toHaveLength(1);
  });
});
