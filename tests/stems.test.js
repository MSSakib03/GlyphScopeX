import { describe, it, expect } from 'vitest';
import { stemAt, stemNear, setStemWidth, moveEdges, explicitContours, commonStems, nextStem, thicknessMap, thicknessHue } from '../src/fontlab/engine/stems.js';
import { spacingRef, autoSides, autoPair } from '../src/fontlab/engine/autoSides.js';
import { autoKernValues } from '../src/fontlab/engine/autoKern.js';
import { drawGroups, nextToDraw } from '../src/studio/drawingOrder.js';
import { roundedRectContour } from '../src/fontlab/engine/canvasOps.js';
import { exactBounds } from '../src/fontlab/engine/outline.js';

const P = (x, y) => ({ x, y, on: true });
const rect = (x0, y0, x1, y1) => roundedRectContour({ x: x0, y: y0 }, { x: x1, y: y1 });
// an L: an upright 80 wide and a foot 60 high
const L = [[P(50, 0), P(50, 700), P(130, 700), P(130, 60), P(400, 60), P(400, 0)]];
const K = 0.5523;
const circle = (cx, cy, rad) => { const h = rad * K; const C = (x, y) => ({ x: Math.round(x), y: Math.round(y), on: false, cubic: true }); const S = (x, y) => ({ x, y, on: true, smooth: true }); return [S(cx, cy + rad), C(cx + h, cy + rad), C(cx + rad, cy + h), S(cx + rad, cy), C(cx + rad, cy - h), C(cx + h, cy - rad), S(cx, cy - rad), C(cx - h, cy - rad), C(cx - rad, cy - h), S(cx - rad, cy), C(cx - rad, cy + h), C(cx - h, cy + rad)]; };
const glyph = (ch, contours, advance = 500) => ({ name: ch, unicodes: [ch.codePointAt(0)], contours, components: [], advance, meta: {} });
const project = (glyphs) => ({ upm: 1000, glyphs, hhea: { ascender: 800, descender: -200 }, os2: { sxHeight: 500, sCapHeight: 700 }, source: {}, design: {} });

describe('stems in plain outlines', () => {
  it('finds the stroke under a point, measured the short way', () => {
    const up = stemAt(L, 90, 400);
    expect([up.axis, Math.round(up.width)]).toEqual(['x', 80]);
    const foot = stemAt(L, 300, 30);
    expect([foot.axis, Math.round(foot.width)]).toEqual(['y', 60]);
    expect(stemAt(L, 300, 400)).toBe(null);
  });
  it('makes it thicker from the centre or from one side, and moves it', () => {
    const st = stemAt(L, 90, 400);
    const xs = (cs) => [...new Set(cs[0].map(p => p.x))].sort((a, b) => a - b);
    expect(xs(setStemWidth(L, st, 100))).toEqual([40, 140, 400]);
    expect(xs(setStemWidth(L, st, 100, 'lo'))).toEqual([50, 150, 400]);
    expect(xs(setStemWidth(L, st, 100, 'hi'))).toEqual([30, 130, 400]);
    expect(xs(moveEdges(L, st, 25, 25))).toEqual([75, 155, 400]);
    expect(setStemWidth(L, st, 80)).toBe(L);
  });
  it('takes the side of a round letter with its handles, and leaves the rest of the round', () => {
    const o = [circle(250, 250, 250), circle(250, 250, 180).slice().reverse()];
    const st = stemAt(o, 35, 250);
    expect(Math.round(st.width)).toBe(70);
    const next = setStemWidth(o, st, 90);
    const b = exactBounds(next);
    expect(Math.round(b.xMin)).toBe(-10); expect(Math.round(b.xMax)).toBe(500); expect(Math.round(b.yMax)).toBe(500);
    expect(Math.round(stemAt(next, 35, 250).width)).toBe(90);
  });
  it('writes implied TrueType points out only where there are some', () => {
    expect(explicitContours(L)).toBe(L);
    const q = [[P(0, 0), { x: 0, y: 100, on: false }, { x: 100, y: 100, on: false }, P(100, 0)]];
    expect(explicitContours(q)[0]).toHaveLength(5);
  });
  it('knows the widths the font uses and steps between them', () => {
    const p = project([glyph('l', [rect(50, 0, 130, 700)]), glyph('i', [rect(50, 0, 131, 500)]), glyph('H', [rect(50, 0, 150, 700)]), glyph('I', [rect(50, 0, 150, 700)]), glyph('T', [rect(50, 0, 150, 700)])]);
    const s = commonStems(p);
    expect(s.x.map(q => q.w)).toEqual([100, 80]);
    expect(nextStem(s.x, 80, 1)).toBe(100); expect(nextStem(s.x, 100, -1)).toBe(80); expect(nextStem(s.x, 100, 1)).toBe(110);
  });
  it('colours even strokes alike and uneven ones apart', () => {
    const even = thicknessMap([rect(0, 0, 80, 700)]);
    expect(even.rays.length).toBeGreaterThan(20);
    expect([Math.round(even.min), Math.round(even.max)]).toEqual([80, 80]);
    expect(thicknessHue(80, even.min, even.max)).toBe(140);
    const uneven = thicknessMap([rect(0, 0, 60, 700), rect(200, 0, 320, 700)]);
    expect(thicknessHue(60, uneven.min, uneven.max)).toBe(220); expect(thicknessHue(120, uneven.min, uneven.max)).toBe(0);
  });
});

