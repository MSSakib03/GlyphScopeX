// A drag in a heavy letter (V8p, P45, D203): what is drawn past React, and what is not drawn anew.
import { describe, expect, it } from 'vitest';
import { penMarksOf } from '../src/fontlab/engine/penTool.js';
import { MARK_LOOKS, contourMarks, joinPaths, linePaths, markPaths, restOf, wentTogether } from '../src/studio/lightDrag.js';
import { keyOf, movePoints } from '../src/fontlab/editorOps.js';
import { contoursToPath } from '../src/fontlab/engine/outline.js';
import { inkPath } from '../src/studio/inkDraft.js';

const at = (x, y, more) => ({ x, y, on: true, ...more }); const off = (x, y) => ({ x, y, on: false, cubic: true });
const how = { chosen: (ci, pi) => pi === 2, X: x => x, Y: y => -y, s: 1 };
it('every point gets the mark of its kind, a chosen one the filled one', () => {
  const c = [at(0, 0), at(0, 100), at(100, 100), at(100, 50, { smooth: true }), off(100, 20), off(60, 0)]; const m = markPaths([[0, c]], { ...how, onLine: y => y === 100 });
  expect([...m.keys()].sort()).toEqual(['corner', 'corner+', 'first', 'hand', 'line', 'off', 'turn', 'way+']); [...m.keys()].forEach(k => expect(MARK_LOOKS.map(q => q.k)).toContain(k)); expect(m.get('hand').match(/M/g)).toHaveLength(2); expect(m.get('line').match(/M/g)).toHaveLength(2); expect(m.get('off').match(/M/g)).toHaveLength(2);
  const o = [at(0, 50, { smooth: true }), off(0, 80), off(20, 100), at(50, 100, { smooth: true }), off(80, 100), off(100, 80), at(100, 50, { smooth: true }), off(90, 0), off(30, 10)]; const k = markPaths([[0, o]], { ...how, chosen: () => false }); expect(k.get('level').match(/M/g)).toHaveLength(1); expect(k.get('round').match(/M/g)).toHaveLength(1); expect(k.get('bar')).toMatch(/h/);
  expect([...markPaths([[0, o]], { ...how, s: 0.1, chosen: () => false }).keys()]).not.toContain('off');
});
it('the marks of a contour stay the same ones until something of them changes', () => {
  const kept = contourMarks(); const a = [at(0, 0)]; let made = 0; const draw = (cs, of) => kept(cs, () => of, () => [++made]);
  const first = draw([a, a], 'x'); const again = draw([a, [at(0, 0)]], 'x'); expect(again[0]).toBe(first[0]); expect(again[1]).not.toBe(first[1]); expect(draw([a], 'y')[0]).not.toBe(first[0]); expect(made).toBe(4);
  expect(joinPaths([new Map([['a', 'M1']]), null, new Map([['a', 'M2'], ['b', 'M3']])])).toEqual(new Map([['a', 'M1M2'], ['b', 'M3']]));
});
it('a contour nothing moves in is the very same one', () => { const cs = [[at(0, 0), at(9, 9)], [at(5, 5)]]; const out = movePoints(cs, new Set([keyOf(1, 0)]), 3, 0); expect(out[0]).toBe(cs[0]); expect(out[1][0].x).toBe(8); expect(cs[1][0].x).toBe(5); });
const shape = (dx, dy) => [[at(dx, dy), at(dx, 100 + dy), at(100 + dx, 100 + dy)], [at(300 + dx, dy, { smooth: true }), off(300 + dx, 60 + dy), at(360 + dx, 90 + dy)]];
it('contours that went the same way are known by it, others are not', () => {
  const a = shape(0, 0); expect(wentTogether(a, shape(7, -3), new Set([0, 1]))).toEqual({ dx: 7, dy: -3 }); const b = shape(7, -3); b[1][1] = { ...b[1][1], x: 1 }; expect(wentTogether(a, b, [0, 1])).toBe(null); expect(wentTogether(a, b, [0])).toEqual({ dx: 7, dy: -3 });
  expect(wentTogether(a, [a[0].slice(1), a[1]], [0])).toBe(null);
});
it('the ink made contour by contour is the very text made of the whole', () => { const cs = [...shape(0, 0), [], [off(0, 0), off(50, 100), off(100, 0)], [at(0.25, 0.75), at(10.04, 3)]]; expect(inkPath(cs)).toBe(contoursToPath(cs, 1)); expect(inkPath(cs)).toBe(contoursToPath(cs, 1)); });
it('the marks on lines are those the whole set of marks has', () => { const how = { X: x => x * 0.37 + 3, Y: y => 9 - y * 0.37, s: 0.37, onLine: y => y === 100, chosen: () => false }; const list = shape(0, 0).map((c, i) => [i, c]); expect(linePaths(list, how).get('line')).toBe(markPaths(list, how).get('line')); expect(linePaths(list, { ...how, s: 0.1 }).size).toBe(0); });
it('points moved with their keys read once are moved as before', () => { const keys = new Set(['0:1', '1:0', '9:9']); const cs = shape(0, 0); const old = (dx, dy) => cs.map((c, ci) => c.map((p, pi) => (keys.has(keyOf(ci, pi)) ? { ...p, x: Math.round(p.x + dx), y: Math.round(p.y + dy) } : p))); [[1.4, 2.6], [-3.5, 0.5]].forEach(([dx, dy]) => expect(movePoints(cs, keys, dx, dy)).toEqual(old(dx, dy))); keys.add('0:0'); expect(movePoints(cs, keys, 5, 5)).toEqual(old(5, 5)); });
it('what a drag can catch on is what lies outside the hand', () => {
  const cs = shape(0, 0); const keys = new Set(['1:0']); const got = restOf(cs, keys); expect(got.pts).toEqual([...cs[0], cs[1][2]]); expect([...got.edges]).toEqual([360]); expect(restOf(cs, keys)).toBe(got); keys.add('0:0'); expect(restOf(cs, keys).pts).toHaveLength(3); expect(restOf(cs, null).pts).toHaveLength(5); expect(restOf(cs, null).edges.size).toBe(0);
});
describe('the marks of the line under the pen', () => {
  const on = (x, y, more = {}) => ({ x, y, on: true, ...more }); const off = (x, y) => ({ x, y, on: false, cubic: true });
  it('are its last point, its first point and the handles there', () => {
    expect(penMarksOf([[on(0, 0)]], null)).toBe(null); expect(penMarksOf([[]], { ci: 0 })).toBe(null); expect(penMarksOf([], { ci: 3 })).toBe(null);
    expect(penMarksOf([[on(0, 0)]], { ci: 0, handle: null })).toEqual({ last: on(0, 0), first: null, handle: null, before: null });
    const c = [on(0, 0), off(10, 0), off(20, 30), on(40, 40, { smooth: true })]; const h = { x: 60, y: 50 };
    expect(penMarksOf([c], { ci: 0, handle: h })).toEqual({ last: c[3], first: c[0], handle: h, before: c[2] }); expect(penMarksOf([c], { ci: 0, handle: null }).before).toBe(null);
    expect(penMarksOf([[...c.slice(0, 3), on(40, 40)]], { ci: 0, handle: h }).before).toBe(null); // (a corner has a handle on one side only)
  });
});
