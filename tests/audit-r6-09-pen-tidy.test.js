// Sixth round of the deep audit: a Bold written with a thicker pen, and points at extremes added (Problems, Actions, the editor). The Bold was taken
// for corrected by hand from then on: it stayed as it was whatever was drawn in the main master afterwards, and nothing said so.
import { it, expect, beforeAll } from 'vitest';
import { FONTS } from './designs-hand.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { followAll } from '../src/fontlab/engine/follow.js';
import { inkOff } from '../src/fontlab/engine/conjunctBuilder.js';
import { setOutline } from '../src/fontlab/engine/edits.js';
import { fixInMasters } from '../src/fontlab/engine/tidyMasters.js';
import { addPenMaster } from '../src/studio/masterTools.js';
import { editMaster } from '../src/studio/commands.js';

beforeAll(async () => { await loadPathOps(); });
const step = (p, fn) => followAll(p, fn(p)); const all = [1, 2, 3, 4, 5]; const bold = (p, i) => p.glyphs[i].meta.masters.Bold.contours; const shape = (p, i, fn) => setOutline(p, i, { contours: p.glyphs[i].contours.map(c => c.map(fn)) });
const font = () => step({ names: [], raw: {}, ...FONTS.Beng() }, x => addPenMaster(x, { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', name: 'Weight', default: 400 } }, 700).project);
const taller = (p) => step(p, x => all.reduce((q, i) => shape(q, i, o => ({ ...o, y: Math.round(o.y * 1.1) })), x));
it('goes on following the strokes after its points were tidied', () => {
  const p = font(); const t = step(p, x => fixInMasters(x, all, 'extrema')); const n = all.filter(i => bold(t, i) !== bold(p, i)); expect(n.length).toBeGreaterThan(0);
  const [q, want] = [taller(t), taller(p)]; all.forEach(i => expect([i, inkOff(bold(q, i), bold(want, i)) < 0.01]).toEqual([i, true]));
});
it('a point moved by hand in the Bold is a correction still, however little', () => {
  const p = font(); const hand = step(p, x => editMaster(x, 'Bold', q => shape(q, 1, (o, k) => (k === 1 ? { ...o, y: o.y + 1 } : o))).project); const q = taller(hand); expect(bold(q, 1)).toEqual(bold(hand, 1)); expect(bold(q, 2)).not.toEqual(bold(hand, 2));
});
