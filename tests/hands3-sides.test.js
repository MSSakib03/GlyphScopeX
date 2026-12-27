// Sides proposed for a new letter: never negative, headline scripts by their rule, words for what was set, and a
// status that marks a letter whose sides nobody set.
import { beforeAll, describe, expect, it } from 'vitest';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { brushById } from '../src/fontlab/engine/brushes.js';
import { drawPiece, strokePiece } from '../src/fontlab/engine/live.js';
import { setSource, sourceOf } from '../src/fontlab/engine/source.js';
import * as opentype from 'opentype.js';
import { createFont } from '../src/fontlab/engine/newFont.js';
import { setOutline, setSpacing } from '../src/fontlab/engine/edits.js';
import { inkBounds } from '../src/fontlab/engine/project.js';
import { LEAST_SIDE, headlineSides, proposeSides, sidesByHand, sidesSaid, sidesState, sidesToCheck, withProposedSides } from '../src/fontlab/engine/sidesAfterStroke.js';
import { putTraced } from '../src/studio/tracedGlyph.js';

const P = (pts) => pts.map(([x, y]) => ({ x, y, on: true }));
const box = (x0, y0, x1, y1) => P([[x0, y0], [x0, y1], [x1, y1], [x1, y0]]);
const N = [box(100, 0, 180, 500), box(340, 0, 420, 500), box(100, 420, 420, 500)];
// open shapes as a hand draws them over a pale letter 550 wide: the ink reaches out of the width
const L = [box(80, 0, 170, 700), box(170, 0, 582, 85)];
const T = [box(-20, 615, 607, 700), box(245, 0, 335, 615)];
const V = [P([[-56, 700], [50, 700], [300, 120], [500, 700], [596, 700], [350, 0], [250, 0]])];
const KA = [box(-33, 600, 618, 650), box(300, 0, 360, 650), P([[60, 300], [290, 460], [290, 140]])]; // ক: the headline runs out of both sides of the pale letter's width
const GA = [box(260, 600, 520, 650), box(420, 0, 480, 650), P([[60, 300], [290, 460], [290, 140]])]; // গ: open on the left

