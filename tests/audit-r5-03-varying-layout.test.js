// What stands between letters in a variable font, at each of its masters, is what the font of that master has.
import { beforeAll, describe, expect, it } from 'vitest';
import { compileProject } from '../src/fontlab/engine/project.js';
import { applyFea, parseFea } from '../src/fontlab/engine/fea.js';
import { addMaster, buildFromMasters } from '../src/fontlab/engine/masters.js';
import { getHarfBuzz } from '../src/utils/hb.js';
import { boxFont, shaperOf } from './fea-font.helper.js';

let hb; let f; beforeAll(async () => { hb = await getHarfBuzz(); f = await boxFont('latn'); });
const coded = (p, fea) => applyFea(p, parseFea(fea, p));
const wide = (q) => ({ ...q, glyphs: q.glyphs.map(g => (g.advance ? { ...g, advance: g.advance + 100, contours: g.contours.map(c => c.map(pt => ({ ...pt, x: pt.x > 200 ? pt.x + 100 : pt.x }))) } : g)) });
/** Positions of a text at both masters, in the variable font and in the fonts of the masters. */
const shown = (thin, heavy) => {
  const two = [coded(f, thin), coded(wide(f), heavy)]; const { project, report } = buildFromMasters(addMaster(two[0], { name: 'Bold', location: { wght: 700 }, source: two[1], axis: { tag: 'wght', default: 400 } }).project, { family: 'T' });
  const font = new hb.Font(new hb.Face(new hb.Blob(compileProject(project)))); const alone = two.map(p => shaperOf(hb, compileProject(p)));
  const at = (w, text, lang) => { font.setVariations([new hb.Variation('wght', w)]); const u = new hb.Buffer(); u.addText(text); u.guessSegmentProperties(); if (lang) u.setLanguage(lang); hb.shape(font, u); const p = u.getGlyphPositions(); return u.getGlyphInfos().map((g, i) => [g.codepoint, p[i].xAdvance, p[i].yAdvance, p[i].xOffset, p[i].yOffset]); };
  return { report, same: (text, lang = '') => [400, 700].forEach((w, i) => expect([w, text, lang, at(w, text, lang)]).toEqual([w, text, lang, alone[i](text, '', lang)])) };
};

describe('pairs that move their second glyph', () => {
  it('leave the pairs beside them their own kerning', () => {
    const fea = (a, b) => `feature dist { pos A ${a} V <5 0 5 0>; pos [a b] ${b} [c d]; pos c -20 d; } dist;`; const { same } = shown(fea(-40, 30), fea(-70, 55));
    ['AV', 'acd', 'bdc', 'cd', 'AVA'].forEach(t => same(t));
  });
  it('of classes use up any glyph behind their first one, as a text program does', () => {
    const fea = (n) => `feature dist { pos [a b] ${n} [c d] <0 0 9 0>; } dist;`; const { same } = shown(fea(-40), fea(-90)); ['aac', 'abc', 'aaac', 'eac'].forEach(t => same(t));
  });
});

describe('kerning', () => {
  it('that moves letters up, or the second one, varies whole', () => {
    const fea = (x, y, z) => `feature kern { pos T <0 ${y} ${x} 0> a; pos A ${x} V ${z}; } kern;`; const { same } = shown(fea(-20, 10, 5), fea(-44, 60, 31)); ['Ta', 'AV', 'aT', 'TaAV'].forEach(t => same(t));
  });
  it('of one language varies there and nowhere else', () => {
    const fea = (n, m) => `languagesystem DFLT dflt; languagesystem latn dflt; languagesystem latn TRK; languagesystem latn DEU;\nfeature kern { pos A V ${n}; script latn; language TRK; pos T a ${m}; language DEU exclude_dflt; pos a b ${m}; } kern;`;
    const { same, report } = shown(fea(-20, -30), fea(-70, -85)); expect(report.layout.skipped).toEqual([]);
    ['AV', 'Ta', 'ab'].forEach(t => ['', 'tr', 'de', 'fr'].forEach(l => same(t, l)));
  });
  it('of one script leaves the text of another without', () => {
    const fea = (n) => `languagesystem DFLT dflt; languagesystem latn dflt;\nfeature dist { pos b c -10; } dist; feature kern { script DFLT; pos A V ${n}; } kern;`; const { same } = shown(fea(-20), fea(-70)); same('AV'); same('bc');
  });
});
