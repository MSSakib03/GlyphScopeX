// Faults of the fourth round in the engine: conjuncts, headlines, joined ligatures, feature code.
import { beforeAll, describe, expect, it } from 'vitest';
import * as opentype from 'opentype.js';
import { createFont } from '../src/fontlab/engine/newFont.js';
import { inkBounds } from '../src/fontlab/engine/project.js';
import { setOutline, setSpacing, renameGlyph } from '../src/fontlab/engine/edits.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { conjunctGlyph, lettersOf, makeConjuncts, newConjunct } from '../src/fontlab/engine/conjunctBuilder.js';
import { makeClusterForms } from '../src/fontlab/engine/conjuncts.js';
import { planLigatures, makeLigatures } from '../src/fontlab/engine/ligature.js';
import { placeMarks, scriptsWithMarks, markReach } from '../src/fontlab/engine/anchors.js';
import { setHeadline } from '../src/fontlab/engine/headline.js';
import { followAll } from '../src/fontlab/engine/follow.js';
import { runAction, actionById, defaultsOf } from '../src/fontlab/engine/effects.js';
import { inkSpans } from '../src/fontlab/engine/stems.js';
import { makeJoiningForms, joinedLigature, joinsPastMarks } from '../src/fontlab/engine/joining.js';
import { checkJoins, cursLookup, cursFromDrawings, makeKashida } from '../src/fontlab/engine/joins.js';
import { asShaped } from '../src/fontlab/engine/rules.js';
import { applyFea, parseFea, projectToFea } from '../src/fontlab/engine/fea.js';
import { applyAutoKern } from '../src/fontlab/engine/autoKern.js';
import { kernFor } from '../src/fontlab/engine/kerning.js';

const box = (x0, y0, x1, y1) => [{ x: x0, y: y0, on: true }, { x: x0, y: y1, on: true }, { x: x1, y: y1, on: true }, { x: x1, y: y0, on: true }];
beforeAll(() => loadPathOps());
const at = (p, x) => p.glyphs.findIndex(g => !g.removed && (g.name === x || ([...x].length === 1 && g.unicodes.includes(x.codePointAt(0)))));
const start = (text) => createFont({ family: 'T', metrics: { ascender: 900, descender: -350, lineGap: 0, xHeight: 500, capHeight: 700 }, cps: [...new Set(text)].map(c => c.codePointAt(0)), opentype });
const draw = (p, what) => followAll(p, { ...p, glyphs: p.glyphs.map((g, i) => { const k = Object.keys(what).find(x => at(p, x) === i); return k ? { ...g, contours: what[k].cs, components: [], advance: what[k].w, edited: true } : g; }) });
/** A letter: headline 560–620 and a stem at the right. */
const letter = (w = 500) => ({ w, cs: [box(0, 560, w, 620), box(w - 160, 0, w - 90, 570), box(60, 200, w - 150, 260)] });
const TTA = { w: 500, cs: [box(0, 560, 500, 620), box(100, 0, 160, 570), box(150, 0, 400, 60), box(220, 610, 280, 850)] };
const RRA = { w: 500, cs: [...letter().cs, box(200, -140, 260, -80)] };
const PHALA = { w: 0, cs: [box(-300, -200, -40, -140), box(-100, -200, -40, 0)] };
const REPH = { w: 0, cs: [box(-200, 640, -60, 700)] };
const YA = { w: 260, cs: [box(20, 0, 80, 620), box(70, 0, 200, 60)] };
const bangla = async (seeds, forms = true) => {
  const p = await start('কতনরযটডগ\u09DC\u09CD\u09BC\u09C1'); let q = makeConjuncts(p, seeds.split(' ')).project; q = makeClusterForms(q, 'Beng', { essential: true }).project; q = placeMarks(q, scriptsWithMarks(q)).project;
  const all = Object.fromEntries([...'কতনরযডগ'].map(c => [c, letter()]));
  return draw(q, { ...all, 'ট': TTA, '\u09DC': RRA, '\u09BC': { w: 0, cs: [box(-200, -140, -140, -80)] }, '\u09C1': { w: 0, cs: [box(-200, -250, -140, -50)] }, ...(forms ? { 'uni09B0.below': PHALA, 'uni09B0.reph': REPH, 'uni09AF.post': YA } : {}) });
};
const live = (p) => p.glyphs.filter(g => g.meta?.conjunct && g.meta.conjunct.live !== false).length;
const same = (a, b, dx = 0) => a.length === b.length && a.every((pt, i) => Math.abs(pt.x + dx - b[i].x) < 1.5 && Math.abs(pt.y - b[i].y) < 1.5);
const conj = (p, text) => p.glyphs[conjunctGlyph(p, text)];

