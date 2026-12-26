import { describe, it, expect } from 'vitest';
import * as opentype from 'opentype.js';
import { buildFontFile } from '../src/fontlab/labExport.js';
import { withoutUndrawn } from '../src/studio/exportTools.js';
import { replaceGlyphs } from '../src/fontlab/engine/edits.js';
import { followAll } from '../src/fontlab/engine/follow.js';
import { draftConjuncts } from '../src/fontlab/engine/conjunctBuilder.js';
import { clear, draw, fontOf } from './fit-hand.js';

const conj = (p, text) => p.glyphs.find(g => !g.removed && g.meta?.conjunct?.text === text);
const namesIn = async (p) => { const f = opentype.parse(await buildFontFile(withoutUndrawn(p), { format: 'ttf', compact: true })); return Array.from({ length: f.glyphs.length }, (_, i) => f.glyphs.get(i).name); };

describe('a conjunct made from letters follows them (H2-004)', () => {
  it('goes when its letter is emptied, out of the font and out of the file, and comes back with the letter', async () => {
    let p = draw(await fontOf(['lang:bn'], ['Beng']), 'গ্');
    expect(conj(p, 'গ্গ').contours.length).toBeGreaterThan(0); expect(await namesIn(p)).toContain('uni0997_uni0997');
    p = clear(p, 'গ');
    expect(conj(p, 'গ্গ').contours).toEqual([]); expect(conj(p, 'গ্গ').meta.conjunct.live).toBe(true);
    const names = await namesIn(p); expect(names).not.toContain('uni0997_uni0997'); expect(names).not.toContain('uni0997');
    expect(draftConjuncts(p).map(d => d.text)).not.toContain('গ্গ');
    p = draw(p, 'গ'); expect(conj(p, 'গ্গ').contours.length).toBeGreaterThan(0); expect(await namesIn(p)).toContain('uni0997_uni0997');
  });
  it('goes when one of two letters is emptied, and the others stay', async () => {
    let p = draw(await fontOf(['lang:bn'], ['Beng']), 'কত্');
    expect(conj(p, 'ক্ত').contours.length).toBeGreaterThan(0); expect(conj(p, 'ক্ক').contours.length).toBeGreaterThan(0);
    p = clear(p, 'ত');
    expect(conj(p, 'ক্ত').contours).toEqual([]); expect(conj(p, 'ত্ত').contours).toEqual([]); expect(conj(p, 'ক্ক').contours.length).toBeGreaterThan(0);
    expect(p.glyphs.filter(g => g.meta?.conjunct && g.contours.length).every(g => !g.meta.conjunct.text.includes('ত'))).toBe(true);
  });
  it('leaves a conjunct that was drawn by hand: that one is the person’s own', async () => {
    let p = draw(await fontOf(['lang:bn'], ['Beng']), 'কত্');
    const gid = p.glyphs.indexOf(conj(p, 'ক্ত')); const own = [[{ x: 10, y: 0, on: true }, { x: 610, y: 0, on: true }, { x: 310, y: 640, on: true }]];
    p = followAll(p, replaceGlyphs(p, new Map([[gid, { ...p.glyphs[gid], contours: own, edited: true }]])));
    expect(p.glyphs[gid].meta.conjunct.live).toBe(false);
    p = clear(p, 'ত'); expect(p.glyphs[gid].contours).toEqual(own);
  });
});
