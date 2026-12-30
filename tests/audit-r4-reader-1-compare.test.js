// The comparison with a kept version leaves nothing unsaid that going back would change.
import { beforeAll, describe, it, expect, vi } from 'vitest';
import * as opentype from 'opentype.js';
import { makeTestFontBuffer } from './fixture.js';
import { compileProject, openProject } from '../src/fontlab/engine/project.js';
import { setKerning } from '../src/fontlab/engine/kerning.js';
import { addMaster, masterGlyph, setMasterGlyph } from '../src/fontlab/engine/masters.js';
import { setMeta, setSource } from '../src/fontlab/engine/source.js';
import { compareFonts } from '../src/fontlab/engine/fontVersions.js';
import { inOneGo } from '../src/fontlab/engine/pieces.js';

const parseCff = (b) => opentype.parse(b); const open = (b) => openProject(b, { parseCff }); const diff = (a, b) => inOneGo(compareFonts(a, b)); const at = (p, n) => p.glyphs.findIndex(g => g.name === n);
let p; beforeAll(async () => { p = await open(makeTestFontBuffer()); vi.spyOn(console, 'error').mockImplementation(() => {}); });

describe('The comparison with a version', () => {
  const bold = (v) => addMaster(p, { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', default: 400 }, source: setKerning(p, { 'A|V': v }) }).project;
  const again = async (q) => diff(q, await open(compileProject(q, { forStorage: true })));
  it('tells of the kerning of a master that was replaced', async () => { expect(diff(bold(-10), bold(-90)).other).toEqual(['Kerning or marks of another master']); expect(await again(bold(-10))).toEqual({ letters: [], other: [] }); });
  it('tells of a letter changed only in a master that adjusts some letters', async () => {
    const m = addMaster(bold(-10), { name: 'Mid', location: { wght: 550 }, adjust: true }).project; const o = masterGlyph(m, at(m, 'A'), 'Mid'); const own = { contours: o.contours.map(c => c.map(q => ({ ...q, y: q.y + 40 }))), advance: o.advance };
    const n = setMasterGlyph(m, at(m, 'A'), 'Mid', own); expect(diff(n, m).letters).toEqual([expect.objectContaining({ name: 'A', what: ['in Mid'] })]); expect(await again(n)).toEqual({ letters: [], other: [] });
  });
  it('tells of guides, sketches and notes, which going back changes too', async () => {
    const q = setMeta(setSource(p, { guides: [{ id: 'g', y: 30 }], notes: 'Wider' }), [at(p, 'A')], { note: 'a', background: [[{ x: 0, y: 0, on: true }, { x: 9, y: 0, on: true }, { x: 9, y: 9, on: true }]] }); expect(diff(q, p)).toEqual({ letters: [], other: ['Guides, sketches and notes'] }); expect(await again(q)).toEqual({ letters: [], other: [] });
  });
});
