// A part with a slider: letters stand between its two drawings, and follow when either is redrawn.
import { describe, it, expect, beforeAll } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import * as opentype from 'opentype.js';
import { createFont, METRIC_PRESETS } from '../src/fontlab/engine/newFont.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { exactBounds } from '../src/fontlab/engine/outline.js';
import { renameGlyph, setOutline } from '../src/fontlab/engine/edits.js';
import { followAll } from '../src/fontlab/engine/follow.js';
import { changePieces } from '../src/fontlab/engine/live.js';
import { makePart, usePartIn } from '../src/fontlab/engine/sharedParts.js';
import { addSlider, dropSlider, matchSlider, slidersOf } from '../src/fontlab/engine/partSliders.js';
import PartEnds from '../src/studio/PartEnds.jsx';

beforeAll(() => loadPathOps());
const box = (w, h) => [[[0, 0], [0, h], [w, h], [w, 0]].map(([x, y]) => ({ x, y, on: true }))];
const wide = (p, i) => { const b = exactBounds(p.glyphs[i].contours); return b.xMax - b.xMin; };
const start = async () => {
  let p = await createFont({ family: 'S', upm: 1000, metrics: METRIC_PRESETS.bangla, cps: [0x995, 0x9AC, 0x9B0], opentype, parseCff: b => opentype.parse(b) }); const at = c => p.glyphs.findIndex(g => g.unicodes.includes(c)); const [k, b, r] = [0x995, 0x9AC, 0x9B0].map(at);
  p = setOutline(p, k, { contours: box(100, 500) }); const m = makePart(p, k, [0], 'tail'); p = m.project; p = usePartIn(p, m.name, [b, r], k).project; const s = addSlider(p, m.name, 'length'); return { p: s.project, part: m.name, end: s.gid, k, b, r };
};
const slide = (p, i, name, v) => followAll(p, changePieces(p, [i], it => (it.kind === 'part' ? { ...it, slides: [[name, v]] } : it)));
describe('a part with a slider', () => {
  it('goes between its two drawings in one letter only, and follows when the other end is redrawn', async () => {
    const { p, part, end, k, b, r } = await start(); expect(slidersOf(p, part)).toMatchObject([{ name: 'length', gid: end, fits: true }]); expect(p.glyphs[end].meta.noExport).toBe(true); const drawn = followAll(p, setOutline(p, end, { contours: box(300, 500) })); expect(wide(drawn, k)).toBe(100); const name = drawn.glyphs[end].name;
    const half = slide(drawn, b, name, 50); expect(wide(half, b)).toBe(200); expect(wide(half, k)).toBe(100); expect(wide(half, r)).toBe(100); expect(wide(slide(half, b, name, 0), b)).toBe(100);
    const more = followAll(half, setOutline(half, end, { contours: box(500, 500) })); expect(wide(more, b)).toBe(300);
    const named = followAll(more, renameGlyph(more, end, 'part.longer')); expect(slidersOf(named, part)[0].glyph).toBe('part.longer'); expect(wide(followAll(named, setOutline(named, end, { contours: box(300, 500) })), b)).toBe(200);
  });
  it('an end with other points is passed over and said; one in another order is matched; a slider can be taken away', async () => {
    const { p, part, end, b } = await start(); const five = [[...box(300, 500)[0], { x: 150, y: -40, on: true }]]; const off = followAll(p, setOutline(p, end, { contours: five })); expect(slidersOf(off, part)[0].fits).toBe(false); expect(wide(slide(off, b, off.glyphs[end].name, 100), b)).toBe(100);
    const html = renderToString(<PartEnds project={off} apply={() => {}} part={{ name: part, label: 'tail' }} onOpenGlyph={() => {}} />); expect(html).toContain('Other points than the part'); expect(html).toContain('Give it a slider');
    const c = box(300, 500)[0]; const turned = setOutline(p, end, { contours: [[...c.slice(2), ...c.slice(0, 2)]] }); const m = matchSlider(turned, part, end); expect(m.glyphs[end].contours[0][0]).toMatchObject({ x: 0, y: 0 });
    expect(slidersOf(dropSlider(p, part, p.glyphs[end].name), part)).toEqual([]);
  });
});
