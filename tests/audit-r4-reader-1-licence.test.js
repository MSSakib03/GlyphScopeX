// Several fonts in one ZIP, each with its licence.
import { beforeAll, describe, it, expect } from 'vitest';
import * as opentype from 'opentype.js';
import { makeTestFontBuffer } from './fixture.js';
import { openProject } from '../src/fontlab/engine/project.js';
import * as licence from '../src/fontlab/engine/licence.js';

let p; beforeAll(async () => { p = await openProject(makeTestFontBuffer(), { parseCff: (b) => opentype.parse(b) }); });

describe('Licences', () => {
  it('every licence of the fonts in one ZIP is there once, under a name of its own', async () => {
    const by = (owner) => licence.chooseLicence(p, 'ofl', { owner, year: 2026 }); const got = await licence.licencesOf([{ project: by('A'), stem: 'One' }, { project: by('A'), stem: 'One-Bold' }, { project: by('B'), stem: 'Two' }, { project: p, stem: 'None' }]);
    expect(got.map(f => f.fileName)).toEqual(['OFL.txt', 'Two-OFL.txt']); expect(new TextDecoder().decode(got[1].buffer)).toMatch(/^Copyright 2026 B\n/);
  });
});
