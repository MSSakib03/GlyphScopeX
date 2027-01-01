// Rules in context of one master only (a layer) beside pairs that move their second glyph and kerning of one language: each master is what its own font is.
import { beforeAll, describe, expect, it } from 'vitest';
import { compileProject } from '../src/fontlab/engine/project.js';
import { applyFea, parseFea } from '../src/fontlab/engine/fea.js';
import { addMaster, buildFromMasters, masterAsProject } from '../src/fontlab/engine/masters.js';
import { getHarfBuzz } from '../src/utils/hb.js';
import { boxFont, shaperOf } from './fea-font.helper.js';

let hb; let f; beforeAll(async () => { hb = await getHarfBuzz(); f = await boxFont('latn'); });
const coded = (p, fea) => { const parsed = parseFea(fea, p); expect(parsed.problems || []).toEqual([]); return applyFea(p, parsed); };
const turned = (p) => ({ ...p, glyphs: [p.glyphs[0], ...p.glyphs.slice(1).reverse()] });
const same = (thin, heavy, texts, langs = [''], from = f) => {
  const a = coded(f, thin); const b = coded(from, heavy); const p = addMaster(a, { name: 'Bold', location: { wght: 700 }, source: b, axis: { tag: 'wght', default: 400 } }).project; const { project, report } = buildFromMasters(p, { family: 'T' });
  const font = new hb.Font(new hb.Face(new hb.Blob(compileProject(project)))); const alone = [a, b].map(x => shaperOf(hb, compileProject(x))); const kept = shaperOf(hb, compileProject(masterAsProject(p, 'Bold', { layout: true })));
  const at = (w, text, lang) => { font.setVariations([new hb.Variation('wght', w)]); const u = new hb.Buffer(); u.addText(text); u.guessSegmentProperties(); if (lang) u.setLanguage(lang); hb.shape(font, u); return u.getGlyphPositions().map(x => [x.xAdvance, x.yAdvance, x.xOffset, x.yOffset]); };
  const bare = (list) => list.map(g => g.slice(1)); // (the numbers of the glyphs differ where they stand in another order)
  for (const text of texts) for (const lang of langs) { expect(['thin', text, lang, at(400, text, lang)]).toEqual(['thin', text, lang, bare(alone[0](text, '', lang))]); const own = ['bold', text, lang, bare(alone[1](text, '', lang))]; expect(['bold', text, lang, at(700, text, lang)]).toEqual(own); expect(['bold', text, lang, bare(kept(text, '', lang))]).toEqual(own); }
  expect(report.layout.skipped).toEqual([]);
};

describe('a master with rules in context of its own', () => {
  const PAIRS = (a, b) => `feature dist { pos A ${a} V <5 0 5 0>; pos [a b] ${b} [c d]; pos c -20 d; } dist;`;
  const ROOM = (n) => `lookup P { pos T ${n} period <0 0 7 0>; pos V ${n} period; } P; lookup Q { pos period -9 A; } Q; feature kern { pos [T V]' lookup P period' lookup Q A; } kern;`;
  const texts = ['AV', 'acd', 'bdc', 'AVA', 'T.A', 'V.A', 'V.T.A', 'AV.A', 'T.V'];
  it('keeps the pairs beside them, with and without a move of the second glyph', () => { same(PAIRS(-40, 30), `${PAIRS(-70, 55)}\n${ROOM(-60)}`, texts); });
  it('in either of the two, or with different ones', () => { same(`${PAIRS(-40, 30)}\n${ROOM(-60)}`, PAIRS(-70, 55), texts); same(`${PAIRS(-40, 30)}\n${ROOM(-60)}`, `${PAIRS(-70, 55)}\n${ROOM(-15)}`, texts); });
  it('also from a font whose glyphs stand in another order', () => { same(PAIRS(-40, 30), `${PAIRS(-70, 55)}\n${ROOM(-60)}`, texts, [''], turned(f)); });
  it('beside kerning of one language, which stays there', () => {
    const LANG = (n, m) => `languagesystem DFLT dflt; languagesystem latn dflt; languagesystem latn TRK;\nfeature kern { pos A V ${n}; script latn; language TRK; pos T a ${m}; } kern;`;
    const ROOMS = 'lookup P { pos T -60; } P; feature dist { pos T\' lookup P period A; } dist;'; same(LANG(-20, -30), `${LANG(-70, -85)}\n${ROOMS}`, ['AV', 'Ta', 'T.A', 'TaT.A'], ['', 'tr', 'de']);
  });
});
