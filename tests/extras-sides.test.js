import { beforeAll, describe, it, expect } from 'vitest';
import * as opentype from 'opentype.js';
import { createFont } from '../src/fontlab/engine/newFont.js';
import { setOutline, setSpacing } from '../src/fontlab/engine/edits.js';
import { inkBounds } from '../src/fontlab/engine/project.js';
import { setMeta, cleanMeta } from '../src/fontlab/engine/source.js';
import { autoSides } from '../src/fontlab/engine/autoSides.js';
import { letterSides } from '../src/fontlab/engine/pictureFit.js';
import { headlineSides, proposeSides, sidesByHand, sidesSetByHand, withProposedSides } from '../src/fontlab/engine/sidesAfterStroke.js';

// Side bearings proposed after a stroke (S5).

const box = (x0, y0, x1, y1) => [{ x: x0, y: y0, on: true }, { x: x0, y: y1, on: true }, { x: x1, y: y1, on: true }, { x: x1, y: y0, on: true }];
const round = (cx, cy, rx, ry) => Array.from({ length: 24 }, (_, i) => { const a = -(i / 24) * 2 * Math.PI; return { x: Math.round(cx + rx * Math.cos(a)), y: Math.round(cy + ry * Math.sin(a)), on: true }; });
const N = [box(100, 0, 180, 500), box(340, 0, 420, 500), box(100, 420, 420, 500)]; // an n of straight stems, drawn 100 from the origin
const O = [round(300, 250, 230, 260)];
// Bangla: a headline 600–650. ক: the line runs over the whole letter. গ: only over its right half, the left side is open.
const KA = [box(40, 600, 520, 650), box(300, 0, 360, 650), round(170, 300, 120, 160)];
const GA = [box(260, 600, 520, 650), box(420, 0, 480, 650), round(170, 300, 120, 160)];
const BA = [box(40, 600, 500, 650), box(380, 0, 440, 650), box(120, 150, 440, 210)];

