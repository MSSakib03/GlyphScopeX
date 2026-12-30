// Fourth round of the deep audit, second reading: a letter with a headline style whose drawing has a layer cut out of it or left out.
import { describe, it, expect, beforeAll } from 'vitest';
import { FONTS } from './designs-hand.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { followAll } from '../src/fontlab/engine/follow.js';
import { setHeadline } from '../src/fontlab/engine/headStyle.js';
import { addLayer, layersOf, setLayer } from '../src/fontlab/engine/layers.js';
import { addMaster } from '../src/fontlab/engine/masters.js';
import { penFor } from '../src/fontlab/engine/family.js';
import { penMaster } from '../src/fontlab/engine/penWeight.js';
import { replaceGlyphs, setOutline } from '../src/fontlab/engine/edits.js';
import { dropDesign, useDesign as putDesign } from '../src/fontlab/engine/designs.js';

beforeAll(async () => { await loadPathOps(); });
const box = (x0, y0, x1, y1) => [[x0, y0], [x0, y1], [x1, y1], [x1, y0]].map(([x, y]) => ({ x, y, on: true }));
const step = (p, fn) => followAll(p, fn(p)); const style = (p, how) => step(p, x => setHeadline(x, { style: how, amount: 40 }).project);
const font = (bold) => { const p = { names: [], raw: {}, ...FONTS.Beng() }; if (!bold) return p; const q = step(p, x => addMaster(x, { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', name: 'Weight', default: 400 } }).project); return step(q, x => penMaster(x, 'Bold', penFor(x, 700))); };
const onNa = (p, fn) => step(p, x => replaceGlyphs(x, new Map([[2, fn(x.glyphs[2])]])));
const layered = (p, patch) => { const q = onNa(p, g => addLayer(g, { kind: 'ink', contours: [box(150, 100, 250, 200)] })); return onNa(q, g => setLayer(g, layersOf(g).filter(l => l.kind === 'ink').at(-1).id, patch)); };
const inks = (g) => (g.meta?.layers || []).filter(l => l.kind === 'ink').map(l => [l.n, l.mode || 'add', l.out !== false]);

describe('a headline style on a letter with a layer that is cut out or left out', () => {
  for (const bold of [false, true]) for (const patch of [{ mode: 'cut' }, { out: false }]) {
    it(`${bold ? 'with a Bold' : 'one master'}, ${JSON.stringify(patch)}: a design goes while another style is on, and everything comes back`, () => {
      const p = font(bold); const want = layered(p, patch).glyphs[2];
      for (const id of ['ends', 'hollow']) {
        let q = layered(style(p, 'double'), patch); q = step(q, x => putDesign(x, id, {}).project); q = style(q, 'wavy'); q = step(q, x => dropDesign(x, id).project); q = style(q, 'plain'); const g = q.glyphs[2];
        expect(inks(g)).toEqual(inks(want)); expect(g.contours).toEqual(want.contours); expect(g.meta.masters?.Bold.contours).toEqual(want.meta.masters?.Bold.contours);
      }
    });
    it(`${bold ? 'with a Bold' : 'one master'}, ${JSON.stringify(patch)}: another drawing altogether is put in its place`, () => {
      const triangle = [[[600, -300], [650, -200], [700, -300]].map(([x, y]) => ({ x, y, on: true }))];
      const q = step(style(layered(font(bold), patch), 'double'), x => setOutline(x, 2, { contours: triangle })); expect(q.glyphs[2].contours).toEqual(triangle); expect(style(q, 'plain').glyphs[2].contours).toEqual(triangle);
    });
  }
});
