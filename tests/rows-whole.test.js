// Long strokes that are painted whole while they are drawn (wholeStroke.js): the same picture as before, worked out elsewhere.
import { expect, it } from 'vitest';
import { BRUSHES, growthOf, strokeCover } from '../src/fontlab/engine/brushes.js';
import { BRUSH_SET, brushById } from '../src/fontlab/engine/brushSet.js';
import { modelled } from '../src/fontlab/engine/modelLine.js';
import { JOBS } from '../src/fontlab/engine/shapeJobs.js';
import { plainBrush, tailFrom, strokesAway } from '../src/studio/wholeStroke.js';

const line = (n) => Array.from({ length: n }, (_, i) => ({ x: 100 + i * 6, y: 300 + 60 * Math.sin(i / 15), t: i * 8, p: 0.5 + 0.3 * Math.sin(i / 20) }));
const st = { size: 60, brush: brushById('chalk'), steadyBy: 12 }; const l = (n) => { const pts = line(n); return { pts, raw: pts }; };
const before = (n, s = st) => strokeCover(modelled(line(n)), s.size, s.brush, { raw: line(n), steadyBy: s.steadyBy });

it('the worker gives what the page would, for every brush painted whole', () => {
  const whole = [...BRUSHES, ...BRUSH_SET].filter(b => !b.motif && !growthOf(b, 60).pieces); expect(whole.length).toBeGreaterThan(15);
  whole.forEach((brush) => { const s = { ...st, brush }; expect(JOBS.cover.run(structuredClone({ points: modelled(line(40)), raw: line(40), ...s }))).toEqual(before(40, s)); });
}, 60000);
it('a quick one is worked out on the page at every frame, as before', () => {
  let asked = 0; const w = strokesAway({ run: () => { asked++; return Promise.resolve([]); }, now: () => 0 }); [10, 20, 30].forEach((n) => { expect(w.cover('a', 0, l(n), st).whole).toEqual(before(n)); }); expect(asked).toBe(0);
});
it('a slow one goes to the worker, one question at a time, and shows its newest answer with the stretch since', async () => {
  let t = 0; const asked = []; const w = strokesAway({ now: () => { t += 10; return t; }, run: (job, args) => new Promise((go) => { asked.push({ job, args, go }); }) }); let again = 0; const show = (n) => w.cover('a', 0, l(n), st, () => { again++; });
  show(20); expect(show(24).tail).toEqual([]); const c = show(40); expect(c.whole).toEqual(before(24)); expect(c.tail.length).toBeGreaterThan(0); show(44); expect(asked).toHaveLength(1); expect(asked[0].job).toBe('cover');
  asked[0].go(JOBS.cover.run(asked[0].args)); await Promise.resolve(); await Promise.resolve(); expect(again).toBe(1); const d = show(44); expect(d.whole).toEqual(before(40)); expect(asked).toHaveLength(2); expect(show(44).whole).toBe(d.whole);
  // another stroke begins anew, and a late answer to the old one is not shown
  const e = w.cover('b', 0, l(12), st, () => { again++; }); expect(e.whole).toEqual(before(12)); asked[1].go([]); await Promise.resolve(); await Promise.resolve(); expect(again).toBe(1);
});
it('a line laid straight is not taken for the one before, and a failure is worked out on the page', async () => {
  let t = 0; const w = strokesAway({ now: () => { t += 10; return t; }, run: () => Promise.reject(new Error('gone')) }); w.cover('a', 0, l(20), st); w.cover('a', 0, l(22), st); w.cover('a', 0, l(30), st); await new Promise(go => setTimeout(go, 0)); expect(w.cover('a', 0, l(31), st).whole).toEqual(before(31));
  const two = [line(31)[0], line(31)[30]]; expect(w.cover('a', 0, { pts: two, raw: line(31) }, st).whole).toEqual(strokeCover(modelled(two), 60, st.brush, { raw: line(31), steadyBy: 12 }));
});
it('the newest stretch begins behind the end the answer gave the line, and no full line runs over dots', () => {
  const pts = line(100); const from = tailFrom(pts, 60, 60, brushById('pointed'), 0); expect(from).toBeLessThan(55); expect(from).toBeGreaterThan(5); expect(tailFrom(pts, 3, 60, st.brush, 0)).toBe(0);
  ['dotted', 'dashed', 'stitches', 'stencil', 'tube'].forEach(id => expect(plainBrush(brushById(id))).toBe(null)); expect(plainBrush(brushById('charcoal'))).toMatchObject({ rough: 0, hairs: null });
});