describe('conjuncts from the letters', () => {
  it('a last ra is the ra-phala as it was drawn, where the marks go (3002)', async () => {
    const p = await bangla('ন্ত ন্ত্র'); const [a, b] = ['ন্ত', 'ন্ত্র'].map(t => inkBounds(p, conjunctGlyph(p, t))); const g = conj(p, 'ন্ত্র');
    expect(g.advance).toBe(conj(p, 'ন্ত').advance);
    expect(b.yMin).toBeLessThan(a.yMin - 140); expect(b.yMin).toBeGreaterThan(a.yMin - 195); // its own height, run into the foot of the letters by most of a stroke
    const phala = inkSpans(g.contours, 'y', b.xMin + 1); expect(phala.length).toBeGreaterThan(0);
    expect(inkSpans(g.contours, 'x', b.yMin + 30)[0].map(Math.round)).toEqual([expect.any(Number), expect.any(Number)]); const [x0, x1] = inkSpans(g.contours, 'x', b.yMin + 30)[0]; expect(x1 - x0).toBeCloseTo(260, -1);
  });
  it('reph and ya-phala too, and all of them follow their drawings (3002)', async () => {
    let p = await bangla('র্ক ক্য'); expect(conj(p, 'র্ক').advance).toBe(500); expect(conj(p, 'ক্য').advance).toBe(760); expect(inkBounds(p, conjunctGlyph(p, 'র্ক')).yMax).toBeCloseTo(700, -1);
    p = followAll(p, setOutline(p, at(p, 'uni09B0.reph'), { contours: [box(-200, 640, -60, 760)] })); expect(inkBounds(p, conjunctGlyph(p, 'র্ক')).yMax).toBeCloseTo(760, -1);
  });
  it('until the forms are drawn the letters stand in for them', async () => {
    const p = await bangla('ক্র', false); expect(conj(p, 'ক্র').contours.length).toBeGreaterThan(0); expect(live(p)).toBe(1);
  });
  it('a letter and its dot are one letter, in projects made before too (3003)', async () => {
    expect(lettersOf('ড\u09BC্গ')).toEqual(['\u09DC', 'গ']);
    let p = await bangla('ড\u09BC্গ'); const text = 'ড\u09BC্গ'; expect(newConjunct(p, text).parts.map(x => x.glyph)).toEqual(['uni09DC', 'uni0997']);
    const gid = conjunctGlyph(p, text); const old = { ...p, glyphs: p.glyphs.map((g, i) => (i === gid ? { ...g, meta: { conjunct: { ...g.meta.conjunct, preset: 'stack', parts: ['uni09A1', 'uni09BC', 'uni0997'].map(glyph => ({ ...g.meta.conjunct.parts[0], glyph })) } } } : g)) };
    p = followAll(old, setOutline(old, at(old, 'গ'), { contours: letter().cs.map(c => c.map(q => ({ ...q, x: q.x + 2 }))) }));
    expect(p.glyphs[gid].meta.conjunct).toMatchObject({ preset: 'side', live: true, parts: [{ glyph: 'uni09DC' }, { glyph: 'uni0997' }] });
    const tall = p.glyphs[gid].contours.map(c => Math.max(...c.map(q => q.y)) - Math.min(...c.map(q => q.y))).sort((a, b) => a - b); expect(tall[0]).toBeGreaterThan(40); expect(tall[0]).toBeLessThan(70); // the dot, not pulled out
  });
  it('a lower ট has no headline or hook (3004)', async () => {
    const p = await bangla('ক্ট'); const { contours, advance } = conj(p, 'ক্ট');
    const wide = Array.from({ length: 50 }, (_, i) => i * 10 + 3).filter(y => inkSpans(contours, 'x', y).some(([a, b]) => b - a > advance * 0.8)); expect(wide).toEqual([]);
  });
});

