// A word on the Kerning page whose letters have marks between them stands as the font sets it: the pair of the two letters acts past the mark.
import { expect, it } from 'vitest';
import { compileProject, openProject } from '../src/fontlab/engine/project.js';
import * as opentype from 'opentype.js';
import { setKern } from '../src/fontlab/engine/kerning.js';
import { setKernIn } from '../src/fontlab/engine/contextKern.js';
import { getHarfBuzz } from '../src/utils/hb.js';
import { layoutWord } from '../src/studio/kernPairs.js';
import { boxFont, shaperOf } from './fea-font.helper.js';

it('letters with one mark, or two, between them are kerned in a word as in the font', async () => {
  const hb = await getHarfBuzz(); const [latn, beng] = [await boxFont('latn'), await boxFont('beng')];
  const same = (p, text) => { const g = shaperOf(hb, compileProject(p))(text); const word = layoutWord(p, [...text].map(c => p.glyphs.findIndex(x => x.unicodes.includes(c.codePointAt(0))))); expect(word.width, text).toBe(g.reduce((s, x) => s + x[1], 0)); return word; };
  const a = setKernIn(setKern(latn, 'T', 'A', -60), 'T', 'gravecomb', 'A', [-7, 0]);
  const word = same(a, 'bT\u0301A'); expect(word.items[3].x - word.items[2].x).toBe(-60); expect(word.gaps.map(g => g.value)).toEqual([0, 0, 0]);
  ['T\u0301\u0323A', 'T\u0300A', 'TA\u0301T', 'T\u0301'].forEach(t => same(a, t));
  same(setKern(beng, 'uni0995', 'uni09A4', -45), 'কুত');
  // so does the kerning a font came with, and what is changed in it
  const came = await openProject(compileProject(a), { parseCff: b => opentype.parse(b) }); same(came, 'T\u0301A'); const at = (n) => came.glyphs.find(g => g.unicodes.includes(n)).name; same(setKern(came, at(0x54), at(0x41), -20), 'T\u0301A');
});
