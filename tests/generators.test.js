import { describe, it, expect, beforeAll } from 'vitest';
import * as opentype from 'opentype.js';
import { makeTestFontBuffer } from './fixture.js';
import { openProject, glyphBounds, compileProject } from '../src/fontlab/engine/project.js';
import { addGlyph } from '../src/fontlab/engine/edits.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { makeSmallCaps, makeFigures } from '../src/fontlab/engine/generators.js';

const open = (buf) => openProject(buf, { parseCff: (b) => opentype.parse(b) });
const gid = (p, n) => p.glyphs.findIndex(g => g.name === n);

describe('generators', () => {
  beforeAll(async () => { await loadPathOps(); });

  it('makes small capitals with their rules', async () => {
    let p = await open(makeTestFontBuffer());
    p = { ...p, os2: { ...p.os2, sCapHeight: 700, sxHeight: 500 } };
    const { project, made } = makeSmallCaps(p);
    expect(made).toEqual(['a.sc', 'b.sc', 'v.sc']);
    const b = glyphBounds(project, gid(project, 'b.sc'));
    expect(b.yMax).toBe(530);
    expect(b.yMin).toBe(0);
    expect(project.rules).toContainEqual({ kind: 'sub', feature: 'c2sc', input: ['B'], output: 'b.sc' });
    expect(compileProject(project).byteLength).toBeGreaterThan(0);
    // stems thinned by the scaling get some weight back: the square's sides are not just 53%
    const B0 = glyphBounds(p, gid(p, 'B'));
    expect(b.xMax - b.xMin).toBeGreaterThan(Math.round((B0.xMax - B0.xMin) * 530 / 700));
  });

  it('makes superior and inferior figures', async () => {
    let p = await open(makeTestFontBuffer());
    p = addGlyph(p, { name: 'one', unicodes: [0x31], advance: 500, contours: [[{ x: 200, y: 0, on: true }, { x: 200, y: 700, on: true }, { x: 300, y: 700, on: true }, { x: 300, y: 0, on: true }]] });
    p = { ...p, os2: { ...p.os2, sCapHeight: 700 } };
    const { project, made } = makeFigures(p);
    expect(made).toEqual(['one.sups', 'one.subs']);
    expect(glyphBounds(project, gid(project, 'one.sups')).yMax).toBe(700);
    expect(glyphBounds(project, gid(project, 'one.subs')).yMin).toBeLessThan(0);
    expect(project.rules.map(r => r.feature)).toEqual(['sups', 'subs']);
  });
});
