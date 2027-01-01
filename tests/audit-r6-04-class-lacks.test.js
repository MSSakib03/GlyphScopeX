// Feature code that names a glyph the font lacks, as when a letter was deleted in another app: a class goes on without it, and it is said.
import { beforeAll, describe, expect, it } from 'vitest';
import { boxFont, shaperOf } from './fea-font.helper.js';
import { compileProject } from '../src/fontlab/engine/project.js';
import { applyFea, parseFea } from '../src/fontlab/engine/fea.js';
import { getHarfBuzz } from '../src/utils/hb.js';

let hb; let p; beforeAll(async () => { hb = await getHarfBuzz(); p = await boxFont('latn'); });
const read = (code, texts) => { const got = parseFea(code, p); const q = applyFea(p, got); const set = shaperOf(hb, compileProject(q)); return { said: got.problems.map(x => x.message), texts: texts.map(t => set(t).map(g => [p.glyphs[g[0]].name, g[1] - p.glyphs[g[0]].advance, g[4]].filter(Boolean).join(' ')).join(',')) }; };

describe('a class with a glyph that is not in the font', () => {
  it('goes on without it: letters that change before others', () => {
    expect(read("feature calt { sub [a b lost]' [c lost] by T; } calt;", ['ac', 'bc', 'ab'])).toEqual({ said: ['Not in the font: lost'], texts: ['T,c', 'T,c', 'a,b'] });
  });
  it('and in lookups that are kept as code, with what they call', () => {
    expect(read("lookup one { sub a by e; sub b by f; sub lost by g; } one;\nfeature calt { sub [a b lost]' lookup one [c lost]' d; } calt;", ['acd', 'bcd', 'ac'])).toEqual({ said: ['Not in the font: lost', 'Not in the font: lost'], texts: ['e,c,d', 'f,c,d', 'a,c'] });
    expect(read("feature dist { pos [a lost]' 30 [c lost]; } dist;", ['ac', 'ab']).texts).toEqual(['a 30,c', 'a,b']);
  });
  it('and where marks sit', () => {
    const code = (list) => `markClass acutecomb <anchor 0 500> @TOP;\nfeature mark { pos base [${list}] <anchor 200 700> mark @TOP; } mark;`; const whole = read(code('a b'), ['a\u0301']); expect(whole.texts[0]).toMatch(/200/); expect(read(code('a lost b'), ['a\u0301']).texts).toEqual(whole.texts);
  });
  it('a rule that cannot act without it is left out', () => {
    expect(read("feature calt { sub a' lost by b; sub c' d by lost; } calt;\nfeature liga { sub a lost by e; sub c d by f; } liga;", ['ab', 'cd']).texts).toEqual(['a,b', 'f']);
  });
});
