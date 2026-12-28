// Corner pieces, recipes with pieces mirrored, over and under, strokes that look like others, and what a click with the Anchor tool will do.
import { describe, it, expect, beforeAll } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import * as opentype from 'opentype.js';
import { createFont, METRIC_PRESETS } from '../src/fontlab/engine/newFont.js';
import { addGlyph, setOutline } from '../src/fontlab/engine/edits.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { inkBounds, resolveContours } from '../src/fontlab/engine/project.js';
import { followAll } from '../src/fontlab/engine/follow.js';
import { CORNERS, findCorners } from '../src/fontlab/engine/corners.js';
import { addPiece, livePieces, setEnds, strokePiece, strokesOf } from '../src/fontlab/engine/live.js';
import { brushById } from '../src/fontlab/engine/brushSet.js';
import { buildFromRecipe, layoutRecipe, parseRecipe } from '../src/fontlab/engine/recipes.js';
import { anchorPlan } from '../src/fontlab/engine/anchorPlan.js';
import { addAnchorClass, newAnchorClass, setAnchors } from '../src/fontlab/engine/anchors.js';
import { recipeText } from '../src/studio/recipeText.js';
import { lookAlike, useStrokeOf as strokeOf } from '../src/fontlab/engine/likeStroke.js';
import MakeFrom from '../src/studio/MakeFrom.jsx';

const P = (pts) => pts.map(([x, y]) => ({ x, y, on: true }));
const box = (x0, y0, x1, y1) => P([[x0, y0], [x0, y1], [x1, y1], [x1, y0]]);
const at = (p, ch) => p.glyphs.findIndex(g => g.unicodes.includes(ch.codePointAt(0)));
const make = (chars, metrics = METRIC_PRESETS.latin) => createFont({ family: 'Parts', upm: 1000, metrics, cps: [...chars].map(c => c.codePointAt(0)), opentype, parseCff: (b) => opentype.parse(b) });
const put = (p, ch, cs, advance = 500) => { const i = at(p, ch); const q = setOutline(p, i, { contours: cs, components: [] }); return { ...q, glyphs: q.glyphs.map((g, k) => (k === i ? { ...g, advance } : g)) }; };
beforeAll(() => loadPathOps());

describe('corner pieces', () => {
  it('finds outer corners, and inner ones when asked', () => { const L = [P([[0, 0], [0, 500], [100, 500], [100, 100], [400, 100], [400, 0]])]; expect(findCorners(L)).toHaveLength(5); expect(findCorners(L, { inner: true })).toHaveLength(6); });
  it('every kind keeps the edges where they are, and the letter keeps its height unless it has a spur', async () => {
    const p = put(await make('l'), 'l', [box(50, 0, 250, 600)]); const l = at(p, 'l');
    CORNERS.filter(c => c.id !== 'trap').forEach(({ id }) => { /* (an ink trap goes only where strokes meet: rows-corners.test.js) */ const q = setEnds(p, l, findCorners(p.glyphs[l].contours), { end: id, corner: true, unit: 40 }); const b = inkBounds(q, l); expect(q.glyphs[l].contours[0].length).toBeGreaterThan(4); if (id !== 'spur') expect([b.xMin, b.xMax, b.yMin, b.yMax]).toEqual([50, 250, 0, 600]); else expect(b.xMin).toBeLessThan(50); });
  });
  it('are taken off again, and made small enough for a short edge', async () => {
    const p = put(await make('l'), 'l', [box(50, 0, 90, 600)]); const l = at(p, 'l'); const q = setEnds(p, l, findCorners(p.glyphs[l].contours), { end: 'cut', corner: true, unit: 60 }); expect(q.glyphs[l].contours[0]).toHaveLength(8); const b = inkBounds(q, l); expect(b.xMax - b.xMin).toBe(40);
    const it0 = livePieces(q.glyphs[l])[0]; const back = setEnds(q, l, it0.item.ends.map(e => [0, e.i, true]), { end: null }); expect(back.glyphs[l].contours).toEqual(p.glyphs[l].contours); expect(back.glyphs[l].meta?.live || []).toHaveLength(0);
  });
  it('one from a glyph of one’s own follows that glyph', async () => {
    let p = put(await make('l'), 'l', [box(50, 0, 250, 600)]); p = addGlyph(p, { name: 'corner.nick', advance: 100, contours: [P([[0, 0], [0, 50], [20, 20], [50, 0]])] }); const l = at(p, 'l'); const q = setEnds(p, l, [[0, 1]], { end: 'glyph:corner.nick', corner: true, unit: 40 }); expect(q.glyphs[l].contours[0].map(o => [o.x, o.y])).toContainEqual([70, 580]);
    const n = q.glyphs.length - 1; const after = followAll(q, setOutline(q, n, { contours: [P([[0, 0], [0, 80], [10, 10], [80, 0]])] })); expect(after.glyphs[l].contours[0].map(o => [o.x, o.y])).toContainEqual([60, 590]);
  });
});