describe('the link of a conjunct to its letters (3005)', () => {
  const nudge = (p, ch) => { const i = at(p, ch); return followAll(p, setOutline(p, i, { contours: [...p.glyphs[i].contours, box(30, 300, 90, 360)] })); };
  it('stays with a headline style, which a later change takes on', async () => {
    const p = await bangla('ক্ত ন্ত্র'); const q = followAll(p, setHeadline(p, { style: 'weight', amount: 50 }).project); expect(live(q)).toBe(2);
    const thick = (x) => { const [a, b] = inkSpans(conj(x, 'ক্ত').contours, 'y', 20)[0]; return b - a; }; expect(thick(q)).toBeCloseTo(30, 0);
    const r = nudge(q, 'ত'); expect(conj(r, 'ক্ত').contours).not.toBe(conj(q, 'ক্ত').contours); expect(thick(r)).toBeCloseTo(30, 0);
    const back = followAll(q, setHeadline(q, { style: 'plain' }).project); expect(live(back)).toBe(2); expect(thick(back)).toBeCloseTo(60, 0);
  });
  it('comes back with the drawing in a project where a style had cut it', async () => {
    const p = await bangla('ক্ত'); const q = setHeadline(p, { style: 'none' }).project; const gid = conjunctGlyph(p, 'ক্ত');
    const old = { ...q, glyphs: q.glyphs.map((g, i) => (i === gid ? { ...g, meta: { ...g.meta, conjunct: { ...g.meta.conjunct, live: false } } } : g)) };
    expect(live(followAll(old, setHeadline(old, { style: 'plain' }).project))).toBe(1);
  });
  it('a styled letter that got other side bearings keeps its first drawing', async () => {
    const p = await bangla('ক্ত'); let q = setHeadline(p, { style: 'none' }).project; const i = at(q, 'ক'); q = setSpacing(q, i, { lsb: inkBounds(q, i).xMin + 25 });
    const back = setHeadline(q, { style: 'plain' }).project; expect(same(p.glyphs[i].contours[0], back.glyphs[i].contours[0], 25)).toBe(true);
  });
  it('stays with the tools that change every letter, and marks keep no width', async () => {
    const p = await bangla('ক্ত ন্ত্র'); const ids = p.glyphs.map((_, i) => i).filter(i => p.glyphs[i].contours.length);
    [['weight', { amount: 5 }], ['slant', { angle: 10 }], ['scale', { x: 90, y: 90 }], ['condense', { width: 90 }], ['cleanup', {}], ['problems', {}]].forEach(([id, s]) => {
      const a = actionById(id); const res = runAction(p, a, { ...defaultsOf(a), ...s }, ids); const q = followAll(p, res.project); expect(live(q), id).toBe(2); expect(res.cut, id).toBeUndefined(); expect(q.glyphs[at(q, 'uni09B0.below')].advance, id).toBe(0);
    });
    const a = actionById('outline'); expect(runAction(p, a, defaultsOf(a), ids).cut).toBe(2);
    expect(runAction(p, actionById('weight'), { amount: 5, keepHeight: true }, [conjunctGlyph(p, 'ক্ত')]).cut).toBe(1);
  });
});

it('marks under a ra-phala count in how deep the font goes (3006)', async () => {
  const p = await bangla('ক্ত'); const u = at(p, '\u09C1'); const reach = markReach(p, i => inkBounds(p, i)).find(m => m.gid === u);
  expect(reach.yMin).toBeLessThan(-400);
});

describe('joined ligatures', () => {
  const forms = (p, w) => ({ ...p, glyphs: p.glyphs.map(g => (g.unicodes.length && !g.contours.length && g.advance && g.unicodes[0] > 0x5FF ? { ...g, contours: [box(0, 40, w, 100)], advance: w } : g)) });
  it('a Mongolian ligature runs left to right (3013)', async () => {
    let p = joinedLigature(makeJoiningForms(forms(await start('\u1820\u182A\u1824\u1837'), 300)).project, '\u182A\u1824', {}).project;
    expect(checkJoins(p, 'joined').rows).toEqual([]); const curs = cursFromDrawings(p).project; expect(cursLookup(curs).flag).toBe(8);
    const lig = p.glyphs.findIndex(g => g.name === 'uni182A_uni1824.medi'); expect(curs.glyphs[lig].meta.curs.entry[0]).toBe(0);
  });
  it('lam-alef is laid out again when its letters get their widths, unless moved by hand (3014)', async () => {
    const p = makeJoiningForms(await start('\u0644\u0627')).project; const g = (q) => q.glyphs.find(x => x.name === 'uni0644_uni0627'); expect(g(p).components.map(c => c.dx)).toEqual([0, 550]);
    const width = (q, name, w) => followAll(q, { ...q, glyphs: q.glyphs.map(x => (x.name === name ? { ...x, advance: w } : x)) });
    let q = width(p, 'uni0627.fina', 165); q = width(q, 'uni0644.init', 326); expect(g(q).components.map(c => c.dx)).toEqual([0, 165]); expect(g(q).advance).toBe(491);
    const own = { ...q, glyphs: q.glyphs.map(x => (x === g(q) ? { ...x, components: x.components.map((c, i) => ({ ...c, dx: i ? 140 : 0 })) } : x)) }; expect(g(width(own, 'uni0644.init', 400)).components[1].dx).toBe(140);
  });
  it('are known when the letter got another name (3023)', async () => {
    let p = makeJoiningForms(await start('\u0644\u0627')).project; p = { ...p, rules: p.rules.map(({ flag, ...r }) => r) }; p = renameGlyph(p, at(p, '\u0644'), 'lam');
    expect(p.rules.filter(joinsPastMarks(p))).toHaveLength(2);
  });
  it('kashidas redrawn by hand are kept when they are made again', async () => {
    let p = makeJoiningForms(await start('\u0644\u0628\u0640')).project; p = followAll(p, forms(p, 300)); const q = makeKashida(p).project; const i = q.glyphs.findIndex(g => /long2$/.test(g.name));
    const mine = setOutline(q, i, { contours: [box(0, 0, 50, 50)] }); expect(makeKashida(mine).project.glyphs[i].contours).toEqual([box(0, 0, 50, 50)]);
  });
});

