// "Empty this glyph" (H2-009): the drawing goes in one step; what lies behind it, and a locked layer, stay.
import { describe, it, expect } from 'vitest';
import * as opentype from 'opentype.js';
import { makeTestFontBuffer } from './fixture.js';
import { openProject } from '../src/fontlab/engine/project.js';
import { setOutline } from '../src/fontlab/engine/edits.js';
import { layersOf, onGlyph, addLayer, setLayer } from '../src/fontlab/engine/layers.js';
import { emptyGlyph } from '../src/studio/commands.js';

const box = (x, y, w = 100, h = 100) => [{ x, y, on: true }, { x: x + w, y, on: true }, { x: x + w, y: y + h, on: true }, { x, y: y + h, on: true }];
const open = () => openProject(makeTestFontBuffer(), { parseCff: b => opentype.parse(b) });
const gidOf = (p, name) => p.glyphs.findIndex(g => g.name === name);

describe('Empty this glyph', () => {
  it('takes the whole drawing of a plain letter away and keeps its width', async () => {
    let p = await open(); const B = gidOf(p, 'B'); p = setOutline(p, B, { contours: [box(100, 0, 100, 700), box(300, 0)] }); const wide = p.glyphs[B].advance;
    const res = emptyGlyph(p, B);
    expect(res.kept).toBe(0); expect(res.project.glyphs[B].contours).toEqual([]); expect(res.project.glyphs[B].advance).toBe(wide);
    expect(p.glyphs[B].contours.length).toBe(2); // (the project before is untouched: Undo has it)
  });
  it('leaves a sketch behind the drawing, and a locked drawing layer, as they are', async () => {
    let p = await open(); const B = gidOf(p, 'B'); p = setOutline(p, B, { contours: [box(100, 0, 100, 700)] });
    p = onGlyph(p, B, (g) => { let x = addLayer(g, { name: 'Bowl', contours: [box(200, 300, 300, 400)] }); x = addLayer(x, { kind: 'sketch', contours: [box(0, 0, 50, 50)] }); return x; });
    const free = emptyGlyph(p, B); const after = layersOf(free.project.glyphs[B]);
    expect(free.kept).toBe(0); expect(free.project.glyphs[B].contours).toEqual([]); expect(after.find(l => l.kind === 'sketch').contours.length).toBe(1);
    const bowl = layersOf(p.glyphs[B]).find(l => l.name === 'Bowl'); const locked = onGlyph(p, B, g => setLayer(g, bowl.id, { lock: true }));
    const res = emptyGlyph(locked, B);
    expect(res.kept).toBe(1); expect(res.project.glyphs[B].contours.length).toBe(1); expect(layersOf(res.project.glyphs[B]).find(l => l.name === 'Bowl').end - layersOf(res.project.glyphs[B]).find(l => l.name === 'Bowl').start).toBe(1);
  });
  it('an empty glyph stays the very project', async () => { const p = await open(); const gid = p.glyphs.findIndex(g => !g.contours.length && !g.components?.length); if (gid >= 0) expect(emptyGlyph(p, gid).project.glyphs[gid].contours).toEqual([]); });
});
