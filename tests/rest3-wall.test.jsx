// The wall of letters after a sheet: another drawing at a press, round and back.
import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import * as opentype from 'opentype.js';
import { createFont } from '../src/fontlab/engine/newFont.js';
import { setOutline } from '../src/fontlab/engine/edits.js';
import { nextTake, otherTakes } from '../src/fontlab/engine/sheetTakes.js';
import { putTake } from '../src/studio/tracedGlyph.js';
import SheetWall from '../src/studio/SheetWall.jsx';

const sq = (w) => [[[0, 0], [0, 500], [w, 500], [w, 0]].map(([x, y]) => ({ x, y, on: true }))];
describe('the wall of a sheet', () => {
  it('a press brings the next drawing, and enough of them the first again', async () => {
    let p = await createFont({ family: 'W', upm: 1000, metrics: { ascender: 800, descender: -200, lineGap: 0, xHeight: 500, capHeight: 700 }, cps: [97, 98], opentype, parseCff: (b) => opentype.parse(b) }); const put = (w) => (q, i) => setOutline(q, i, { contours: sq(w) }); p = putTake(p, 1, put(100), 'new', { now: 1 }).project; [200, 300].forEach((w, k) => { p = putTake(p, 1, put(w), 'old', { name: 'Another from the sheet', now: 5 + k }).project; });
    const wide = (q) => q.glyphs[1].contours[0][2].x; expect(wide(p)).toBe(100); expect(otherTakes(p.glyphs[1])).toHaveLength(2); const a = nextTake(p, 1, { now: 20 }); expect(wide(a)).toBe(200); const b = nextTake(a, 1, { now: 21 }); expect(wide(b)).toBe(300); expect(wide(nextTake(b, 1, { now: 22 }))).toBe(100); expect(nextTake(p, 2)).toBe(p);
    const html = renderToString(<SheetWall project={p} apply={() => {}} gids={[1, 2]} onClose={() => {}} />).replace(/<!-- -->/g, ''); expect(html).toContain('0 of 2 looked at'); expect(html).toContain('show its other drawing');
  });
});
