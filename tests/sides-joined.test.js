// The forms of joined scripts run into each other after they are drawn: Mongolian (left to right) and Arabic (right to left).
import { describe, expect, it } from 'vitest';
import { setOutline } from '../src/fontlab/engine/edits.js';
import { inkBounds } from '../src/fontlab/engine/project.js';
import { proposeSides, withProposedSides, sidesState } from '../src/fontlab/engine/sidesAfterStroke.js';
import { startFont, seedsFor } from '../src/studio/startFont.js';
import { metricsForScripts } from '../src/fontlab/engine/scripts.js';

const pt = ([x, y]) => ({ x, y, on: true });
// a stroke lying along the line whose ends are cut aslant over 40 units
const bar = [[100, 0], [500, 0], [540, 80], [140, 80]].map(pt);
const make = async (picks, script, name) => {
  let { project: p } = await startFont({ picks, metrics: metricsForScripts([script]), clusters: seedsFor([script]) });
  const gid = p.glyphs.findIndex(g => g.name === name); expect(gid).toBeGreaterThan(-1);
  p = setOutline(p, gid, { contours: [bar], components: [] }); return [p, gid];
};
describe('sides of joined forms', () => {
  it('a middle form joins on both sides, the slant of its ends left outside its width', async () => {
    const [p, gid] = await make(['lang:ar'], 'Arab', 'uni0628.medi'); const s = proposeSides(p, gid);
    expect(s.why).toEqual({ left: 'joins', right: 'joins' }); expect(s.lsb).toBeLessThan(0); expect(s.lsb).toBeGreaterThan(-60); expect(s.rsb).toBeLessThan(0);
    const { project: q } = withProposedSides(p, [gid]); expect(inkBounds(q, gid).xMin).toBe(s.lsb); expect(sidesState(q, gid).negative).toBe(false);
  });
  it('a first form joins to the left in Arabic and to the right in Mongolian', async () => {
    const [p, gid] = await make(['lang:ar'], 'Arab', 'uni0628.init'); const s = proposeSides(p, gid); expect(s.why.left).toBe('joins'); expect(s.why.right).not.toBe('joins'); expect(s.rsb).toBeGreaterThan(0);
    const [m, mid] = await make(['mong-trad'], 'Mong', 'uni1828.init'); const t = proposeSides(m, mid); expect(t.why.right).toBe('joins'); expect(t.why.left).not.toBe('joins'); expect(t.lsb).toBeGreaterThan(0);
  });
});
describe('forms under a headline, and before a letter', () => {
  it('a half form joins by its headline; the Khmer r before a letter keeps its width', async () => {
    const line = [[60, 420], [460, 420], [460, 500], [60, 500]].map(pt); const stem = [[200, 0], [280, 0], [280, 430], [200, 430]].map(pt);
    let { project: p } = await startFont({ picks: ['lang:hi'], metrics: metricsForScripts(['Deva']), clusters: seedsFor(['Deva']) }); const gid = p.glyphs.findIndex(g => g.name === 'uni0928.half');
    p = setOutline(p, gid, { contours: [line, stem], components: [] }); const s = proposeSides(p, gid); expect([s.lsb, s.rsb]).toEqual([0, 0]); expect(s.why).toEqual({ left: 'headline', right: 'headline' });
    const [k, ra] = await make(['lang:km'], 'Khmr', 'uni179A.pre'); expect(proposeSides(k, ra)).toBe(null);
  });
});
