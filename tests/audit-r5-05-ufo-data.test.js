// A UFO of an opened font in the hands of other programs: one that keeps no files it does not know, and font compilers.
import { beforeAll, describe, expect, it } from 'vitest';
import * as opentype from 'opentype.js';
import { compileProject, openProject } from '../src/fontlab/engine/project.js';
import { createFont } from '../src/fontlab/engine/newFont.js';
import { projectToUfo, ufoToProject } from '../src/fontlab/engine/ufo.js';
import { setKern } from '../src/fontlab/engine/kerning.js';
import { clearGlyphs, setGlyphProps } from '../src/fontlab/engine/edits.js';
import { glyphClassOf } from '../src/fontlab/engine/gdef.js';
import { getHarfBuzz } from '../src/utils/hb.js';
import { boxFont, shaperOf } from './fea-font.helper.js';

const parseCff = b => opentype.parse(b); let hb; let font; let shape;
beforeAll(async () => {
  hb = await getHarfBuzz(); const p = await boxFont('beng'); const conjunct = { kind: 'sub', feature: 'akhn', input: ['uni0995', 'uni09CD', 'uni09B7'], output: 'kssa' };
  font = await openProject(compileProject({ ...setKern(p, 'uni0996', 'uni09A4', -40), rules: [conjunct] }), { parseCff }); shape = q => { const s = shaperOf(hb, compileProject(q)); return ['ক্ষ', 'খত', 'কত'].map(t => s(t)); };
});
const read = files => ufoToProject(new Map(files.map(f => [f.path, typeof f.data === 'string' ? new TextEncoder().encode(f.data) : f.data])), { createFont, opentype, parseCff });

describe('a UFO whose folder data/ was left out by another app', () => {
  it('has the font’s conjuncts and kerning from its code and its files, and says so', async () => {
    const { files } = projectToUfo(font); const less = files.filter(f => !f.path.includes('/data/')); expect(less.length).toBeLessThan(files.length); expect(shape(font)[0]).toHaveLength(1);
    const { project, notes } = await read(less); expect(shape(project)).toEqual(shape(font)); expect(notes.join(' ')).toMatch(/data\/ did not come back/);
    // one written before the tables were named in it
    const older = less.map(f => (f.path.endsWith('/lib.plist') ? { ...f, data: f.data.replace(/\s*<key>com\.glyphscopex\.tables<\/key>\s*<array>[\s\S]*?<\/array>/, '') } : f)); expect(older.find(f => f.path.endsWith('/lib.plist')).data).not.toContain('glyphscopex.tables');
    expect(shape((await read(older)).project)[0]).toEqual(shape(font)[0]);
  });
  it('one that has it all goes by the font’s own tables', async () => {
    const { project, notes } = await read(projectToUfo(font).files); expect(shape(project)).toEqual(shape(font)); expect(notes.join(' ')).not.toContain('data/ did not'); expect(project.raw.GSUB).toEqual(font.raw.GSUB);
  });
});

