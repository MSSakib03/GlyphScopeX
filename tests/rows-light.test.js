// A drag in a heavy letter (V8p, P45, D203): what is drawn past React, and what is not drawn anew.
import { expect, it } from 'vitest';
import { contourMarks, markPaths } from '../src/studio/lightDrag.js';
import { keyOf, movePoints } from '../src/fontlab/editorOps.js';

const at = (x, y, more) => ({ x, y, on: true, ...more }); const off = (x, y) => ({ x, y, on: false, cubic: true });
const how = { chosen: (ci, pi) => pi === 2, X: x => x, Y: y => -y, s: 1 };
it('every point gets the mark of its kind, a chosen one the filled one', () => {
  const c = [at(0, 0), at(0, 100), at(100, 100), at(100, 50, { smooth: true }), off(100, 20), off(60, 0)]; const m = markPaths([[0, c]], { ...how, onLine: y => y === 100 });
  expect([...m.keys()].sort()).toEqual(['corner', 'corner+', 'first', 'hand', 'line', 'off', 'turn', 'way+']); expect(m.get('hand').match(/M/g)).toHaveLength(2); expect(m.get('line').match(/M/g)).toHaveLength(2); expect(m.get('off').match(/M/g)).toHaveLength(2);
  const o = [at(0, 50, { smooth: true }), off(0, 80), off(20, 100), at(50, 100, { smooth: true }), off(80, 100), off(100, 80), at(100, 50, { smooth: true }), off(90, 0), off(30, 10)]; const k = markPaths([[0, o]], { ...how, chosen: () => false }); expect(k.get('level').match(/M/g)).toHaveLength(1); expect(k.get('round').match(/M/g)).toHaveLength(1); expect(k.get('bar')).toMatch(/h/);
  expect([...markPaths([[0, o]], { ...how, s: 0.1, chosen: () => false }).keys()]).not.toContain('off');
});
it('the marks of a contour stay the same ones until something of them changes', () => {
  const kept = contourMarks(); const a = [at(0, 0)]; let made = 0; const draw = (c, of) => { kept.begin(); const m = kept.get(0, c, of, () => { made++; return [made]; }); kept.end(); return m; };
  const first = draw(a, 'x'); expect(draw(a, 'x')).toBe(first); expect(draw(a, 'y')).not.toBe(first); draw([at(0, 0)], 'y'); expect(made).toBe(3);
});
it('a contour nothing moves in is the very same one', () => { const cs = [[at(0, 0), at(9, 9)], [at(5, 5)]]; const out = movePoints(cs, new Set([keyOf(1, 0)]), 3, 0); expect(out[0]).toBe(cs[0]); expect(out[1][0].x).toBe(8); expect(cs[1][0].x).toBe(5); });
