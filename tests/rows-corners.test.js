import { beforeAll, describe, expect, it } from 'vitest';
import opentype from 'opentype.js';
import { openProject } from '../src/fontlab/engine/project.js';
import { makeTestFontBuffer } from './fixture.js';
import { setOutline } from '../src/fontlab/engine/edits.js';
import { setEnds } from '../src/fontlab/engine/live.js';
import { findCorners, findCrotches } from '../src/fontlab/engine/corners.js';
import { cornerMarks, resizeCorner } from '../src/fontlab/engine/cornerMarks.js';

const pts = l => l.map(([x, y]) => ({ x, y, on: true })); const L = pts([[0, 0], [0, 500], [100, 500], [100, 100], [400, 100], [400, 0]]);
const V = pts([[0, 500], [100, 500], [200, 150], [300, 500], [400, 500], [250, 0], [150, 0]]); const hole = pts([[150, 50], [250, 50], [200, 300]]); // a sharp crotch, and a hole run the other way
let p0; const gid = 1; const unit = 40; beforeAll(async () => { p0 = setOutline(await openProject(makeTestFontBuffer(), { parseCff: b => opentype.parse(b) }), gid, { contours: [L] }); });
const how = { corner: true, unit, size: 100 };

describe('corners one by one (P43)', () => {
  it('an ink trap goes where strokes meet, also at a sharp crotch and inside a hole', () => {
    expect(findCrotches([L])).toEqual([[0, 3]]); expect(findCrotches([V])).toEqual([[0, 2]]); expect(findCorners([V], { inner: true }).some(([, i]) => i === 2)).toBe(false); const A = pts([[0, 0], [200, 500], [400, 0]]); expect(findCrotches([A, hole])).toHaveLength(3); expect(findCrotches([A, hole]).every(([c]) => c === 1)).toBe(true);
    const q = setEnds(p0, gid, [[0, 3]], { ...how, end: 'trap' }); expect(q.glyphs[gid].contours[0]).toHaveLength(8); expect(q.glyphs[gid].contours[0].some(p => p.x === 78 && p.y === 78)).toBe(true); // into the ink
  });
  it('knows each corner, and changes one without the others', () => {
    let q = setEnds(p0, gid, [[0, 1], [0, 2]], { ...how, end: 'round' }); q = setEnds(q, gid, [[0, q.glyphs[gid].contours[0].findIndex(p => p.x === 100 && p.y === 100)]], { ...how, end: 'trap' });
    const m = cornerMarks(q.glyphs[gid]); expect(m).toHaveLength(3); const one = m.find(x => x.corner.x === 0); expect(one.dir.x).toBeCloseTo(Math.SQRT1_2); expect(one.dir.y).toBeCloseTo(-Math.SQRT1_2); expect(one.points).toHaveLength(2);
    const w = resizeCorner(q, gid, one.id, one.i, 40); const n = cornerMarks(w.glyphs[gid]); expect(n.map(x => x.size).sort((a, b) => a - b)).toEqual([40, 100, 100]); expect(w.glyphs[gid].contours[0].some(p => p.on && p.x === 0 && p.y === 484)).toBe(true); expect(w.glyphs[gid].contours[0].some(p => p.x === 78 && p.y === 78)).toBe(true);
    expect(resizeCorner(q, gid, one.id, one.i, 100)).toBe(q); expect(resizeCorner(q, gid, 'no', 0, 50)).toBe(q);
    const none = m.reduce((a, x) => resizeCorner(a, gid, x.id, x.i, 0), q); expect(none.glyphs[gid].contours[0]).toEqual(L); expect(cornerMarks(none.glyphs[gid])).toEqual([]);
  });
});
