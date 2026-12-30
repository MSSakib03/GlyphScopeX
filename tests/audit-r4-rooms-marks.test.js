// A kerning group can hold a mark beside its letters: kerning of three letters is then the same in the font as on the page.
import { beforeAll, describe, expect, it } from 'vitest';
import { compileProject } from '../src/fontlab/engine/project.js';
import { kernInFor, setKernIn } from '../src/fontlab/engine/contextKern.js';
import { setKernGroup } from '../src/fontlab/engine/source.js';
import { getHarfBuzz } from '../src/utils/hb.js';
import { boxFont, shaperOf } from './fea-font.helper.js';

let hb; let f; beforeAll(async () => { hb = await getHarfBuzz(); f = await boxFont('latn'); });

describe('a kerning group with a mark among its letters', () => {
  it('gives way to the room said for one of its letters: the font has what the page shows', () => {
    const group = setKernIn(setKernGroup(setKernGroup(f, 'T', 'left', 'T'), 'acutecomb', 'left', 'T'), 'T', 'period', 'A', [-40, -20]); const p = setKernIn(group, 'T', 'period', 'A', [-5, 1], { exception: true });
    const plain = shaperOf(hb, compileProject(f))('T.A'); const by = (q) => shaperOf(hb, compileProject(q))('T.A').map((g, i) => g[1] - plain[i][1]);
    expect(by(group)).toEqual([-40, -20, 0]); expect(kernInFor(p, 'T', 'period', 'A').value).toEqual([-5, 1]); expect(by(p)).toEqual([-5, 1, 0]);
  });
});
