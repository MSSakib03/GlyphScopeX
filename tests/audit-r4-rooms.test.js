// Kerning of three letters beside other feature code of three letters, and beside code added after a master came from another font.
import { beforeAll, describe, expect, it } from 'vitest';
import { compileProject } from '../src/fontlab/engine/project.js';
import { applyFea, parseFea, projectToFea } from '../src/fontlab/engine/fea.js';
import { contextLookups, setKernIn } from '../src/fontlab/engine/contextKern.js';
import { addMaster, buildFromMasters, masterAsProject } from '../src/fontlab/engine/masters.js';
import { getHarfBuzz } from '../src/utils/hb.js';
import { boxFont, shaperOf } from './fea-font.helper.js';

let hb; let f; beforeAll(async () => { hb = await getHarfBuzz(); f = await boxFont('latn'); });
const coded = (p, fea) => applyFea(p, parseFea(fea, p));
const wide = (q) => ({ ...q, glyphs: q.glyphs.map(g => (g.advance ? { ...g, advance: g.advance + 100, contours: g.contours.map(c => c.map(pt => ({ ...pt, x: pt.x > 200 ? pt.x + 100 : pt.x }))) } : g)) });
/** (text, weight) → the advances of a variable font. */
const varying = (project) => { const font = new hb.Font(new hb.Face(new hb.Blob(compileProject(project)))); return (text, w) => { font.setVariations([new hb.Variation('wght', w)]); const u = new hb.Buffer(); u.addText(text); u.guessSegmentProperties(); hb.shape(font, u); return u.getGlyphPositions().map(x => x.xAdvance); }; };

describe('a lookup added after a master came from another font', () => {
  it('comes in that master too, and its rooms of three letters stand as they were, once', () => {
    const base = setKernIn(coded(f, "feature kern { pos c' -5 a b; } kern;"), 'T', 'period', 'A', [-40, -16]); const source = setKernIn(coded(wide(f), "feature kern { pos c' -50 a b; } kern;"), 'T', 'period', 'A', [-100, -16]);
    const two = addMaster(base, { name: 'Bold', location: { wght: 700 }, source, axis: { tag: 'wght', default: 400 } }).project; const later = coded(two, `${projectToFea(two).trim()}\nfeature kern { pos d' -3 a b; } kern;\n`);
    expect(later.design.kernIn).toEqual({ 'T|period|A': [-40, -16] }); expect(later.design.lookups).toHaveLength(2);
    const bare = [f, wide(f)].map(p => shaperOf(hb, compileProject(p))); const by = (i, text, got) => got.map((v, k) => v - bare[i](text)[k][1]);
    const bold = shaperOf(hb, compileProject(masterAsProject(later, 'Bold', { layout: true }))); const both = varying(buildFromMasters(later, { family: 'T' }).project);
    [['T.A', [-40, -16, 0], [-100, -16, 0]], ['cab', [-5, 0, 0], [-50, 0, 0]], ['dab', [-3, 0, 0], [-3, 0, 0]]].forEach(([text, thin, heavy]) => {
      expect([text, by(1, text, bold(text).map(g => g[1]))]).toEqual([text, heavy]); expect([text, by(1, text, both(text, 700))]).toEqual([text, heavy]); expect([text, by(0, text, both(text, 400))]).toEqual([text, thin]);
    });
  });
});

describe('code of three letters beside the rooms', () => {
  it('does not turn the rooms into code: read again as it was written, all is as before', () => {
    const p = setKernIn(coded(f, "feature kern { pos c' -5 a b; } kern;"), 'T', 'period', 'A', [-40, -16]); const back = coded(p, projectToFea(p));
    expect(back.design.kernIn).toEqual(p.design.kernIn); expect(back.design.lookups).toEqual(p.design.lookups); expect(contextLookups(back)).toEqual(contextLookups(p));
  });
});
