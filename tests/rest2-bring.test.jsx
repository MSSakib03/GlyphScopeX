// A page of cells, an SVG set between two lines, the reference card, before and after in the tracing window.
import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import * as opentype from 'opentype.js';
import { createFont, METRIC_PRESETS } from '../src/fontlab/engine/newFont.js';
import { exactBounds } from '../src/fontlab/engine/outline.js';
import { setSource } from '../src/fontlab/engine/source.js';
import { setOutline } from '../src/fontlab/engine/edits.js';
import { fitSvgToSpan, spansFor } from '../src/studio/toolHelpers.js';
import { setRefPicture } from '../src/studio/refPicture.js';
import CellsPage from '../src/studio/CellsPage.jsx';

const make = (chars, metrics = METRIC_PRESETS.latin) => createFont({ family: 'Bring', upm: 1000, metrics, cps: [...chars].map(c => c.codePointAt(0)), opentype, parseCff: (b) => opentype.parse(b) });
const P = (pts) => pts.map(([x, y]) => ({ x, y, on: true }));
const art = [P([[10, 10], [60, 10], [60, 110], [10, 110]])]; // 50 wide, 100 high, y down

describe('an SVG between two lines', () => {
  it('the letter it is for says which: small letters, capitals, a headline, a tail', async () => {
    const p = await make('nHg'); const cap = p.os2.sCapHeight; const xh = p.os2.sxHeight; expect(spansFor(p, 0x6E)[0]).toMatchObject({ bottom: 0, top: xh }); expect(spansFor(p, 0x48)[0]).toMatchObject({ bottom: 0, top: cap }); expect(spansFor(p, 0x67)[0].bottom).toBeLessThan(-50); expect(new Set(spansFor(p, 0x6E).map(s => s.id)).size).toBe(spansFor(p, 0x6E).length);
    let b = await make('ক', METRIC_PRESETS.bengali || METRIC_PRESETS.latin); b = setSource(b, { settings: { ...(b.design?.settings || {}), headline: 650 } }); expect(spansFor(b, 0x995)[0]).toMatchObject({ bottom: 0, top: 650 });
  });
  it('fills the span from line to line, the right way up', async () => { const p = await make('n'); const b = exactBounds(fitSvgToSpan(p, art, { bottom: -200, top: 500 })); expect([b.yMin, b.yMax, b.xMin, b.xMax]).toEqual([-200, 500, 60, 410]); });
});
describe('a page of cells', () => {
  it('has a cell for each letter that waits, and none for one that is drawn', async () => {
    let p = await make('abcde'); p = setOutline(p, p.glyphs.findIndex(g => g.unicodes[0] === 0x61), { contours: [P([[0, 0], [0, 500], [90, 500], [90, 0]])] }); const html = renderToString(<CellsPage project={p} apply={() => {}} ready onOpen={() => {}} />).replace(/<!-- -->/g, ''); expect(html).toContain('Draw b here'); expect(html).not.toContain('Draw a here'); expect(html).toMatch(/0 of \d+ on this page/);
  });
});
describe('the reference picture', () => {
  it('is kept with the project and taken away again', async () => { const p = await make('a'); const q = setRefPicture(p, { src: 'data:,x', w: 10, h: 20 }); expect(q.design.settings.refPicture).toEqual({ src: 'data:,x', w: 10, h: 20 }); expect(setRefPicture(q, null).design.settings.refPicture).toBeUndefined(); });
});