describe('side bearings proposed after a stroke', () => {
  let latin; let bangla; const at = (p, ch) => p.glyphs.findIndex(g => g.unicodes.includes(ch.codePointAt(0)));
  const sides = (p, gid) => { const b = inkBounds(p, gid); return [Math.round(b.xMin), Math.round(p.glyphs[gid].advance - b.xMax)]; };
  beforeAll(async () => {
    latin = await createFont({ family: 'T', cps: [...'noHv'].map(c => c.codePointAt(0)).concat(0x301), opentype, metrics: { ascender: 800, descender: -200, lineGap: 0, xHeight: 500, capHeight: 700 } });
    bangla = await createFont({ family: 'B', cps: [...'কবগখ'].map(c => c.codePointAt(0)), opentype, metrics: { ascender: 850, descender: -300, lineGap: 0, xHeight: 520, capHeight: 650 } });
  });

  it('with nothing to measure against, a letter gets the usual white of its script, and says it is not settled', () => {
    const p = setOutline(latin, at(latin, 'o'), { contours: O }); const got = proposeSides(p, at(p, 'o'));
    const two = Math.round(letterSides(p, 111) * 2 / 3); expect(got).toMatchObject({ lsb: two, rsb: two, curved: true, why: { left: 'usual', right: 'usual' }, ref: at(p, 'o'), settled: false });
    expect(got.lsb).toBe(40); expect(got.advance).toBe(40 + 460 + 40); // a curve gets two thirds of a stem's 60
    // the reference letter itself is never measured against itself
    const q = setOutline(latin, at(latin, 'n'), { contours: N }); expect(proposeSides(q, at(q, 'n')).why).toEqual({ left: 'usual', right: 'usual' });
  });

  it('once the straight letter is drawn, the others are measured against it, as the ";" key does', () => {
    let p = setOutline(latin, at(latin, 'n'), { contours: N }); p = setSpacing(p, at(p, 'n'), { lsb: 70, rsb: 70 });
    p = setOutline(p, at(p, 'o'), { contours: O }); const o = at(p, 'o');
    const got = proposeSides(p, o); const key = autoSides(p, [o]).project;
    expect([got.lsb, got.rsb]).toEqual(sides(key, o)); expect(got.why).toEqual({ left: 'shape', right: 'shape' }); expect(got.settled).toBe(true); expect(got.ref).toBe(at(p, 'n'));
    // a round letter stands closer than a straight one
    expect(got.lsb).toBeLessThan(70); expect(got.lsb).toBeGreaterThan(10); expect(got.lsb).toBe(got.rsb);
    // a second straight letter gets the straight letter's own sides
    p = setOutline(p, at(p, 'H'), { contours: N.slice(0, 2).concat([box(100, 300, 420, 380)]) });
    const h = proposeSides(p, at(p, 'H')); expect(Math.abs(h.lsb - 70)).toBeLessThanOrEqual(2); expect(Math.abs(h.rsb - 70)).toBeLessThanOrEqual(2);
  });

  it('sets them, moves the ink with them, and changes nothing the second time', () => {
    // (the n was spaced by hand, as the screen marks it: it is left alone, and the others are measured against it)
    let p = setOutline(latin, at(latin, 'n'), { contours: N }); p = sidesByHand(setSpacing(p, at(p, 'n'), { lsb: 70, rsb: 70 }), [at(p, 'n')]);
    p = setOutline(p, at(p, 'o'), { contours: O }); const o = at(p, 'o'); const want = proposeSides(p, o);
    const res = withProposedSides(p, [o, at(p, 'n'), at(p, 'v')]);
    expect(res.changed).toEqual([o]); expect(sides(res.project, o)).toEqual([want.lsb, want.rsb]); expect(res.project.glyphs[o].advance).toBe(want.advance);
    expect(res.proposals[o]).toEqual(want); expect(at(p, 'v') in res.proposals).toBe(false);
    const again = withProposedSides(res.project, [o]); expect(again.project).toBe(res.project); expect(again.changed).toEqual([]);
  });

  it('a headline keeps 0 where it reaches the edge of the letter, and only there', () => {
    let p = setOutline(bangla, at(bangla, 'ক'), { contours: KA });
    expect(headlineSides(p, at(p, 'ক'))).toEqual({ left: true, right: true });
    const ka = proposeSides(p, at(p, 'ক')); expect(ka).toMatchObject({ lsb: 0, rsb: 0, advance: 480, why: { left: 'headline', right: 'headline' }, settled: true });
    // গ: the headline covers the right half only. Its right side joins; its left side is spaced
    p = setOutline(p, at(p, 'গ'), { contours: GA }); p = setOutline(p, at(p, 'ব'), { contours: BA });
    expect(headlineSides(p, at(p, 'গ'))).toEqual({ left: false, right: true });
    const ga = proposeSides(p, at(p, 'গ')); expect(ga.rsb).toBe(0); expect(ga.why).toEqual({ left: 'shape', right: 'headline' }); expect(ga.lsb).not.toBe(0);
    // with no letter to measure against, the open side gets the white other scripts use, not 0
    const lone = setOutline(bangla, at(bangla, 'গ'), { contours: GA }); const g1 = proposeSides(lone, at(lone, 'গ'));
    expect(g1).toMatchObject({ rsb: 0, lsb: 60, why: { left: 'usual', right: 'headline' }, settled: false });
    // the rule holds whatever the shapes would say: ক set against ব still joins on both sides
    const res = withProposedSides(p, [at(p, 'ক'), at(p, 'গ')]); expect(sides(res.project, at(p, 'ক'))).toEqual([0, 0]); expect(sides(res.project, at(p, 'গ'))[1]).toBe(0);
    // a Latin letter has no headline to ask about
    expect(headlineSides(setOutline(latin, at(latin, 'o'), { contours: O }), at(latin, 'o'))).toBe(null);
  });

  it('proposes nothing for sides set by hand or by a link, for a mark, and for a glyph without ink', () => {
    let p = setOutline(latin, at(latin, 'n'), { contours: N }); p = setOutline(p, at(p, 'o'), { contours: O }); const o = at(p, 'o');
    expect(proposeSides(p, at(p, 'v'))).toBe(null); expect(proposeSides(p, 9999)).toBe(null);
    const hand = sidesByHand(p, [o]); expect(sidesSetByHand(hand.glyphs[o])).toBe(true); expect(proposeSides(hand, o)).toBe(null);
    expect(withProposedSides(hand, [o]).project).toBe(hand);
    // the mark is kept with the font's own data, and can be taken off again
    expect(cleanMeta(hand.glyphs[o].meta)).toEqual({ sidesBy: 'hand' }); expect(proposeSides(sidesByHand(hand, [o], false), o)).not.toBe(null);
    const link = setMeta(p, [o], { metrics: { lsb: '=n' } }); expect(proposeSides(link, o)).toBe(null);
    const m = at(p, '\u0301'); const marked = setOutline(p, m, { contours: [box(-200, 550, -100, 650)] }); expect(proposeSides({ ...marked, glyphs: marked.glyphs.map((g, i) => (i === m ? { ...g, advance: 0 } : g)) }, m)).toBe(null);
  });
});