describe('a letter from pieces', () => {
  const font = async () => put(put(put(await make('nuo.i'), 'n', [box(50, 0, 130, 500), box(320, 0, 400, 420)], 450), 'o', [box(50, 0, 400, 500)], 450), '.', [box(60, 0, 160, 100)], 220);
  it('the buttons write the recipe', () => { expect(recipeText([{ ref: 'n', x: true, y: true }, { ref: '.', join: '+^' }, { ref: '', join: '&' }])).toBe('= n*xy +^ .'); expect(recipeText([{ ref: ' ' }])).toBe(''); });
  it('n turned round is u: the same width, its feet up', async () => {
    const p = await font(); const u = at(p, 'u'); const { project, error } = buildFromRecipe(p, u, '= n*xy'); expect(error).toBeUndefined(); expect(project.glyphs[u].advance).toBe(450); const xs = resolveContours(project, u).map(c => [Math.min(...c.map(q => q.x)), Math.max(...c.map(q => q.x)), Math.min(...c.map(q => q.y)), Math.max(...c.map(q => q.y))]); expect(xs).toEqual([[320, 400, 0, 500], [50, 130, 80, 500]]);
  });
  it('on top and underneath are set in the middle of the ink, clear of it', async () => {
    const p = await font(); const up = layoutRecipe(p, '= o +^ .'); expect(up.components[1]).toMatchObject({ dx: 225 - 110, dy: 540 }); expect(up.width).toBe(450); const two = layoutRecipe(p, '= o +^ . +^ . +_ .'); expect(two.components[2].dy).toBe(680); expect(two.components[3].dy).toBe(-140);
    expect(parseRecipe('= o & i ^560').width).toBe(560); expect(parseRecipe('= n*x + o*y').error).toBeTruthy(); expect(parseRecipe('= A + acutecomb@0,30').parts[1]).toEqual({ ref: 'acutecomb', join: '+', dx: 0, dy: 30 });
  });
  it('the card is there', async () => { const html = renderToString(<MakeFrom project={await font()} apply={() => {}} onOpen={() => {}} />); expect(html).toContain('A letter from pieces'); expect(html).toContain('Mirror it left to right'); });
});

describe('a stroke that looks like one of another letter', () => {
  const arc = (cx, cy, rx, ry, a0 = 0, a1 = Math.PI * 1.4) => Array.from({ length: 30 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / 29; return { x: cx + rx * Math.cos(a), y: cy + ry * Math.sin(a), t: i * 9 }; });
  const stroke = (line) => strokePiece({ line, size: 60, brush: brushById('round'), exact: true });
  it('is found wherever it stands, and can take its place', async () => {
    let p = await make('abc'); p = addPiece(p, at(p, 'a'), stroke(arc(250, 250, 180, 200))); p = addPiece(p, at(p, 'b'), stroke(arc(400, 330, 186, 196))); const b = at(p, 'b'); const mine = strokesOf(p.glyphs[b])[0].item; const like = lookAlike(p, b, mine.id); expect(like?.gid).toBe(at(p, 'a'));
    const q = strokeOf(p, b, mine.id, like); const [now] = strokesOf(q.glyphs[b]); const [src] = strokesOf(p.glyphs[at(p, 'a')]); const d = [now.item.line[0][0] - src.item.line[0][0], now.item.line[0][1] - src.item.line[0][1]]; expect(now.item.line.every((l, i) => Math.abs(l[0] - src.item.line[i][0] - d[0]) < 1.01 && Math.abs(l[1] - src.item.line[i][1] - d[1]) < 1.01)).toBe(true); expect(lookAlike(q, b, now.item.id)).toBe(null);
  });
  it('another curve and a plain stem look like nothing', async () => {
    let p = await make('abc'); p = addPiece(p, at(p, 'a'), stroke(arc(250, 250, 180, 200))); p = addPiece(p, at(p, 'b'), stroke(arc(250, 250, 90, 300, 1, 4))); expect(lookAlike(p, at(p, 'b'), strokesOf(p.glyphs[at(p, 'b')])[0].item.id)).toBe(null);
    p = addPiece(p, at(p, 'c'), stroke([{ x: 100, y: 0, t: 0 }, { x: 102, y: 500, t: 90 }])); expect(lookAlike(p, at(p, 'c'), strokesOf(p.glyphs[at(p, 'c')])[0].item.id)).toBe(null);
  });
});

describe('what the Anchor tool will do', () => {
  it('names the marks of the side pointed at, a mark’s own point, and a place that is there already', async () => {
    let p = await make('no\u0301\u0323'); const top = newAnchorClass('top', 'base'); const low = newAnchorClass('bottom', 'base'); p = addAnchorClass(addAnchorClass(p, top), low); const N = (c) => p.glyphs[at(p, c)].name; p = setAnchors(p, top.id, 'marks', [[N('\u0301'), [0, 500]]]); p = setAnchors(p, low.id, 'marks', [[N('\u0323'), [0, 0]]]); p = setAnchors(p, top.id, 'bases', [[N('n'), [250, 520]]]); p = setAnchors(p, low.id, 'bases', [[N('n'), [250, 0]]]);
    const o = p.glyphs[at(p, 'o')]; expect(anchorPlan(p, o, { x: 200, y: 500 })).toMatchObject({ role: 'bases', where: 'top', moves: false, says: 'Place for ◌\u0301 (top)' }); expect(anchorPlan(p, o, { x: 200, y: 5 }).cls.id).toBe(low.id); expect(anchorPlan(p, p.glyphs[at(p, 'n')], { x: 200, y: 500 }).says).toBe('Moves “top”'); expect(anchorPlan(p, p.glyphs[at(p, '\u0301')], { x: 0, y: 500 }).role).toBe('marks');
  });
});
