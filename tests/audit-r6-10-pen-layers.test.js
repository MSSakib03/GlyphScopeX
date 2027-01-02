// Sixth round of the deep audit: a letter drawn in layers, with a Bold written with a thicker pen. A shape of the lower layer rubbed into pieces brought
// the contours in order in the Bold as well; it was then taken for corrected by hand there and followed no stroke any more.
import { it, expect, beforeAll } from 'vitest';
import { FONTS } from './designs-hand.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { followAll } from '../src/fontlab/engine/follow.js';
import { setOutline } from '../src/fontlab/engine/edits.js';
import { addLayer, onGlyph } from '../src/fontlab/engine/layers.js';
import { shapeKey } from '../src/fontlab/engine/variants.js';
import { addPenMaster } from '../src/studio/masterTools.js';

beforeAll(async () => { await loadPathOps(); });
const step = (p, fn) => followAll(p, fn(p)); const box = (x, y) => [[x, y], [x, y + 90], [x + 80, y + 90], [x + 80, y]].map(([a, b]) => ({ x: a, y: b, on: true })); const bold = (p) => p.glyphs[1].meta.masters.Bold.contours;
const font = () => { const p = step({ names: [], raw: {}, ...FONTS.Latn() }, x => addPenMaster(x, { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', name: 'Weight', default: 400 } }, 700).project); return step(p, x => onGlyph(x, 1, g => addLayer(g, { kind: 'ink', contours: [box(120, 20)] }))); };
const known = (p) => expect(p.glyphs[1].meta.penMade.Bold).toBe(shapeKey(bold(p)));
const goesOn = (p) => { known(p); const q = step(p, x => setOutline(x, 1, { contours: x.glyphs[1].contours.slice(1) })); expect(bold(q)).toHaveLength(bold(p).length - 1); known(q); };
it('the Bold goes on following after a shape of the lower layer came apart', () => {
  const p = font(); const [a, b, top] = p.glyphs[1].contours; expect(p.glyphs[1].contours).toHaveLength(3); const q = step(p, x => setOutline(x, 1, { contours: [a, top, box(300, 20), box(300, 200)] }));
  expect(b).toBeTruthy(); expect(q.glyphs[1].contours.at(-1)).toEqual(top); goesOn(q); // (the pieces lie in the lower layer: before the shape on top)
});
