// Sixth round of the deep audit: after a change of its letters a conjunct was put together in one go, a thicker stroke worked out for each of
// its parts: about a tenth of a second for one conjunct of a real Bengali font, while the page stood still. It gives way after each part now.
import { it, expect, beforeAll } from 'vitest';
import { FONTS } from './designs-hand.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { composeConjunct, followingConjuncts, makeConjuncts, resolveConjunct } from '../src/fontlab/engine/conjunctBuilder.js';
import { followAll } from '../src/fontlab/engine/follow.js';
import { replaceGlyphs } from '../src/fontlab/engine/edits.js';

beforeAll(async () => { await loadPathOps(); });
it('a conjunct that follows its letters gives way between its parts, and is the same conjunct', () => {
  const own = FONTS.Beng(); const p0 = { names: [], raw: {}, ...own, glyphs: [...own.glyphs, { name: 'uni09CD', unicodes: [0x9CD], advance: 0, contours: [], components: [] }] };
  const p = followAll(p0, makeConjuncts(p0, ['ন্ব', 'ক্ত']).project); const made = p.glyphs.flatMap((g, i) => (g.meta?.conjunct ? [i] : [])); expect(made).toHaveLength(2);
  const next = replaceGlyphs(p, new Map([1, 2, 3, 4, 5].map(i => [i, { ...p.glyphs[i], contours: p.glyphs[i].contours.map(c => c.map(o => ({ ...o, y: Math.round(o.y * 1.04) }))) }])));
  const gen = followingConjuncts(p, next); let n = 0; let r = gen.next(); while (!r.done) { n++; r = gen.next(); }
  const parts = made.reduce((s, i) => s + resolveConjunct(p, p.glyphs[i].meta.conjunct).items.length, 0); expect(parts).toBeGreaterThan(3); expect(n).toBeGreaterThan(2 * parts);
  made.forEach((i) => { const g = r.value.glyphs[i]; expect(g.contours).not.toEqual(p.glyphs[i].contours); const want = composeConjunct(r.value, g.meta.conjunct); expect([g.contours, g.advance]).toEqual([want.contours, want.advance]); });
});