describe('sides proposed for a new letter', () => {
  let latin; let bangla; const at = (p, ch) => p.glyphs.findIndex(g => g.unicodes.includes(ch.codePointAt(0)));
  const sides = (p, gid) => { const b = inkBounds(p, gid); return [Math.round(b.xMin), Math.round(p.glyphs[gid].advance - b.xMax)]; };
  beforeAll(async () => {
    latin = await createFont({ family: 'T', cps: [...'nLTVI'].map(c => c.codePointAt(0)), opentype, metrics: { ascender: 800, descender: -200, lineGap: 0, xHeight: 500, capHeight: 700 } });
    latin = setSpacing(setOutline(latin, at(latin, 'n'), { contours: N }), at(latin, 'n'), { lsb: 60, rsb: 60 });
    bangla = await createFont({ family: 'B', cps: [...'কবগ'].map(c => c.codePointAt(0)), opentype, metrics: { ascender: 850, descender: -300, lineGap: 0, xHeight: 520, capHeight: 650 } });
  });
  const drawn = (p, ch, contours, advance = 550) => { const i = at(p, ch); const q = setOutline(p, i, { contours }); return { ...q, glyphs: q.glyphs.map((g, k) => (k === i ? { ...g, advance } : g)) }; };

  it('never gives a negative side: L, T and V measured against n keep a little white', () => {
    [['L', L], ['T', T], ['V', V]].forEach(([ch, contours]) => {
      const p = drawn(latin, ch, contours); const i = at(p, ch);
      expect(Math.min(...sides(p, i)), `${ch} as drawn`).toBeLessThan(0);
      const got = proposeSides(p, i); expect(got.why, ch).toEqual({ left: 'shape', right: 'shape' });
      expect(got.lsb, ch).toBeGreaterThanOrEqual(1000 * LEAST_SIDE); expect(got.rsb, ch).toBeGreaterThanOrEqual(1000 * LEAST_SIDE);
      const set = withProposedSides(p, [i]).project; expect(Math.min(...sides(set, i)), ch).toBeGreaterThanOrEqual(10);
      expect(set.glyphs[i].advance, ch).toBe(got.advance);
    });
    // the straight side of L is still measured: about the n's own side
    const l = proposeSides(drawn(latin, 'L', L), at(latin, 'L')); expect(Math.abs(l.lsb - 60)).toBeLessThanOrEqual(8); expect(l.rsb).toBeLessThan(l.lsb);
  });
  it('a headline script follows its rule: ক joins on both sides, গ keeps white on its open side, neither is negative', () => {
    let p = drawn(bangla, 'ক', KA); const ka = at(p, 'ক'); expect(sides(p, ka)).toEqual([-33, -68]);
    p = withProposedSides(p, [ka]).project; expect(sides(p, ka)).toEqual([0, 0]);
    p = drawn(p, 'গ', GA); const ga = at(p, 'গ'); const got = proposeSides(p, ga);
    expect(got.rsb).toBe(0); expect(got.lsb).toBeGreaterThanOrEqual(10); expect(got.why.right).toBe('headline');
  });
  it('a headline written with the reed pen joins too: a little over or under the line, its ends cut aslant by the pen', async () => {
    await loadPathOps();
    const line = (x0, y0, x1, y1, n = 20) => Array.from({ length: n + 1 }, (_, i) => ({ x: x0 + ((x1 - x0) * i) / n, y: y0 + ((y1 - y0) * i) / n, t: i * 8 }));
    const pen = (p, l) => drawPiece(p, strokePiece({ line: l, size: 80, brush: brushById('bangla-reed') }));
    const lined = setSource(bangla, { settings: { ...sourceOf(bangla).settings, headline: 520 } }); const ka = at(lined, 'ক');
    [490, 505, 520, 540, 555].forEach((y) => {
      const p = setOutline(lined, ka, { contours: [...pen(lined, line(10, y, 560, y)), ...pen(lined, line(420, y, 420, 0))] });
      expect(Math.min(...sides(p, ka)), `as drawn at ${y}`).toBeLessThan(0);
      expect(headlineSides(p, ka), `headline at ${y}`).toEqual({ left: true, right: true });
      // (the pen cuts both ends aslant: at 0 a slit as wide as the slant would stand between two letters)
      const got = sides(withProposedSides(p, [ka]).project, ka); got.forEach((v) => { expect(v, `headline at ${y}`).toBeLessThan(-30); expect(v, `headline at ${y}`).toBeGreaterThan(-70); });
    });
    // a letter whose bowl reaches further left than its headline is open there, and joins at the right
    const ga = at(lined, 'গ'); const open = setOutline(lined, ga, { contours: [...pen(lined, line(300, 520, 560, 520)), ...pen(lined, line(470, 520, 470, 0)), ...pen(lined, line(60, 300, 60, 120))] });
    expect(headlineSides(open, ga)).toEqual({ left: false, right: true }); const got = proposeSides(open, ga); expect(got.rsb).toBeLessThan(0); expect(got.why.right).toBe('headline'); expect(got.lsb).toBeGreaterThanOrEqual(10);
    // a stem alone at the edge is no headline: it is not as long as a headline is
    const stem = setOutline(lined, ga, { contours: [...pen(lined, line(60, 540, 60, 0)), ...pen(lined, line(60, 300, 300, 60))] });
    expect(headlineSides(stem, ga)).toEqual({ left: false, right: false });
  });
  it('says what was set, in words for a message', () => {
    const p = drawn(latin, 'I', [box(200, 0, 290, 700)]); const i = at(p, 'I'); const got = withProposedSides(p, [i]);
    const said = sidesSaid(got.project, i, got.proposals[i]);
    expect(said).toBe(`Sides set: ${got.proposals[i].lsb} · ${got.proposals[i].rsb}, measured against n`); expect(said).toMatch(/^Sides set: \d+ · \d+/);
    const b = drawn(bangla, 'ক', KA); expect(sidesSaid(b, at(b, 'ক'), proposeSides(b, at(b, 'ক')))).toBe('Sides set: 0 · 0, 0 where the headline joins the next letter');
    const lone = await0(latin, at); expect(sidesSaid(lone.p, lone.i, proposeSides(lone.p, lone.i))).toMatch(/the usual white, until there is a letter to measure against$/);
    expect(sidesSaid(p, i, null)).toBe('');
  });
  it('marks a letter whose sides came from the pale letter and were never set', () => {
    const p = drawn(bangla, 'ক', KA); const ka = at(p, 'ক');
    expect(sidesState(p, ka)).toMatchObject({ state: 'model', lsb: -33, rsb: -68, negative: true }); expect(sidesState(p, ka).note).toMatch(/^Sides not set yet \(-33 · -68\).*reaches out of its width$/);
    expect(sidesState(p, at(p, 'ব'))).toMatchObject({ state: 'empty', note: '' });
    const set = withProposedSides(p, [ka]).project; expect(sidesState(set, ka)).toMatchObject({ state: 'proposed', lsb: 0, rsb: 0, negative: false, note: '' });
    const hand = sidesByHand(setSpacing(p, ka, { lsb: -5, rsb: 20 }), [ka]); expect(sidesState(hand, ka)).toMatchObject({ state: 'hand', negative: true }); expect(sidesState(hand, ka).note).toMatch(/^A side is below 0 \(-5 · 20\)/);
    expect(sidesToCheck(p).map(x => x.gid)).toEqual([ka]); expect(sidesToCheck(set)).toEqual([]);
    // proposed once, proposed again changes nothing
    expect(withProposedSides(set, [ka]).project).toBe(set);
  });
  it('a traced letter of a headline script keeps white on the side its headline leaves open', () => {
    const shift = (cs, dx) => cs.map(c => c.map(pt => ({ ...pt, x: pt.x + dx })));
    const full = putTraced(bangla, at(bangla, 'ক'), shift(KA, 200), { cp: 0x995 }); expect(sides(full, at(bangla, 'ক'))).toEqual([0, 0]);
    const open = putTraced(bangla, at(bangla, 'গ'), shift(GA, 200), { cp: 0x997 }); expect(sides(open, at(bangla, 'গ'))).toEqual([60, 0]);
  });
});
function await0(latin, at) { const bare = { ...latin, glyphs: latin.glyphs.map((g, k) => (k === at(latin, 'n') ? { ...g, contours: [] } : g)) }; const i = at(bare, 'I'); const p = setOutline(bare, i, { contours: [box(200, 0, 290, 700)] }); return { p, i }; }
