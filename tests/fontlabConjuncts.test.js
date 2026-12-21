import { describe, it, expect } from 'vitest';
import * as opentype from 'opentype.js';
import { openProject, compileProject } from '../src/fontlab/engine/project.js';
import { testConjuncts, hasBangla, makeConjunct, BANGLA_CONJUNCTS } from '../src/fontlab/engine/conjuncts.js';
import { planLigatures, makeLigatures } from '../src/fontlab/engine/ligature.js';
import { getHarfBuzz } from '../src/utils/hb.js';

const box = (x1, y1, x2, y2) => { const p = new opentype.Path(); p.moveTo(x1, y1); p.lineTo(x2, y1); p.lineTo(x2, y2); p.lineTo(x1, y2); p.close(); return p; };
/** A tiny font with ক, ষ, hasanta and the dotted circle, and no rules. */
const banglaFont = () => {
  const g = (name, unicode, path, advanceWidth = 600) => new opentype.Glyph({ name, unicode, advanceWidth, path });
  const glyphs = [
    g('.notdef', undefined, box(50, 0, 450, 700), 500),
    g('ka', 0x995, box(50, 0, 550, 600)),
    g('ssa', 0x9B7, box(50, 0, 500, 600)),
    g('hasanta', 0x9CD, box(-200, -200, -100, -100), 0),
    g('dottedcircle', 0x25CC, box(100, 100, 400, 400)),
  ];
  return new opentype.Font({ familyName: 'Test Bangla', styleName: 'Regular', unitsPerEm: 1000, ascender: 800, descender: -200, glyphs }).toArrayBuffer();
};

describe('Font Lab: Bangla conjunct test', () => {
  it('has a long list of everyday conjuncts, each once', () => {
    expect(BANGLA_CONJUNCTS.length).toBeGreaterThan(250);
    expect(new Set(BANGLA_CONJUNCTS).size).toBe(BANGLA_CONJUNCTS.length);
    expect(BANGLA_CONJUNCTS.every(t => t.includes('\u09CD'))).toBe(true);
  });
  it('finds a conjunct that doesn’t join, and joins it with a new glyph and rule', async () => {
    const hb = await getHarfBuzz();
    let p = await openProject(banglaFont(), { parseCff: (b) => opentype.parse(b) });
    expect(hasBangla(p)).toBe(true);
    const [before, lacking] = testConjuncts(hb, compileProject(p), p, ['ক্ষ', 'ক্ত']);
    expect(before.status).toBe('broken');
    expect(before.glyphs).toContain('hasanta');
    expect(lacking.status).toBe('missing');
    const made = makeConjunct(p, before);
    p = made.project;
    expect(p.glyphs[made.gid].name).toBe('ka_ssa');
    expect(p.glyphs[made.gid].contours.length).toBe(2); // ক and ষ, without the hasanta
    const [after] = testConjuncts(hb, compileProject(p), p, ['ক্ষ']);
    expect(after.status).toBe('ok');
    expect(after.glyphs).toEqual(['ka_ssa']);
  });
  it('joins a conjunct the font only half joins, from the glyphs the font leaves', async () => {
    const hb = await getHarfBuzz();
    let p = await openProject(banglaFont(), { parseCff: (b) => opentype.parse(b) });
    // the font itself joins ক্ষ, but not ক্ষ্ক
    p = makeLigatures(p, planLigatures(p, 'ক্ষ')).project;
    const [half] = testConjuncts(hb, compileProject(p), p, ['ক্ষ্ক']);
    expect(half.status).toBe('broken');
    expect(half.glyphs).toEqual(['ka_ssa', 'hasanta', 'ka']);
    p = makeConjunct(p, half).project;
    const [after] = testConjuncts(hb, compileProject(p), p, ['ক্ষ্ক']);
    expect(after.status).toBe('ok');
  });
});
