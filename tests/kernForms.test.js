import { describe, it, expect } from 'vitest';
import * as opentype from 'opentype.js';
import { parseEditText, layoutEditText } from '../src/editor/textLine.js';
import { makeTestFontBuffer } from './fixture.js';
import { openProject, compileProject } from '../src/fontlab/engine/project.js';
import { addGlyph } from '../src/fontlab/engine/edits.js';
import { kernFor, setKern, flattenKerning } from '../src/fontlab/engine/kerning.js';
import { getHarfBuzz, layoutLine } from '../src/utils/hb.js';

describe('kerning of forms that stand in for a letter', () => {
  it('kerns a second form of a letter as the letter, unless it has a pair of its own', async () => {
    let p = await openProject(makeTestFontBuffer({ kerning: false }), { parseCff: (b) => opentype.parse(b) }); const hb = await getHarfBuzz(); const adv = p.glyphs.find(g => g.name === 'A').advance;
    p = addGlyph(p, { name: 'A.var1', advance: adv, contours: [[{ x: 0, y: 0, on: true }, { x: 9, y: 90, on: true }, { x: 90, y: 0, on: true }]] });
    p = { ...p, rules: [...(p.rules || []), { kind: 'cycle', feature: 'calt', sets: [['A', 'A.var1']], input: ['A'], output: 'A.var1' }] };
    const width = (q) => layoutLine(hb, compileProject(q), 'AA', { fontSize: q.upm }).width; const plain = width(p);
    const q = setKern(p, 'A', 'A.var1', -40); // dragged on the second form: kept on the letter
    expect(q.design.kerning).toEqual({ 'A|A': -40 }); expect(kernFor(q, 'A.var1', 'A').value).toBe(-40); expect(width(q)).toBeCloseTo(plain - 40);
    const own = setKern(q, 'A', 'A.var1', -10, { exception: true }); expect(width(own)).toBeCloseTo(plain - 10);
    // the glyph being edited is a run of its own in the line: its pairs show too
    const id = q.glyphs.findIndex(g => g.name === 'A'); const line = layoutEditText(parseEditText('A/?A', new Map(), id), q, null, (a, b) => kernFor(q, q.glyphs[a].name, q.glyphs[b].name).value);
    expect(line.items.map(i => i.x)).toEqual([0, adv - 40, (adv - 40) * 2]);
    expect([...flattenKerning(own)].flatMap(([, l]) => l).length).toBe(4);
  });
});
