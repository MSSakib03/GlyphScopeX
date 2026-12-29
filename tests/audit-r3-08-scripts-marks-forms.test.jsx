// What the audit of scripts, marks and forms found (round 3), where two things meet: Thai marks in an italic, in a Bold and
// under a design, letters with a layer left out of the font, forms and ligatures made in a font with other masters, the
// Anchor tool in a font whose marks have places already.
import React from 'react';
import { beforeAll, describe, expect, it } from 'vitest';
import { renderToString } from 'react-dom/server';
import * as opentype from 'opentype.js';
import { createFont, METRIC_PRESETS } from '../src/fontlab/engine/newFont.js';
import { inkBounds, resolveContours } from '../src/fontlab/engine/project.js';
import { addGlyph, setPost } from '../src/fontlab/engine/edits.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { setMeta } from '../src/fontlab/engine/source.js';
import { addMaster, masterAsProject, setMasterGlyph } from '../src/fontlab/engine/masters.js';
import { followAll } from '../src/fontlab/engine/follow.js';
import { buildFromRecipe, detectComposites, layoutRecipe, parseRecipe, toComponents } from '../src/fontlab/engine/recipes.js';
import { composeCharacter } from '../src/fontlab/engine/compose.js';
import { letGoOfPoint, placeMarks, setAnchors } from '../src/fontlab/engine/anchors.js';
import { anchorPlan } from '../src/fontlab/engine/anchorPlan.js';
import { buildLetters } from '../src/fontlab/engine/families.js';
import { proposeStemMarks } from '../src/fontlab/engine/scriptHelp.js';
import { dropDesign, useDesign as putDesign } from '../src/fontlab/engine/designs.js';
import { addNamed, joinedLigature, makeJoiningForms } from '../src/fontlab/engine/joining.js';
import { makeLigatures, planLigatures } from '../src/fontlab/engine/ligature.js';
import { makeClusterForms } from '../src/fontlab/engine/conjuncts.js';
import { makeVerticalForms } from '../src/fontlab/engine/vertical.js';
import { addLayer, layersOf, setContoursOfLayer, setLayer } from '../src/fontlab/engine/layers.js';
import { holdSide } from '../src/fontlab/engine/holdSides.js';
import AnchorsMode from '../src/fontlab/AnchorsMode.jsx';

