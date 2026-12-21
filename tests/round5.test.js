import { describe, it, expect } from 'vitest';
import * as opentype from 'opentype.js';
import { makeTestFontBuffer } from './fixture.js';
import { openProject, compileProject, resolveContours } from '../src/fontlab/engine/project.js';
import { contoursToComponent, addGlyph } from '../src/fontlab/engine/edits.js';
import { moveHeight } from '../src/fontlab/engine/effects.js';
import { buildFontFile } from '../src/fontlab/labExport.js';
import { readSfnt } from '../src/fontlab/engine/sfnt.js';

const open = (buf) => openProject(buf, { parseCff: (b) => opentype.parse(b) });
const sq = (x, y, s) => [{ x, y, on: true }, { x, y: y + s, on: true }, { x: x + s, y: y + s, on: true }, { x: x + s, y, on: true }];

describe('round 5 edits', () => {
  it('turns picked contours into a component glyph', async () => {
    let p = await open(makeTestFontBuffer());
    p = addGlyph(p, { name: 'two', advance: 500, contours: [sq(0, 0, 100), sq(200, 0, 100)] });
    const gid = p.glyphs.length - 1;
    const res = contoursToComponent(p, gid, [1]);
    const q = res.project;
    expect(q.glyphs[res.part].name).toBe('two.part');
    expect(q.glyphs[gid].components.map(c => q.glyphs[c.glyph].name)).toEqual(['two.base', 'two.part']);
    expect(resolveContours(q, gid).length).toBe(2);
    expect(compileProject(q).byteLength).toBeGreaterThan(0);
  });
  it('moves the upper part to a new x-height', () => {
    const out = moveHeight([[{ x: 0, y: 0, on: true }, { x: 0, y: 500, on: true }, { x: 0, y: 200, on: true }]], 500, 520);
    expect(out[0].map(p => p.y)).toEqual([0, 520, 200]);
  });
  it('can join overlaps in the download only', async () => {
    let p = await open(makeTestFontBuffer());
    p = addGlyph(p, { name: 'ov', advance: 500, contours: [sq(0, 0, 100), sq(50, 50, 100)] });
    const buf = await buildFontFile(p, { removeOverlaps: true });
    expect(readSfnt(buf).tables.has('glyf')).toBe(true);
    expect(p.glyphs[p.glyphs.length - 1].contours.length).toBe(2);
  });
});
