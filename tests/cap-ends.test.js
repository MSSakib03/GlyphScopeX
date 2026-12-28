// Ends of strokes as a pen leaves them: slanted, with a tiny corner beside the real one, bent or round.
import { describe, expect, it } from 'vitest';
import { findCaps, squared } from '../src/fontlab/engine/capEnds.js';
import { findEnds } from '../src/fontlab/engine/stemEnds.js';
import { livePieces, pieceNow, setEnds } from '../src/fontlab/engine/live.js';
import { setOutline } from '../src/fontlab/engine/edits.js';
import { startFont } from '../src/studio/startFont.js';
import { metricsForScripts } from '../src/fontlab/engine/scripts.js';
import { ringOf } from './cap-ends.shapes.js';

const pts = (l) => l.map(([x, y]) => ({ x, y, on: true }));
// the н of the owner's picture: a flat pen held at about 30 degrees; every end is slanted and most have a stub of 2 to 3 units
const EN = [pts([[130, 37], [130, 440], [187, 472], [190, 470], [190, 270], [432, 268], [444, 262], [444, 405], [470, 455], [500, 474], [504, 468], [504, 94], [478, 48], [447, 32], [444, 36], [444, 218], [200, 220], [190, 226], [190, 66], [133, 33]])];
const K = 60 * 0.5523;
const ROUND = [[...pts([[100, 0], [100, 400]]), { x: 100, y: 400 + K, on: false, cubic: true }, { x: 160 - K, y: 460, on: false, cubic: true }, { x: 160, y: 460, on: true }, { x: 160 + K, y: 460, on: false, cubic: true }, { x: 220, y: 400 + K, on: false, cubic: true }, ...pts([[220, 400], [220, 0]])]];
const where = (cs, e) => { const A = cs[e.ci][e.i]; const B = cs[e.ci][e.j]; return [Math.round((A.x + B.x) / 20) * 10, Math.round((A.y + B.y) / 2)]; };

describe('finding ends', () => {
  it('the slanted ends of a pen are found where the straight cut finds none, each once', () => {
    expect(findEnds(EN, { widest: 130 })).toHaveLength(0); const caps = findCaps(EN, { widest: 130 }); expect(caps).toHaveLength(4);
    expect(caps.map(e => where(EN, e)).map(([x, y]) => `${x < 300 ? 'left' : 'right'} ${y > 250 ? 'top' : 'foot'}`).sort()).toEqual(['left foot', 'left top', 'right foot', 'right top']);
  });
  it('a round end is found, a ring, a dot and a square are not', () => {
    const caps = findCaps(ROUND, { widest: 200 }); expect(caps.map(e => where(ROUND, e)[1]).sort((a, b) => a - b)).toEqual([0, 400]);
    expect(findCaps(ringOf(200, 200, 200, 120), { widest: 1000 })).toHaveLength(0); expect(findCaps(ringOf(50, 50, 50), { widest: 200 })).toHaveLength(0);
  });
  it('what the straight cut finds stays first and unchanged', () => {
    const stem = [pts([[0, 0], [0, 500], [80, 500], [80, 0]])]; const plain = findEnds(stem, { widest: 100 }); expect(plain).toHaveLength(2);
    expect(findCaps(stem, { widest: 100 }).map(e => [e.ci, e.i])).toEqual(plain); expect(squared(stem[0], ...[plain[0][1], (plain[0][1] + 1) % 4]).contour).toBe(stem[0]);
  });
  it('the end of a crossbar that lies in a stem is marked as covered', () => {
    const H = [pts([[0, 0], [0, 500], [80, 500], [80, 0]]), pts([[300, 0], [300, 500], [380, 500], [380, 0]]), pts([[40, 220], [40, 290], [340, 290], [340, 220]])];
    const caps = findCaps(H, { widest: 130 }); expect(caps.filter(e => !e.inside).map(e => e.ci).sort()).toEqual([0, 0, 1, 1]); expect(caps.filter(e => e.inside).map(e => e.ci)).toEqual([2, 2]);
  });
  it('an end is cut level at its farthest reach', () => {
    const top = findCaps(EN, { widest: 130 }).find(e => where(EN, e)[1] > 250 && where(EN, e)[0] < 300); const made = squared(EN[0], top.i, top.j); const [A, B] = [made.contour[made.i], made.contour[made.i + 1]];
    expect(A.y).toBe(B.y); expect(A.y).toBe(472); expect(Math.min(A.x, B.x)).toBe(130); expect(Math.max(A.x, B.x)).toBe(190);
  });
});

describe('putting ends on them', () => {
  it('every end gets a level serif; another takes its place; taken off, the letter is as it was', async () => {
    let { project: p } = await startFont({ picks: ['lang:ru'], metrics: metricsForScripts(['Cyrl']) }); const gid = p.glyphs.findIndex(g => g.unicodes.includes(0x43D));
    p = setOutline(p, gid, { contours: EN, components: [] }); const spots = findCaps(p.glyphs[gid].contours, { widest: 130 }).map(({ ci, i, j }) => [ci, i, false, j]);
    let q = setEnds(p, gid, spots, { end: 'slab' }); const [x] = livePieces(q.glyphs[gid]); expect(x.item.ends).toHaveLength(4);
    const c = q.glyphs[gid].contours[0]; const low = Math.min(...c.map(o => o.y)); const high = Math.max(...c.map(o => o.y)); expect(low).toBe(32); expect(high).toBe(474);
    const foot = c.filter(o => o.y === low).map(o => o.x).sort((a, b) => a - b); expect(foot[foot.length - 1] - foot[0]).toBeGreaterThan(60 * 1.8);
    const base = pieceNow(x).base; const again = findCaps([base], { widest: 130 }).map(({ i, j }) => [0, i, true, j]); expect(again).toHaveLength(4);
    q = setEnds(q, gid, again, { end: 'wedge' }); expect(livePieces(q.glyphs[gid])[0].item.ends.map(e => e.end)).toEqual(['wedge', 'wedge', 'wedge', 'wedge']);
    const off = setEnds(q, gid, livePieces(q.glyphs[gid])[0].item.ends.map(e => [0, e.i, true]), { end: null }); expect(off.glyphs[gid].contours).toEqual(p.glyphs[gid].contours); expect(livePieces(off.glyphs[gid])).toHaveLength(0);
  });
  it('without the straight cut the serif keeps the slant of the pen', async () => {
    let { project: p } = await startFont({ picks: ['lang:ru'], metrics: metricsForScripts(['Cyrl']) }); const gid = p.glyphs.findIndex(g => g.unicodes.includes(0x43D)); p = setOutline(p, gid, { contours: EN, components: [] });
    const e = findCaps(EN, { widest: 130 }).find(o => where(EN, o)[1] > 250 && where(EN, o)[0] < 300); const q = setEnds(p, gid, [[e.ci, e.i, false, e.j]], { end: 'slab', level: false }); const { item } = livePieces(q.glyphs[gid])[0]; const A = item.base[item.ends[0].i]; const B = item.base[item.ends[0].i + 1]; expect(Math.abs(A.y - B.y)).toBeGreaterThan(20);
  });
});
