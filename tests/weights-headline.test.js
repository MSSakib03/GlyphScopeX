import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import * as ot from 'opentype.js';
import { openProject, resolveContours } from '../src/fontlab/engine/project.js';
import { makeStyle, balanceOf } from '../src/fontlab/engine/family.js';
import { headlineBand } from '../src/fontlab/engine/headline.js';
import { inkSpans } from '../src/fontlab/engine/stems.js';
import { boundsOfContours } from '../src/fontlab/engine/outline.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';

// A Bold evens out letters with many level strokes (e, E). The headline of Bangla is a level stroke too, and it runs through
// the whole word: it must be as thick over every letter.

const kolmi = async () => { await loadPathOps(); const b = fs.readFileSync('fonts/kolmi/dist/Kolmi-Regular.ttf'); const p = await openProject(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), { parseCff: x => (ot.default || ot).parse(x) }); return p.glyphs ? p : p.project; };
const line = (cs, top) => { const b = boundsOfContours(cs); const l = [0.1, 0.2, 0.27, 0.35, 0.42, 0.5, 0.57, 0.65, 0.72, 0.8, 0.9].flatMap(k => inkSpans(cs, 'y', b.xMin + (b.xMax - b.xMin) * k).filter(s => Math.abs(s[1] - top) < 12)).map(s => Math.round(s[1] - s[0])).sort((x, y) => x - y); const n = (v) => l.filter(x => x === v).length; return l.length ? l.reduce((a, v) => (n(v) > n(a) ? v : a), l[0]) : null; }; // (the value met most: where a stroke crosses the line it is thicker, at a round end thinner)

describe('the headline in a made weight', () => {
  it('is as thick over every letter of a word, in Bold and in Light', async () => {
    const p = await kolmi(); const band = headlineBand(p); expect(band).toBeTruthy();
    const gids = [...'কঘচছজডঢতদনফবভমযরলষসহ'].map(c => p.glyphs.findIndex(g => g.unicodes.includes(c.codePointAt(0))));
    for (const weight of [700, 300]) {
      const made = await makeStyle(p, { weight, italic: false }, { gids }); const q = made.project || made;
      const thick = gids.map(gid => line(resolveContours(q, gid), band.hi)); expect(thick.every(Number.isFinite), thick.join()).toBe(true); expect(Math.max(...thick) - Math.min(...thick), `${weight}: ${thick.join()}`).toBeLessThanOrEqual(1);
      if (weight === 700) expect(thick[0]).toBeGreaterThan(band.thick); else expect(thick[0]).toBeLessThan(band.thick);
    }
  }, 60000);
  it('letters without one are still evened out', () => {
    const bar = (x, y, w, h) => [{ x, y, on: true }, { x, y: y + h, on: true }, { x: x + w, y: y + h, on: true }, { x: x + w, y, on: true }];
    const E = [bar(0, 0, 400, 80), bar(0, 310, 400, 80), bar(0, 620, 400, 80)]; expect(balanceOf(E, 1000).y).toBeCloseTo(0.84); expect(balanceOf(E, 1000, { lo: 540, hi: 600, thick: 60 }).y).toBeCloseTo(0.84); expect(balanceOf(E, 1000, { lo: 620, hi: 700, thick: 80 }).y).toBe(1);
  });
});