describe('automatic side bearings', () => {
  const n = glyph('n', [rect(60, 0, 440, 500)]); const o = glyph('o', [rect(0, 0, 300, 500)], 300);
  it('spaces a letter against the first straight letter that is drawn', () => {
    const p = project([n, o]);
    expect(spacingRef(p, 1).ref).toBe(0);
    const res = autoSides(p, [0, 1]);
    expect(res.changed).toEqual([1]); expect(res.refs).toEqual([0]);
    expect(res.project.glyphs[1].advance).toBe(300 + 120);
  });
  it('says what to draw first', () => {
    const p = project([glyph('ক', []), glyph('ত', [rect(0, 0, 300, 500)])]);
    const res = autoSides(p, [1]);
    expect(res.missing).toEqual([['ক', 'ব']]); expect(res.project).toBe(p);
    expect(autoSides(project([glyph('ব', [rect(50, 0, 350, 500)], 400), glyph('ত', [rect(0, 0, 300, 500)])]), [1]).changed).toEqual([1]);
  });
  it('kerns one pair by what its shapes ask, against the white of the reference letter', () => {
    // a T reaches out above the n: the white under its bar asks for kerning; two upright sides ask for none,
    // however wide their side bearings are (that is spacing, not kerning)
    const arm = glyph('T', [rect(20, 620, 480, 700), rect(210, 0, 290, 700)], 500);
    const p = project([n, arm]);
    expect(autoPair(p, 1, 0, { bottom: -200, top: 800 })).toBeLessThan(0);
    expect(autoPair(project([n, glyph('v', [rect(110, 0, 390, 500)])]), 0, 1, { bottom: -200, top: 800 })).toBe(0);
    expect(autoPair(p, 0, 0, { bottom: -200, top: 800 })).toBe(0);
    expect(autoPair(project([glyph('n', []), n]), 0, 1, { bottom: -200, top: 800 })).toBe(null);
  });
});

describe('one pair and the whole font', () => {
  it('give a pair the same kerning', () => {
    // (L and T as they are drawn: a stem with a foot, a stem under a bar; plain blocks ask for no kerning at all)
    const letters = [...[['H', 60, 440], ['I', 60, 440], ['N', 60, 440], ['M', 60, 440]].map(([ch, a, b]) => glyph(ch, [rect(a, 0, b, 700)])), glyph('L', [rect(60, 0, 140, 700), rect(60, 0, 420, 80)], 440), glyph('T', [rect(20, 620, 480, 700), rect(210, 0, 290, 700)], 500)];
    const p = project(letters); const ids = letters.map((_, i) => i);
    const all = autoKernValues(p, ids.flatMap(a => ids.map(b => [a, b])), { resolve: (q, g) => q.glyphs[g].contours, bottom: -200, top: 800 });
    expect(all.length).toBeGreaterThan(0);
    ids.forEach(a => ids.forEach((b) => expect(autoPair(p, a, b, { bottom: -200, top: 800 })).toBe(all.find(v => v.left === a && v.right === b)?.value ?? 0)));
  });
});

describe('letters in drawing groups', () => {
  const box = [rect(0, 0, 300, 500)];
  const p = project([...'তরকবনধ'].map(ch => glyph(ch, ch === 'ব' ? box : [])).concat([glyph('n', []), glyph('ə', [])]));
  const groups = drawGroups(p);
  it('puts key letters first and the main script before others, each letter once', () => {
    expect(groups[0].title).toBe('Key letters');
    expect(groups[0].glyphs.map(x => x.ch).join('')).toBe('বকতন');
    expect(groups[1].glyphs.map(x => x.ch).join('')).toBe('রধ');
    expect(groups[0].done).toBe(1);
    expect(groups.flatMap(q => q.glyphs)).toHaveLength(8);
    expect(groups.at(-1).glyphs[0].ch).toBe('ə');
  });
  it('goes on with the rest of the group, then the next group', () => {
    const id = (ch) => p.glyphs.findIndex(g => g.name === ch);
    expect(nextToDraw(groups, id('ব')).ch).toBe('ক');
    expect(nextToDraw(groups, id('ন')).ch).toBe('ক');
    expect(nextToDraw(groups, id('ধ')).ch).toBe('র');
    expect(nextToDraw([], 0)).toBe(null);
  });
});

describe('a stem aimed at from just outside', () => {
  it('is found beside its edge, not past its end and not from far', () => {
    expect(stemAt(L, 134, 400)).toBe(null); expect(stemNear(L, 134, 400, 8)).toMatchObject({ axis: 'x', lo: 50, hi: 130 }); expect(stemNear(L, 45, 400, 8)).toMatchObject({ lo: 50 });
    expect(stemNear(L, 145, 400, 8)).toBe(null); expect(stemNear(L, 90, 705, 8)).toBe(null); expect(stemNear(L, 90, 400, 8)).toEqual(stemAt(L, 90, 400));
  });
});
