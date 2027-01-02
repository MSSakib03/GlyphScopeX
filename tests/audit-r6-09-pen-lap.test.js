// Sixth round of the deep audit: a Bold written with a thicker pen, a design on, and the main letter drawn on. How far the ends of the thicker
// headlines lie over each other was read off the letters with the design on them: with Hollow there is no end of a bar, and the Bold stood elsewhere.
import { it, expect, beforeAll } from 'vitest';
import { FONTS } from './designs-hand.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { followAll } from '../src/fontlab/engine/follow.js';
import { replaceGlyphs } from '../src/fontlab/engine/edits.js';
import { designedBase, dropDesign, toolUnderDesigns, useDesign as putDesign } from '../src/fontlab/engine/designs.js';
import { addPenMaster } from '../src/studio/masterTools.js';

beforeAll(async () => { await loadPathOps(); });
const step = (p, fn) => followAll(p, fn(p)); const pts = (cs) => cs.map(c => c.map(o => [o.x, o.y]));
it('the Bold follows a drawing under Hollow as it does without it', () => {
  const p0 = step({ names: [], raw: {}, ...FONTS.Beng() }, x => addPenMaster(x, { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', name: 'Weight', default: 400 } }, 700).project);
  const lower = (p) => replaceGlyphs(p, new Map([1, 2, 3, 4].map(i => [i, { ...p.glyphs[i], contours: p.glyphs[i].contours.map((c, k) => (k === 1 ? c.map(o => ({ ...o, y: o.y - (o.y < 100 ? 20 : 0) })) : c)) }]))); const want = step(p0, lower);
  const q = step(step(p0, x => putDesign(x, 'hollow', {}).project), x => toolUnderDesigns(x, d => ({ project: lower(d) })).project); const off = step(q, x => dropDesign(x, 'hollow').project);
  [1, 2, 3, 4].forEach((i) => { const [g, w] = [off.glyphs[i], want.glyphs[i]]; expect(w.meta.masters.Bold.contours).not.toEqual(p0.glyphs[i].meta.masters.Bold.contours); expect([g.name, pts(designedBase(q.glyphs[i], 'Bold').contours)]).toEqual([g.name, pts(w.meta.masters.Bold.contours)]); expect(pts(g.meta.masters.Bold.contours)).toEqual(pts(w.meta.masters.Bold.contours)); });
});