it('the code of a font’s own features names a script without its default language, which put them under DFLT in a font of one script', () => {
  const code = projectToUfo(font).files.find(f => f.path.endsWith('features.fea')).data; expect(code).toMatch(/feature akhn \{\n {2}script \w+;\n {4}lookup L\d+;/); expect(code).not.toContain('language dflt;');
});

describe('a font whose features go by classes, by glyphs in a row and by some marks only', () => {
  // made with fontTools: chained contexts by classes (GSUB 6.2, one of them an exception), contexts by glyphs (5.1), a lookup that sees one set of marks and one that sees a class of them; `c.alt` is a mark and `f_f` a ligature in its GDEF
  const TABLES = { GSUB: 'AAEAAAAKACYARAACREZMVAAObGF0bgAOAAQAAAAA//8AAgAAAAEAAmNhbHQADmxpZ2EAGAAAAAMAAQADAAQAAAABAAIABQAMACoAVgB2ANgAAQAAAAEACAACAAwAAwAYABkAIAABAAMADAANAA8ABgAQAAEACgAAAAEACAABAA4AAQABAAwAAQAEAAEACgABAAEACwABAAAAAAAEAQAAAQAIAAEAEgABAAgAAQAEABsAAgARAAEAAQARAAYAAAABAAgAAgAQABgAJAAuAAIAAAA4AAEAAgAMAA0AAQAQAAMAAQAAAAEAAQAMAAIAAQABAAEABAACAAEAAQACAAYAEgABAAEAAQABAAEAAAABAAEAAQABAAAAAQAAAAAABQAAAAEACAABAAgAAQAOAAEAAQAIAAEABAADAAEADwAJAAEAAA==', GDEF: 'AAEAAgAOAAAAAAAqADIAAgAEAAgAEgABABQAFgADABoAGgADABsAGwACAAEAFAABAAEAAQABAAAACAABAAEAFQ==' };
  const bytes = t => Uint8Array.from(atob(t), c => c.charCodeAt(0)); const TEXTS = ['ea', 'ga', 'ea1', 'eaa', 'xa', 'gbA', 'AdB', 'AdA', 'Ad', 'TaV', 'Ta\u0301V', 'Ta\u0323V', 'ff', 'f\u0300f', 'f\u0301f', 'eAdB'];
  const made = async () => { const p = await boxFont('latn'); return { ...p, raw: { ...p.raw, GSUB: bytes(TABLES.GSUB), GDEF: bytes(TABLES.GDEF) } }; }; const all = q => { const s = shaperOf(hb, compileProject(q)); return TEXTS.map(t => s(t)); }; const codeOf = u => u.files.find(f => f.path.endsWith('features.fea')).data;
  it('has all of them in its code', async () => {
    const p = await made(); const u = projectToUfo(p); expect(u.notes.join(' ')).not.toMatch(/could not be written/); const code = codeOf(u); expect(code).toMatch(/ignore sub \[e g\] \[a b\]' \[one two\];/); expect(code).toMatch(/sub A' d' lookup L0 B';/); expect(code).toMatch(/lookupflag UseMarkFilteringSet \[acutecomb\];/); expect(code).toMatch(/lookupflag MarkAttachmentType \[gravecomb\];/);
    const { project } = await read(u.files.filter(f => !f.path.includes('/data/'))); expect(all(project)).toEqual(all(p));
  });
  it('and the classes of its glyphs in the UFO, as the format has them; one given in another app counts', async () => {
    const p = await made(); const { files } = projectToUfo(p); const lib = files.find(f => f.path.endsWith('/lib.plist')).data; const at = lib.indexOf('public.openTypeCategories'); expect(at).toBeGreaterThan(0); expect(lib.slice(at)).toMatch(/<key>c\.alt<\/key>\s*<string>mark</);
    const id = (q, n) => q.glyphs.findIndex(g => g.name === n); const { project } = await read(files.filter(f => !f.path.includes('/data/'))); expect(['c.alt', 'f_f', 'a'].map(n => project.glyphs[id(project, n)].meta?.gdef)).toEqual(['mark', 'ligature', undefined]);
    const other = files.map(f => (f.path.endsWith('/lib.plist') ? { ...f, data: f.data.replace(/(<key>f_f<\/key>\s*<string>)ligature</, '$1base<') } : f)); const q = (await read(other)).project; expect(q.glyphs[id(q, 'f_f')].meta?.gdef).toBe('base'); expect(q.glyphs.filter(g => g.meta?.gdef)).toHaveLength(1);
    // one given here is in it as well; a font that lists none has none in it
    expect(projectToUfo(setGlyphProps(await boxFont('latn'), 5, { meta: { gdef: 'mark' } })).files.find(f => f.path.endsWith('/lib.plist')).data).toContain('public.openTypeCategories'); expect(projectToUfo(await boxFont('latn')).files.find(f => f.path.endsWith('/lib.plist')).data).not.toContain('public.openTypeCategories'); expect(glyphClassOf(p, 5, null)).toBeNull();
  });
  it('names no glyph that was deleted, which stopped every compiler, and the rest acts on', async () => {
    const whole = await made(); const p = clearGlyphs(whole, ['f_f', 'g', 'b.alt', 'one'].map(n => whole.glyphs.findIndex(g => g.name === n))); const u = projectToUfo(p); const code = codeOf(u); const names = new Set(p.glyphs.filter(g => !g.removed).map(g => g.name));
    expect((code.replace(/#.*|^(feature|\}).*$|lookup \w+|lookupflag \w+|script \w+|languagesystem .*/gm, '').match(/[A-Za-z][\w.]*/g) || []).filter(w => !['sub', 'by', 'ignore', 'from', 'notdef', 'uni00A0'].includes(w) && !names.has(w))).toEqual([]); expect(code).toMatch(/ignore sub e \[a b\]' two;/);
    const { project } = await read(u.files.filter(f => !f.path.includes('/data/'))); const s = shaperOf(hb, compileProject(project)); const id = n => project.glyphs.findIndex(g => g.name === n); expect(s('eaV')[1][0]).toBe(id('a.alt')); expect(s('ea2')[1][0]).toBe(id('a')); expect(s('ebV')[1][0]).toBe(id('b')); expect(s('ff')).toHaveLength(2);
  });
});