const on = (x, y) => ({ x, y, on: true });
const box = (x0, y0, x1, y1) => [on(x0, y0), on(x0, y1), on(x1, y1), on(x1, y0)];
const move = (cs, dx, dy) => cs.map(c => c.map(q => ({ ...q, x: q.x + dx, y: q.y + dy })));
const font = async (map, scripts = ['Latn']) => {
  const p = await createFont({ family: 'F', upm: 1000, metrics: METRIC_PRESETS.latin, cps: Object.keys(map).map(c => c.codePointAt(0)), opentype, parseCff: b => opentype.parse(b) });
  return { ...p, design: { ...p.design, settings: { ...p.design?.settings, scripts } }, glyphs: p.glyphs.map((g) => { const d = g.unicodes.length ? map[String.fromCodePoint(g.unicodes[0])] : null; return d ? { ...g, ...d } : g; }) };
};
const gidOf = (p, c) => p.glyphs.findIndex(g => !g.removed && g.unicodes.includes(c.codePointAt(0)));
const nameOf = (p, c) => p.glyphs[gidOf(p, c)].name;
const TAN = Math.tan((12 * Math.PI) / 180);
const lean = (d) => ({ ...d, contours: d.contours.map(c => c.map(q => ({ ...q, x: Math.round(q.x + q.y * TAN) }))) });
const leaning = async (map, scripts) => setPost(await font(Object.fromEntries(Object.entries(map).map(([k, d]) => [k, lean(d)])), scripts), { italicAngle: -12 });
const put = (p, id, s) => followAll(p, putDesign(p, id, s).project); const off = (p, id) => followAll(p, dropDesign(p, id).project);
const BOLD = { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', name: 'Weight', default: 400 } };
/** How far a mark moves to stand on a letter, by a group. */
const typed = (p, id, letter, mark) => { const c = p.anchors.find(x => x.id === id); return [0, 1].map(i => c.bases[nameOf(p, letter)][i] - c.marks[nameOf(p, mark)][i]); };
const near = (a, b, by = 1) => a.forEach((v, i) => expect(Math.abs(v - b[i]), `${a} for ${b}`).toBeLessThanOrEqual(by));
beforeAll(async () => { await loadPathOps(); });

const A = { advance: 600, contours: [box(60, 0, 540, 520)] }; const ACUTE = { advance: 0, contours: [box(-40, 600, 40, 700)] }; const DOT = { advance: 0, contours: [box(-40, -200, 40, -120)] };
const H = { advance: 700, contours: [box(60, 0, 640, 700)] }; const EMPTY = { advance: 600, contours: [] };
const ABOVE = 'auto-European-above-base';

describe('Thai marks by the right stem', () => {
  const L = { น: { advance: 600, contours: [box(60, 0, 540, 500)] }, ป: { advance: 640, contours: [box(60, 0, 480, 500), box(480, 0, 560, 760)] }, ฎ: { advance: 600, contours: [box(60, 0, 540, 500), box(200, -240, 540, 0)] }, '\u0E48': { advance: 0, contours: [box(-90, 600, -30, 800)] }, '\u0E38': { advance: 0, contours: [box(-110, -250, -30, -50)] } };
  const each = (fn) => [['above', '\u0E48'], ['below', '\u0E38']].forEach(([side, m]) => [...'นปฎ'].forEach(l => fn(`auto-Thai-${side}-base`, l, m)));
  it('stand in an italic where they stand upright, moved along the slant, also when the design Lean comes later', async () => {
    const p = proposeStemMarks(await font(L, ['Thai']), 'Thai').project; const it = proposeStemMarks(await leaning(L, ['Thai']), 'Thai').project; const led = put(p, 'slant', { angle: 12 }); const back = off(led, 'slant');
    each((id, l, m) => { const [x, y] = typed(p, id, l, m); near(typed(it, id, l, m), [x + y * TAN, y]); near(typed(led, id, l, m), [x + y * TAN, y]); expect(typed(back, id, l, m)).toEqual([x, y]); });
  });
  it('stand by the right stem in a Bold too', async () => {
    const wide = (d, k) => ({ advance: d.advance + k, contours: d.contours.map(c => c.map(q => ({ ...q, x: q.x > 100 ? q.x + k : q.x }))) }); const B = { ...Object.fromEntries([...'นปฎ'].map(c => [c, wide(L[c], 160)])), '\u0E48': { advance: 0, contours: [box(-130, 600, -30, 800)] }, '\u0E38': { advance: 0, contours: [box(-150, -250, -30, -50)] } };
    let q = addMaster(await font(L, ['Thai']), BOLD).project; Object.entries(B).forEach(([c, d]) => { q = setMasterGlyph(q, gidOf(q, c), 'Bold', d); }); const there = masterAsProject(proposeStemMarks(q, 'Thai').project, 'Bold'); const own = proposeStemMarks(await font(B, ['Thai']), 'Thai').project;
    each((id, l, m) => near(typed(there, id, l, m), typed(own, id, l, m)));
  });
});

describe('with a design on', () => {
  it('a place set by hand goes with the letter, and comes back with the drawing', async () => {
    let p = placeMarks(await font({ a: A, x: A, H, '\u0301': ACUTE }), ['Latn']).project; p = setAnchors(p, ABOVE, 'bases', [[nameOf(p, 'a'), [350, 540]]]); const [x, y] = typed(p, ABOVE, 'a', '\u0301');
    const led = put(p, 'slant', { angle: 12 }); near(typed(led, ABOVE, 'a', '\u0301'), [x + y * TAN, y]); expect(typed(off(led, 'slant'), ABOVE, 'a', '\u0301')).toEqual([x, y]);
    const tall = put(p, 'x-height', { height: 120 }); expect(typed(tall, ABOVE, 'a', '\u0301')[1] - typed(tall, ABOVE, 'x', '\u0301')[1]).toBe(y - typed(p, ABOVE, 'x', '\u0301')[1]);
  });
  it('a character put together from parts and a glyph found to be made of copies are as wide and stand as they would without it once it is taken back', async () => {
    const CJ = { advance: 1000, contours: [box(80, -40, 920, 800)] }; const p = await font({ a: A, '\u0301': ACUTE, á: { advance: 600, contours: [...A.contours, ...move(ACUTE.contours, 300, 0)] }, 日: CJ, 月: CJ, 明: EMPTY });
    const find = (q) => followAll(q, toComponents(q, detectComposites(q))); const make = (q) => followAll(q, composeCharacter(q, '明', '⿰', ['日', '月']).project);
    const tall = find(put(p, 'x-height', { height: 120 })); expect(tall.glyphs[gidOf(p, 'á')].components).toHaveLength(2); expect(resolveContours(off(tall, 'x-height'), gidOf(p, 'á'))).toEqual(resolveContours(p, gidOf(p, 'á')));
    const heavy = make(put(p, 'weight', { amount: 30 })); expect(resolveContours(off(heavy, 'weight'), gidOf(p, '明'))).toEqual(resolveContours(make(p), gidOf(p, '明')));
  });
  it('the reph after ী stands where it is worked out for what is shown, and goes on following', async () => {
    const letter = (w) => ({ advance: w, contours: [box(0, 620, w, 700), box(60, 0, w - 200, 500), box(w - 140, 0, w - 60, 620)] }); const II = { advance: 260, contours: [box(0, 620, 260, 700), box(120, 0, 200, 620), [on(130, 700), on(-500, 900), on(100, 960), on(200, 700)]] };
    let p = await font({ ক: letter(700), ত: letter(640), র: letter(600), 'ি': { advance: 260, contours: [box(0, 620, 260, 700), box(120, 0, 200, 620)] }, 'ী': II, '\u0981': { advance: 0, contours: [box(-120, 760, 40, 880)] }, '্': DOT }, ['Beng']); const ra = nameOf(p, 'র');
    p = addNamed(p, { name: `${ra}.reph`, advance: 0, contours: [[on(-120, 720), on(-60, 880), on(-20, 860), on(-80, 720)]] }).project; p = { ...p, rules: [{ kind: 'sub', feature: 'rphf', input: [ra, nameOf(p, '্')], output: `${ra}.reph` }] };
    const dx = (q) => q.glyphs.find(g => g.name === `${nameOf(q, 'ী')}.reph`).components[1].dx; const placed = (q) => followAll(q, placeMarks(q, ['Beng']).project); const narrow = (q) => put(q, 'width', { width: 80 });
    const q = narrow(placed(p)); expect(dx(q)).toBe(dx(placed(narrow(p)))); const moved = followAll(q, { ...q, glyphs: q.glyphs.map(g => (g.unicodes.includes(0x09C0) ? { ...g, contours: move(g.contours, 40, 0) } : g)) }); expect(dx(moved)).toBe(dx(q) + 40); expect(dx(off(q, 'width'))).toBe(dx(placed(p)));
  });
});

it('a layer that is left out of the font no longer lifts accents and marks, nor holds a side', async () => {
  let p = await font({ a: A, '\u0301': ACUTE, á: EMPTY, b: H }); p = followAll(p, buildLetters(p, [0xE1]).project); p = placeMarks(p, ['Latn']).project; p = followAll(p, setMeta(p, [gidOf(p, 'b')], { metrics: { l: 'a' } })); const a = gidOf(p, 'a');
  const change = (q, fn) => followAll(q, { ...q, glyphs: q.glyphs.map((g, i) => (i === a ? fn(g) : g)) }); const top = (g) => layersOf(g).filter(l => l.kind === 'ink').at(-1).id;
  const look = (q) => [q.glyphs[gidOf(q, 'á')].components[1].dy, typed(q, ABOVE, 'a', '\u0301')[1], inkBounds(q, gidOf(q, 'b')).xMin];
  const two = change(change(p, g => addLayer(g, { kind: 'ink' })), g => setContoursOfLayer(g, top(g), [box(20, 600, 580, 900)])); expect(look(p)).toEqual([0, 0, 60]); expect(look(two)).toEqual([400, 400, 20]);
  const out = change(two, g => setLayer(g, top(g), { out: false })); expect(look(out)).toEqual([0, 0, 60]); expect(look(change(out, g => setLayer(g, top(g), { out: true })))).toEqual([400, 400, 20]);
  // the padlock goes by the ink of the font: the layer that is left out reaches further left
  const held = change(holdSide(out, [a], 'l', true), g => ({ ...g, contours: [move([g.contours[0]], -30, 0)[0].map((q, i) => (i > 1 ? { ...q, x: q.x + 10 } : q)), g.contours[1]] })); expect(inkBounds(held, a).xMin).toBe(60);
});

describe('in a font with a Bold', () => {
  it('forms, ligatures and vertical forms are as wide there as their letters there, side by side', async () => {
    const W = { ب: 700, ل: 400, ا: 260, f: 380, i: 280, ক: 700, ত: 640, '（': 1000, 'ぁ': 1000 }; const map = { ...Object.fromEntries(Object.entries(W).map(([c, w]) => [c, { advance: w, contours: [box(60, 0, w - 60, 500)] }])), '্': DOT }; const scripts = ['Arab', 'Latn', 'Beng'];
    const heavy = Object.fromEntries(Object.entries(map).map(([c, d]) => [c, { advance: Math.round(d.advance * 1.2), contours: d.contours.map(k => k.map(q => ({ ...q, x: Math.round(q.x * 1.2) }))) }]));
    const [p, bold] = [await font(map, scripts), await font(heavy, scripts)]; const m = addMaster(p, { ...BOLD, source: bold }).project;
    [q => makeJoiningForms(q), q => joinedLigature(q, 'بل'), q => makeLigatures(q, planLigatures(q, 'fi')), q => makeClusterForms(q, 'Beng'), q => makeVerticalForms(q)].forEach((tool, i) => {
      const [a, b] = [followAll(m, tool(m).project), followAll(bold, tool(bold).project)]; const there = masterAsProject(a, 'Bold'); expect(a.glyphs.length, i).toBeGreaterThan(m.glyphs.length);
      a.glyphs.slice(m.glyphs.length).forEach((g, k) => { const gid = m.glyphs.length + k; expect(there.glyphs[gid].advance, g.name).toBe(b.glyphs[gid].advance); expect(inkBounds(there, gid), g.name).toEqual(inkBounds(b, gid)); });
    });
  });
});

it('a part over or under another, and a second accent on the first, go along the slant of an italic', async () => {
  const map = { a: A, H, '\u0301': ACUTE, '.': { advance: 200, contours: [box(60, 0, 140, 80)] } }; const p = await font(map); const it = await leaning(map);
  ['= a +^ .', '= a +_ .', '= H + \u0301', '= a + \u0301 + \u0301', '= a +^ . +^ .'].forEach((text) => { const [u, v] = [p, it].map(q => layoutRecipe(q, text).components); u.forEach((c, i) => near([v[i].dx, v[i].dy], [c.dx + c.dy * TAN, c.dy], 2)); });
});

describe('a recipe', () => {
  it('takes + and & for characters where a part is due', async () => {
    expect(parseRecipe('= + +_ −').parts.map(x => [x.join, x.ref])).toEqual([['&', '+'], ['+_', '−']]); expect(parseRecipe('= & & +*x@3,4').parts).toMatchObject([{ ref: '&' }, { ref: '+', flip: 'x', dx: 3, dy: 4 }]); expect(parseRecipe('=A+acutecomb@0,30').parts).toMatchObject([{ ref: 'A' }, { join: '+', ref: 'acutecomb', dy: 30 }]);
    expect(parseRecipe('= a +').error).toBeTruthy(); expect(parseRecipe('= a b').error).toBeTruthy();
  });
  it('is forgotten when the letter is made another way', async () => {
    const p = await font({ a: A, '\u0301': ACUTE, á: EMPTY, H }); const gid = gidOf(p, 'á'); const q = followAll(p, buildFromRecipe(p, gid, '= H + \u0301').project); expect(q.glyphs[gid].meta.recipe).toBeTruthy();
    const made = buildLetters(q, [0xE1], { redo: true }).project.glyphs[gid]; expect(made.meta.built.base).toBe(nameOf(p, 'a')); expect(made.meta.recipe).toBeUndefined();
  });
});

describe('a place for marks', () => {
  const MAP = { a: A, 1: A, '\u0301': ACUTE, '\u0323': DOT, '\u0327': { advance: 0, contours: [box(-40, -200, 40, 0)] }, '\u031B': { advance: 0, contours: [box(0, 400, 40, 500)] } };
  it('is the one of the letter or the mark itself when the Anchor tool is clicked in a font whose marks are placed', async () => {
    const p = placeMarks(await font(MAP), ['Latn']).project; const plan = (c, y, o) => { const r = anchorPlan(p, p.glyphs[gidOf(p, c)], { x: 200, y }, o); return [r.cls?.name, r.moves]; };
    expect(plan('a', 600)).toEqual(['European: above', true]); expect(plan('a', -50)).toEqual(['European: below', true]); expect(plan('\u0301', 600)).toEqual(['European: above', true]); expect(plan('\u0301', -50)).toEqual(['European: above', true]); expect(plan('\u0327', -50)).toEqual(['European: cedilla', true]);
    expect(plan('\u0301', 600, 'bases')).toEqual(['European: above, on other marks', true]); expect(plan('1', 600)).toEqual(['European: above', false]);
    const taken = setAnchors(p, ABOVE, 'bases', [[nameOf(p, 'a'), null]]); expect(anchorPlan(taken, taken.glyphs[gidOf(p, 'a')], { x: 200, y: 600 }).cls.id).toBe(ABOVE);
    const aa = { name: 'uni09BE', unicodes: [0x9BE], advance: 260 }; expect(anchorPlan(p, aa, { x: 0, y: 600 }).role).toBe('bases');
  });
  it('that was given to a figure by hand stays when the font gets another glyph', async () => {
    let p = placeMarks(await font(MAP), ['Latn']).project; const one = nameOf(p, '1'); p = setAnchors(p, ABOVE, 'bases', [[one, [200, 600]]]); const q = followAll(p, addGlyph(p, { name: 'more', advance: 500 })); expect(q.anchors.find(c => c.id === ABOVE).bases[one]).toEqual([200, 600]);
  });
  it('goes back to the one worked out with Reset, and follows the letter again', async () => {
    const p = placeMarks(await font(MAP), ['Latn']).project; const a = nameOf(p, 'a'); const at = (q) => q.anchors.find(c => c.id === ABOVE).bases[a]; const moved = setAnchors(p, ABOVE, 'bases', [[a, [100, 900]]]); expect(at(letGoOfPoint(moved, ABOVE, a))).toEqual(at(p));
    const html = renderToString(<AnchorsMode project={moved} apply={() => true} family={null} start={{ base: a, mark: nameOf(p, '\u0301') }} />); expect(html).toContain('Back to the place worked out from the outlines'); expect(letGoOfPoint(moved, ABOVE, a).anchors.find(c => c.id === ABOVE).own.bases).toEqual([]);
  });
});
