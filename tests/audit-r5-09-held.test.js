// Fifth round of the deep audit: a design put on a font with a headline style. The last step gave every letter its style again in one go,
// and held the page for as long; it gives way before each letter now, and what comes out is the same.
import { it, expect, beforeAll } from 'vitest';
import { FONTS } from './designs-hand.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { followAll } from '../src/fontlab/engine/follow.js';
import { setHeadline } from '../src/fontlab/engine/headStyle.js';
import { designMaker, designsOn, dropAllDesigns, noteDesign, noteNone, puttingDesigns, useDesign as putDesign, withDesigns } from '../src/fontlab/engine/designs.js';
import { drawnOf } from '../src/fontlab/engine/headStyle.js';

beforeAll(async () => { await loadPathOps(); });
const step = (p, fn) => followAll(p, fn(p)); const run = (gen) => { let n = 0; for (;;) { const r = gen.next(); if (r.done) return { ...r.value, n }; n++; } };
it('gives way before each letter, and gives what it gave', () => {
  const p = step({ names: [], raw: {}, ...FONTS.Beng() }, x => setHeadline(x, { style: 'double', amount: 40 }).project);
  for (const id of ['corners', 'shadow', 'slant']) { const next = noteDesign(p, id, {}); const d = drawnOf(next); const ready = new Map(designMaker(d, designsOn(next))([1, 2, 3, 4, 5])); const got = run(puttingDesigns(next, ready)); const want = putDesign(p, id, {}, ready); expect(got.n).toBeGreaterThanOrEqual(5); expect([id, got.changed]).toEqual([id, want.changed]); expect(got.project).toEqual(want.project);
    const on = step(p, x => putDesign(x, id, {}).project); const off = run(puttingDesigns(noteNone(on), new Map())); expect(off.project).toEqual(dropAllDesigns(on).project); }
  const same = run(puttingDesigns(p, new Map())); expect(same.project).toBe(p); expect(withDesigns(p).project).toBe(p);
});
