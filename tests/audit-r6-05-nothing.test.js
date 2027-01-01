// A font's own rule that turns a letter into nothing goes into the feature code of a UFO, and so do the rules that call it.
import { beforeAll, describe, expect, it } from 'vitest';
import * as opentype from 'opentype.js';
import { boxFont, shaperOf } from './fea-font.helper.js';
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
