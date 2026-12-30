// The script is called Bengali wherever a script is named; what was kept under its older name goes on working.
import { beforeAll, describe, expect, it } from 'vitest';
import * as opentype from 'opentype.js';
import { compileProject, openProject } from '../src/fontlab/engine/project.js';
import { createFont, METRIC_PRESETS } from '../src/fontlab/engine/newFont.js';
import { placeMarks, setAnchors } from '../src/fontlab/engine/anchors.js';
import { SCRIPTS, scriptAnswers, scriptName } from '../src/fontlab/engine/scripts.js';
import { BRUSH_SET } from '../src/fontlab/engine/brushSet.js';
import { lastBrush } from '../src/fontlab/engine/brushes.js';
import { isEarlier } from '../src/fontlab/engine/strokeSets.js';
import { presetsFor } from '../src/editor/textLine.js';
import { searchBrushes, brushGroups } from '../src/studio/brushList.js';

const parseCff = b => opentype.parse(b); const on = (x, y) => ({ x, y, on: true }); const box = (x0, y0, x1, y1) => [on(x0, y0), on(x0, y1), on(x1, y1), on(x1, y0)];
const OLD = 'Bangla (Bengali)'; let font;
beforeAll(async () => {
  const p = await createFont({ family: 'F', upm: 1000, metrics: METRIC_PRESETS.bangla, cps: [...'কখবঁু'].map(c => c.codePointAt(0)), opentype, parseCff });
  font = { ...p, glyphs: p.glyphs.map(g => (g.unicodes[0] === 0x981 ? { ...g, contours: [box(-40, 600, 40, 700)] } : g.unicodes[0] === 0x9C1 ? { ...g, contours: [box(-200, -160, -60, -40)] } : g.unicodes[0] > 0x980 ? { ...g, advance: 600, contours: [box(60, 0, 540, 520)] } : g)) };
});

describe('the name of the Bengali script', () => {
  it('is Bengali: the script, its groups of marks, its lines to try, its pens', () => {
    expect(scriptName('Beng')).toBe('Bengali'); SCRIPTS.forEach(s => expect(s.name).not.toMatch(/Bangla/));
    const names = placeMarks(font, ['Beng']).project.anchors.map(c => c.name); expect(names).toContain('Bengali: above'); expect(names.join()).not.toMatch(/Bangla/);
    const lines = presetsFor(font).map(x => x.label); expect(lines).toContain('Bengali words'); expect(lines.join()).not.toMatch(/Bangla/);
    BRUSH_SET.forEach(b => expect(b.name).not.toMatch(/Bangla/));
  });
  it('is found by the older word too', () => {
    expect(scriptAnswers('Beng', 'bangla')).toBe(true); expect(scriptAnswers('Beng', 'bengali')).toBe(true); expect(scriptAnswers('Deva', 'bangla')).toBe(false); expect(scriptAnswers('Beng', 'undefined')).toBe(false); expect(scriptAnswers('Deva', 'undefined')).toBe(false);
    const found = (q) => searchBrushes(brushGroups(), q).flatMap(g => g.brushes).map(b => b.id); expect(found('bangla')).toContain('bangla-reed'); expect(found('bangla')).toEqual(found('bengali'));
  });
  it('a project saved with the older name keeps its groups and what was moved in them, and shows the name of today', async () => {
    const q = placeMarks(font, ['Beng']).project; const ka = font.glyphs.find(g => g.unicodes.includes(0x995)).name; const id = `auto-${OLD}-above-base`;
    expect(q.anchors.map(c => c.id)).toContain(id); // (the id it always had: else the groups would be made a second time)
    const moved = setAnchors(q, id, 'bases', [[ka, [111, 222]]]); const mine = { ...moved.anchors[0], id: 'mine', auto: undefined, name: `${OLD}: my own` };
    const before = { ...moved, anchors: [...moved.anchors.map(c => ({ ...c, name: c.name.replace('Bengali: ', `${OLD}: `) })), mine] }; expect(before.anchors[0].name).toContain(OLD);
    const back = await openProject(compileProject(before, { forStorage: true }), { parseCff }); expect(back.anchors.map(c => c.id)).toEqual(before.anchors.map(c => c.id));
    expect(back.anchors.find(c => c.id === id).name).toBe('Bengali: above'); expect(back.anchors.find(c => c.id === 'mine').name).toBe(`${OLD}: my own`); // (a name somebody gave stays)
    const again = placeMarks(back, ['Beng']).project; expect(again.anchors).toHaveLength(back.anchors.length); expect(again.anchors.find(c => c.id === id).bases[ka]).toEqual([111, 222]);
  });
  it('a stroke painted with the pen under its older name is still of that pen', () => {
    const pen = BRUSH_SET.find(b => b.id === 'bangla-reed'); const old = { ...pen, name: 'Bangla reed pen', least: 0.2 }; expect(isEarlier({ kind: 'stroke', brush: old }, pen)).toBe(true);
    const store = { getItem: () => JSON.stringify({ brush: old, size: 80 }) }; expect(lastBrush(store).brush.name).toBe('Bengali reed pen');
  });
});
