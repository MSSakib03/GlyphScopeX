// Comparing two versions of a font tells of kerning of three letters and of lookups of feature code.
import { beforeAll, describe, expect, it } from 'vitest';
import * as opentype from 'opentype.js';
import { compareFonts } from '../src/fontlab/engine/fontVersions.js';
import { setKernIn } from '../src/fontlab/engine/contextKern.js';
import { applyFea, parseFea } from '../src/fontlab/engine/fea.js';
import { inOneGo } from '../src/fontlab/engine/pieces.js';
import { compileProject, openProject } from '../src/fontlab/engine/project.js';
import { boxFont } from './fea-font.helper.js';

const diff = (a, b) => inOneGo(compareFonts(a, b)); const coded = (p, fea) => applyFea(p, parseFea(fea, p));
let p; beforeAll(async () => { p = await boxFont('latn'); });

describe('comparing versions', () => {
  it('tells of a room of three letters', () => {
    const one = setKernIn(p, 'T', 'period', 'A', [-40, -16]); expect(diff(one, p)).toEqual({ letters: [], other: ['Kerning'] }); expect(diff(setKernIn(one, 'T', 'period', 'A', [-41, -16]), one).other).toEqual(['Kerning']);
  });
  it('tells of a lookup that stays as code', () => {
    const [one, two] = [30, 31].map(v => coded(p, `feature kern { pos c' <0 ${v} 12 0> b; } kern;`)); expect(one.design.lookups).toHaveLength(1);
    expect(diff(one, p).other).toEqual(['Features']); expect(diff(two, one).other).toEqual(['Features']);
  });
  it('says nothing of a font that was kept and opened again', async () => {
    const q = setKernIn(coded(p, "feature kern { pos c' <0 30 12 0> b; } kern;"), 'T', 'period', 'A', [-40, -16]); const kept = await openProject(compileProject(q, { forStorage: true }), { parseCff: (b) => opentype.parse(b) });
    expect(kept.design.kernIn).toEqual(q.design.kernIn); expect(diff(q, kept)).toEqual({ letters: [], other: [] });
  });
});
