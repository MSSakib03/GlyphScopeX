import { describe, it, expect } from 'vitest';
import * as opentype from 'opentype.js';
import { makeTestFontBuffer } from './fixture.js';
import { openProject, compileProject } from '../src/fontlab/engine/project.js';
import { setSource } from '../src/fontlab/engine/source.js';
import { readSfnt } from '../src/fontlab/engine/sfnt.js';
import { readFeatureNames } from '../src/fontlab/engine/featureNames.js';

const open = (buf) => openProject(buf, { parseCff: (b) => opentype.parse(b) });

describe('stylistic set names', () => {
  it('writes the name and points ss01 at it', async () => {
    let p = await open(makeTestFontBuffer());
    p = { ...p, rules: [...(p.rules || []), { kind: 'sub', feature: 'ss01', input: ['A'], output: 'B' }] };
    p = setSource(p, { featureNames: { ss01: 'Plain A' } });
    const bytes = compileProject(p);
    const q = await open(bytes);
    expect(readFeatureNames(readSfnt(bytes).tables.get('GSUB'), q.names)).toEqual({ ss01: 'Plain A' });
  });
});
