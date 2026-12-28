// A vowel sign whose arch reaches over the letter beside it stands by its stem and its piece of the headline.
import { describe, expect, it } from 'vitest';
import { setOutline } from '../src/fontlab/engine/edits.js';
import { archedSides, proposeSides, sidesState, withProposedSides } from '../src/fontlab/engine/sidesAfterStroke.js';
import { startFont } from '../src/studio/startFont.js';
import { metricsForScripts } from '../src/fontlab/engine/scripts.js';
import { sourceOf } from '../src/fontlab/engine/source.js';

const box = (x0, y0, x1, y1) => [[x0, y0], [x0, y1], [x1, y1], [x1, y0]].map(([x, y]) => ({ x, y, on: true }));
const gidOf = (p, ch) => p.glyphs.findIndex(g => g.unicodes.includes(ch.codePointAt(0)));
describe.each([['lang:hi', 'Deva', 'ी', 'ि', 'ा', 'क'], ['lang:bn', 'Beng', 'ী', 'ি', 'া', 'ক']])('%s', (id, script, back, front, plain, letter) => {
  it('the arch lies outside the width on its own side, the stem keeps its place; with or without a letter to measure against', async () => {
    let { project: p } = await startFont({ picks: [id], metrics: metricsForScripts([script]) }); const h = sourceOf(p).settings.headline; const put = (ch, ...cs) => { p = setOutline(p, gidOf(p, ch), { contours: cs, components: [] }); };
    // stem 300 to 380, headline from 260 to 420, arch above it reaching 220 further on one side
    put(back, box(300, 0, 380, h), box(260, h - 60, 420, h), box(40, h + 100, 380, h + 160), box(300, h, 380, h + 160)); put(front, box(300, 0, 380, h), box(260, h - 60, 420, h), box(300, h + 100, 640, h + 160), box(300, h, 380, h + 160)); put(plain, box(300, 0, 380, h), box(260, h - 60, 420, h));
    for (let i = 0; i < 2; i++) {
      expect(archedSides(p, gidOf(p, back))).toEqual({ left: -220, right: null }); expect(archedSides(p, gidOf(p, front))).toEqual({ left: null, right: -220 }); expect(archedSides(p, gidOf(p, plain))).toEqual({ left: null, right: null }); expect(archedSides(p, gidOf(p, letter))).toEqual({ left: null, right: null });
      expect(proposeSides(p, gidOf(p, back)).lsb).toBe(-220); expect(proposeSides(p, gidOf(p, front)).rsb).toBe(-220);
      const { project: q } = withProposedSides(p, [gidOf(p, back)]); expect(sidesState(q, gidOf(p, back)).negative).toBe(false);
      put(letter, box(60, h - 60, 560, h), box(400, 0, 480, h)); // (now there is a letter)
    }
  });
});
