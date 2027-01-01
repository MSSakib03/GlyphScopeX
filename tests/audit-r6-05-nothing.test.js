// The font's own rules as feature code in a UFO: one that turns a letter into nothing is there, with the rules that call it; and a rule that
// never acts, as another stands before it, is not: font compilers stop at it, or let it act.
import { beforeAll, describe, expect, it } from 'vitest';
import * as opentype from 'opentype.js';
import { boxFont, shaperOf } from './fea-font.helper.js';
import { ligatureSubtable, writeLayout } from '../src/fontlab/engine/layoutMerge.js';
import { createFont } from '../src/fontlab/engine/newFont.js';
import { compileProject, openProject } from '../src/fontlab/engine/project.js';
import { applyFea, parseFea } from '../src/fontlab/engine/fea.js';
import { projectToUfo, ufoToProject } from '../src/fontlab/engine/ufo.js';
import { getHarfBuzz } from '../src/utils/hb.js';

const parseCff = (b) => opentype.parse(b); let hb; let font;
beforeAll(async () => {
  hb = await getHarfBuzz(); const p = await boxFont('latn');
  font = await openProject(compileProject(applyFea(p, parseFea("lookup gone { sub b by NULL; sub d by e f; } gone;\nfeature ccmp { sub a b' lookup gone c; } ccmp;\nfeature liga { sub c d by e; } liga;", p))), { parseCff }); // (now they are the font's own tables)
});

describe('a letter that becomes nothing', () => {
  it('does so after a way through a UFO without the folder data/', async () => {
    const { files, notes } = projectToUfo(font); const code = files.find(f => /features\.fea$/.test(f.path)).data; expect(code).toMatch(/sub b by NULL;/); expect(notes.join(' ')).not.toMatch(/could not be written/);
    const map = new Map(files.filter(f => !/\/data\//.test(f.path)).map(f => [f.path, typeof f.data === 'string' ? new TextEncoder().encode(f.data) : f.data])); const { project } = await ufoToProject(map, { createFont, opentype, parseCff });
    const set = (p, text) => shaperOf(hb, compileProject(p))(text, '', '').map(g => p.glyphs[g[0]].name).join(' '); expect(set(font, 'abc')).toBe('a c'); ['abc', 'abd', 'cd', 'b'].forEach(t => expect(set(project, t)).toBe(set(font, t)));
  });
});

describe('a second rule for the same letters', () => {
  it('is not written, and a ligature behind a shorter one neither', async () => {
    const p = await boxFont('latn'); const id = (n) => p.glyphs.findIndex(g => g.name === n); const lig = (...sets) => sets.map(list => ligatureSubtable(list.map(([from, to]) => ({ input: [...from].map(id), out: id(to) }))));
    const bytes = compileProject(p); const own = await openProject(bytes, { parseCff });
    const GSUB = writeLayout('GSUB', ['DFLT', 'latn'], [{ tag: 'liga', lookups: [0] }], [{ type: 4, flag: 0, markSet: null, subtables: lig([['ab', 'e'], ['cd', 'f']], [['ab', 'g'], ['abc', 'T'], ['cde', 'V'], ['ef', 'A']]) }]); const q = { ...own, raw: { ...own.raw, GSUB } };
    const code = projectToUfo(q).files.find(f => /features\.fea$/.test(f.path)).data; expect(code.match(/sub .*;/g)).toEqual(['sub a b by e;', 'sub c d by f;', 'sub e f by A;']);
    const set = (x, text) => shaperOf(hb, compileProject(x))(text).map(g => x.glyphs[g[0]].name).join(' '); expect([set(q, 'abc'), set(q, 'cde')]).toEqual(['e c', 'f e']);
  });
});
