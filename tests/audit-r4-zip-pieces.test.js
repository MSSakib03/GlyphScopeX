// Opening a ZIP of all masters: each master is taken in a piece at a time, so that the page goes on meanwhile, with the same result as in one go.
import { describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ breaths: 0 }));
vi.mock('../src/fontlab/engine/pieces', async (load) => { // (each breath is counted, whatever the speed of the computer)
  const real = await load(); const breath = async () => { h.breaths++; };
  return { ...real, breath, breather: () => breath, inPieces: async (gen, { stop } = {}) => { for (;;) { const r = gen.next(); if (r.done) return r.value; await breath(); if (stop?.()) return undefined; } } };
});
import * as opentype from 'opentype.js';
import { createFont } from '../src/fontlab/engine/newFont.js';
import { addMaster, addingMaster, setMasterGlyph } from '../src/fontlab/engine/masters.js';
import { buildDesignspaceZip, readUfo } from '../src/fontlab/labExport.js';
import { masterFont } from '../src/studio/masterTools.js';
import { setKernIn } from '../src/fontlab/engine/contextKern.js';
import { boxFont } from './fea-font.helper.js';

const axis = { tag: 'wght', name: 'Weight', default: 400 };
describe('a ZIP of all masters', () => {
  it('a master is added in steps, a letter at a time, as in one go', async () => {
    const f = await boxFont('latn'); const source = setKernIn({ ...f, glyphs: f.glyphs.map(g => ({ ...g, advance: g.advance && g.advance + 20 })) }, 'T', 'period', 'A', [-30, 0]); const o = { name: 'Bold', location: { wght: 700 }, source, axis };
    let steps = 0; const gen = addingMaster(f, o); let r = gen.next(); while (!r.done) { steps++; r = gen.next(); }
    expect(steps).toBeGreaterThan(f.glyphs.length); expect(r.value).toEqual(addMaster(f, o));
  });
  it('is opened with a breath after each step', async () => {
    const f = await boxFont('latn'); let p = addMaster(f, { name: 'Bold', location: { wght: 700 }, axis }).project; p = setMasterGlyph(p, 5, 'Bold', { contours: p.glyphs[5].contours.map(c => c.map(q => ({ ...q, x: q.x + 9 }))), advance: 640 });
    const { blob } = await buildDesignspaceZip(p, masterFont); h.breaths = 0; const file = Object.assign(blob, { name: 'T.zip' });
    const { project } = await readUfo([file], { createFont, opentype, parseCff: b => opentype.parse(b) }); expect(h.breaths).toBeGreaterThan(f.glyphs.length); expect(project.design.masters.map(m => m.name)).toEqual(['Bold']);
    const at = project.glyphs.findIndex(g => g.name === f.glyphs[5].name); expect(project.glyphs[at].meta.masters.Bold.advance).toBe(640);
  });
});
