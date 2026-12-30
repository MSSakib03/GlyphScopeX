// Feature code of a font some glyphs of which were deleted: it names only glyphs that are there, and applying it takes nothing away of what was said of the others.
import { beforeAll, describe, expect, it } from 'vitest';
import { applyFea, parseFea, projectToFea } from '../src/fontlab/engine/fea.js';
import { setKern } from '../src/fontlab/engine/kerning.js';
import { setGroup, setKernGroup } from '../src/fontlab/engine/source.js';
import { addAnchorClass, newAnchorClass, setAnchors } from '../src/fontlab/engine/anchors.js';
import { clearGlyphs } from '../src/fontlab/engine/edits.js';
import { boxFont } from './fea-font.helper.js';

let latin; beforeAll(async () => { latin = await boxFont('latn'); });
const without = (p, ...names) => clearGlyphs(p, names.map(n => p.glyphs.findIndex(g => g.name === n)));
const made = () => {
  let p = setKern(setKern(latin, 'T', 'A', -40), 'V', 'A', -30); p = setKernGroup(setKernGroup(setGroup(p, '@caps', ['A', 'T', 'V']), 'a', 'left', 'round'), 'c', 'left', 'round'); p = setKern(p, 'a', 'V', -12);
  const c = newAnchorClass('top'); p = setAnchors(setAnchors(addAnchorClass(p, c), c.id, 'marks', [['acutecomb', [10, 500]], ['gravecomb', [12, 500]]]), c.id, 'bases', [['a', [250, 500]], ['c', [240, 500]]]);
  const sub = (input, output, more) => ({ kind: 'sub', feature: 'liga', input, output, ...more });
  return { ...p, rules: [sub(['T', 'f'], 'f_f'), sub(['f', 'f'], 'f_f'), { kind: 'ctx', feature: 'calt', backtrack: [['A', 'T']], input: [['a', 'c']], output: ['a.alt', 'c.alt'], lookahead: [] }] };
};
const same = (p) => ({ kerning: p.design.kerning, groups: Object.fromEntries(Object.entries(p.design.groups).map(([n, l]) => [n, l.slice().sort()])), rules: p.rules.map(r => JSON.stringify(r)).sort(), anchors: p.anchors, lookups: (p.design.lookups || []).filter(l => l.items) });

describe('feature code after a letter was deleted', () => {
  it('names no glyph that is not in the font, and the rest acts on', () => {
    const p = without(made(), 'T', 'c'); const code = projectToFea(p); expect(parseFea(code, p).problems).toEqual([]);
    expect(code).toMatch(/pos V A -30;/); expect(code).toMatch(/sub A a' by a\.alt;/); expect(code.replace(/#.*/g, '')).not.toMatch(/\b[Tc]\b/); expect(code).toMatch(/kept as they are.*T f/);
  });
  it('gives everything back when it is applied', () => {
    const whole = made(); const p = without(whole, 'T', 'c'); expect(same(applyFea(p, parseFea(projectToFea(p), p)))).toEqual(same(p));
    // a change beside it, and a line taken out
    const code = projectToFea(p); const q = applyFea(p, parseFea(code.replace('pos V A -30', 'pos V A -33'), p)); expect(q.design.kerning).toEqual({ ...p.design.kerning, 'V|A': -33 });
    expect(applyFea(p, parseFea(code.replace(/sub A a' by a\.alt;/, ''), p)).rules).toHaveLength(2);
  });
  it('keeps lookups of code whole too', () => {
    const own = "lookup up { sub a by a.alt; sub c by c.alt; } up; lookup gone { sub T by A; } gone; feature calt { sub A [a c]' lookup up b; } calt; feature ss01 { lookup gone; } ss01;";
    const p = applyFea(latin, parseFea(own, latin)); const less = without(p, 'T', 'c'); const code = projectToFea(less); expect(parseFea(code, less).problems).toEqual([]);
    const back = applyFea(less, parseFea(code, less)); expect(same({ anchors: [], ...back })).toEqual(same({ anchors: [], ...less }));
  });
});
