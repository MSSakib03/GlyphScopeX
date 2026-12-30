// A room of three letters changed or taken away after a master came from another font: the variable font has at that master what
// the master has as a font of its own.
import { beforeAll, describe, expect, it } from 'vitest';
import { compileProject } from '../src/fontlab/engine/project.js';
import { setKernIn } from '../src/fontlab/engine/contextKern.js';
import { addMaster, buildFromMasters, masterAsProject } from '../src/fontlab/engine/masters.js';
import { getHarfBuzz } from '../src/utils/hb.js';
import { boxFont, shaperOf } from './fea-font.helper.js';

let hb; let f; beforeAll(async () => { hb = await getHarfBuzz(); f = await boxFont('latn'); });
/** (text, weight) → the advances of a variable font. */
const varying = (project) => { const font = new hb.Font(new hb.Face(new hb.Blob(compileProject(project)))); return (text, w) => { font.setVariations([new hb.Variation('wght', w)]); const u = new hb.Buffer(); u.addText(text); u.guessSegmentProperties(); hb.shape(font, u); return u.getGlyphPositions().map(x => x.xAdvance); }; };

describe('a room and a master of its own', () => {
  it.each([
    ['as it came', null, [-40, -16], [-100, -30]], ['made narrower', [-60, -20], [-60, -20], [-120, -34]],
    ['one gap to nothing', [-60, 0], [-60, 0], [-120, -14]], ['taken away', [0, 0], [0, 0], [-60, -14]],
  ])('%s', (_, change, thin, heavy) => {
    const [base, source] = [[-40, -16], [-100, -30]].map(v => setKernIn(f, 'T', 'period', 'A', v)); let p = addMaster(base, { name: 'Bold', location: { wght: 700 }, source, axis: { tag: 'wght', default: 400 } }).project; if (change) p = setKernIn(p, 'T', 'period', 'A', change);
    const plain = shaperOf(hb, compileProject(f))('T.A').map(g => g[1]); const by = (got) => got.map((v, i) => v - plain[i]).slice(0, 2); const { project, report } = buildFromMasters(p, { family: 'T' }); const both = varying(project);
    expect(by(shaperOf(hb, compileProject(masterAsProject(p, 'Bold', { layout: true })))('T.A').map(g => g[1]))).toEqual(heavy); expect(by(both('T.A', 700))).toEqual(heavy); expect(by(both('T.A', 400))).toEqual(thin); expect(report.layout.skipped).toEqual([]);
  });
});