describe('rules as the font gets them', () => {
  const khmer = async () => { const p = await start('\u1780\u179F\u178F\u17D2'); const q = makeClusterForms(draw(p, { '\u1780': letter(), '\u179F': letter(520), '\u178F': letter(480) }), 'Khmr').project; return makeLigatures(q, planLigatures(q, '\u179F\u17D2\u178F')); };
  it('a conjunct that is still its letters side by side does not act, a drawn one does (3025)', async () => {
    const { project: p, gids } = await khmer(); const k = p.rules.findIndex(r => r.output === p.glyphs[gids[0]].name); expect(asShaped(p, p.rules)[k]).toBeNull();
    const q = setOutline(p, gids[0], { contours: [box(0, -200, 400, 600)] }); expect(asShaped(q, q.rules)[k]).toMatchObject({ feature: 'blws' });
  });
  it('are in the feature code, and come back from it as they were (3022)', async () => {
    const { project, gids } = await khmer(); const p = setOutline(project, gids[0], { contours: [box(0, -200, 400, 600)] }); const code = projectToFea(p);
    expect(code).toContain('sub uni179F uni178F.below by uni179F_uni178F;'); expect(applyFea(p, parseFea(code, p)).rules).toEqual(expect.arrayContaining(p.rules.filter(r => r.feature === 'akhn')));
    const again = applyFea(project, parseFea(projectToFea(project), project)); expect(again.rules.some(r => r.feature === 'akhn')).toBe(true); // (one that waits is kept)
    let a = makeJoiningForms(await start('\u0644\u0627')).project; a = { ...a, rules: a.rules.map(({ flag, ...r }) => r) }; expect(projectToFea(a)).toContain('lookupflag IgnoreMarks;');
  });
  it('a ligature added later makes no half forms for older conjuncts (3028)', async () => {
    let p = await start('कषम\u094Dfi'); p = makeClusterForms(p, 'Deva').project; p = makeLigatures(p, planLigatures(p, 'क्ष')).project; const half = (q) => q.glyphs.filter(g => /_.*\.half$/.test(g.name)).length; expect(half(p)).toBe(1);
    const old = { ...p, rules: p.rules.filter(r => !/_.*\.half$/.test(r.output)), glyphs: p.glyphs.filter(g => !/_.*\.half$/.test(g.name)) }; const res = makeLigatures(old, planLigatures(old, 'fi')); expect(half(res.project)).toBe(0); expect(res.halves).toEqual([]);
    expect(makeLigatures(old, planLigatures(old, 'ष्म')).halves).toHaveLength(1);
  });
});

it('many pairs are kerned in one pass, by their groups (3012)', async () => {
  let p = await start('AVTo'); const n = (c) => at(p, c); const name = (c) => p.glyphs[n(c)].name; p = { ...p, design: { ...p.design, groups: { '@kern1.A': [name('A'), name('T')] } } };
  const q = applyAutoKern(p, [{ left: n('A'), right: n('V'), value: -40 }, { left: n('T'), right: n('V'), value: -90 }, { left: n('V'), right: n('A'), value: -30 }]);
  expect(q.design.kerning).toEqual({ [`@kern1.A|${name('V')}`]: -40, [`${name('V')}|${name('A')}`]: -30 }); expect(p.design.kerning).toBeUndefined();
  const z = applyAutoKern(q, [{ left: n('V'), right: n('A'), value: 0 }, { left: n('A'), right: n('V'), value: -50 }], { replace: true }); expect(kernFor(z, name('V'), name('A')).value).toBe(0); expect(kernFor(z, name('T'), name('V')).value).toBe(-50);
  expect(q.design.kerning[`@kern1.A|${name('V')}`]).toBe(-40);
});
