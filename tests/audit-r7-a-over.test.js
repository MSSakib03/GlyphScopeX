// Seventh round of the deep audit: a letter with a layer that is cut out or left out, and a headline style on it. What was drawn on it then
// went into that layer: it was cut out or left out itself, and gone from the letter the moment it was drawn.
import { it, expect, beforeAll } from 'vitest';
import { FONTS } from './designs-hand.js';
import { setHeadline } from '../src/fontlab/engine/headStyle.js';
import { addLayer, layersOf, onGlyph, setLayer } from '../src/fontlab/engine/layers.js';
import { asInFont } from '../src/fontlab/engine/layersKept.js';
import { followAll } from '../src/fontlab/engine/follow.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { replaceGlyphs } from '../src/fontlab/engine/edits.js';
import { inkOff } from '../src/fontlab/engine/conjunctBuilder.js';
import { addMaster } from '../src/fontlab/engine/masters.js';

beforeAll(async () => { await loadPathOps(); });
const box = (x0, y0, x1, y1) => [[x0, y0], [x0, y1], [x1, y1], [x1, y0]].map(([x, y]) => ({ x, y, on: true })); const step = (p, fn) => followAll(p, fn(p));
const ink = (g) => layersOf(g).filter(l => l.kind === 'ink'); const LOW = box(700, -200, 800, -100); const has = (cs) => cs.some(c => c.length === 4 && c.every(q => q.x >= 700 && q.y <= -100));
const font = (bold) => { const p = { names: [], raw: {}, ...FONTS.Beng() }; return bold ? step(p, x => addMaster(x, { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', name: 'Weight', default: 400 } }).project) : p; };
const add = {
  'in a new layer': (p, i, c) => step(p, x => onGlyph(x, i, h => addLayer(h, { kind: 'ink', contours: [c] }))),
  'as one more shape': (p, i, c) => step(p, x => replaceGlyphs(x, new Map([[i, { ...x.glyphs[i], contours: [...x.glyphs[i].contours, c], edited: true }]]))),
};
for (const bold of [false, true]) for (const patch of [{ out: false }, { mode: 'cut' }]) for (const [how, draw] of Object.entries(add)) it(`${JSON.stringify(patch)}, ${how}${bold ? ', with a Bold' : ''}: it stays, and the other layer is as it was`, () => {
  const i = FONTS.Beng().glyphs.findIndex(g => g.unicodes.includes(0x995)); let p = step(font(bold), x => onGlyph(x, i, h => addLayer(h, { kind: 'ink', contours: [box(150, 100, 250, 200)] })));
  const top = ink(p.glyphs[i]).at(-1).id; p = step(p, x => onGlyph(x, i, h => setLayer(h, top, patch))); const plain = p; p = step(p, x => setHeadline(x, { style: 'double', amount: 40 }).project);
  const two = bold && how === 'as one more shape'; // (drawn in the main master alone)
  p = draw(p, i, LOW); expect(has(p.glyphs[i].contours)).toBe(true); if (bold && !two) expect(has(p.glyphs[i].meta.masters.Bold.contours)).toBe(true);
  p = draw(p, i, box(900, -200, 1000, -100)); expect(p.glyphs[i].contours.filter(c => c.every(q => q.x >= 700 && q.y <= -100))).toHaveLength(2);
  p = step(p, x => setHeadline(x, { style: 'plain' }).project); const g = p.glyphs[i]; const was = ink(plain.glyphs[i]);
  expect(ink(g).slice(0, 2).map(l => [l.n, l.mode, l.out])).toEqual(was.map(l => [l.n, l.mode, l.out])); expect(ink(g).slice(2).every(l => l.out && l.mode === 'add')).toBe(true);
  expect(new Set(ink(g).map(l => l.id)).size).toBe(ink(g).length); expect(inkOff(asInFont(g).contours, [...asInFont(plain.glyphs[i]).contours, LOW, box(900, -200, 1000, -100)])).toBeLessThan(0.001);
});
