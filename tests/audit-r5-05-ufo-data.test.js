// A UFO of an opened font in the hands of other programs: one that keeps no files it does not know, and font compilers.
import { beforeAll, describe, expect, it } from 'vitest';
import * as opentype from 'opentype.js';
import { compileProject, openProject } from '../src/fontlab/engine/project.js';
import { createFont } from '../src/fontlab/engine/newFont.js';
import { projectToUfo, ufoToProject } from '../src/fontlab/engine/ufo.js';
import { setKern } from '../src/fontlab/engine/kerning.js';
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
