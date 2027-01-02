// Seventh round of the deep audit: a letter built from others was tidied (which draws it out) while its parts showed designs. The main master
// went on knowing the drawing beneath; the Bold lost the same points, looked a little less like itself, and had the designs for good.
import { it, expect, beforeAll } from 'vitest';
import { FONTS } from './designs-hand.js';
import { followParts, designedBase, useDesign as putDesign } from '../src/fontlab/engine/designs.js';
import { followAll } from '../src/fontlab/engine/follow.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { addMaster, masterDrawnOut } from '../src/fontlab/engine/masters.js';
import { resolveContours } from '../src/fontlab/engine/project.js';

beforeAll(async () => { await loadPathOps(); });
const step = (p, fn) => followAll(p, fn(p));
/** A letter of parts, with a Bold, under Hollow letters; then drawn out with one point less, the Bold's other points `far` off. */
const tidied = (far, less = true) => {
  const own = FONTS.Beng(); const part = own.glyphs.findIndex(g => g.contours.length); let p = { names: [], raw: {}, ...own, glyphs: [...own.glyphs, { name: 'both', unicodes: [], advance: 1200, contours: [], components: [{ glyph: part, a: 1, b: 0, c: 0, d: 1, dx: 40, dy: 0 }] }] };
  p = step(p, x => addMaster(x, { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', name: 'Weight', default: 400 } }).project); p = step(p, x => putDesign(x, 'hollow', {}).project); const gid = p.glyphs.length - 1;
  const mid = (cs) => cs.map((c, i) => { const [a, b] = c; return i ? c : [a, { ...a, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, on: true }, ...c.slice(1)]; }); const main = resolveContours(p, gid); const bold = masterDrawnOut(p, gid, 'Bold').contours; const go = less ? mid : cs => cs;
  const g = { ...p.glyphs[gid], components: [], contours: go(main), meta: { ...p.glyphs[gid].meta, masters: { Bold: { advance: p.glyphs[gid].advance, contours: go(bold).map(c => c.map((q, k) => (k % 2 ? q : { ...q, x: q.x + far }))) } } } };
  const q = followParts(p, { ...p, glyphs: p.glyphs.map((x, i) => (i === gid ? g : x)) }); return { main: designedBase(q.glyphs[gid]), bold: designedBase(q.glyphs[gid], 'Bold') };
};
it('the Bold goes on knowing the drawing beneath, as the main master does', () => { const { main, bold } = tidied(6); expect(main).toBeTruthy(); expect(bold).toBeTruthy(); });
it('a Bold changed by itself, the main one left alone, is a drawing of its own', () => { const { main, bold } = tidied(6, false); expect(main).toBeTruthy(); expect(bold).toBeNull(); });
