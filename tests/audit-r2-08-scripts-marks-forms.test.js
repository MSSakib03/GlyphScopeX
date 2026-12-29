// What the audit of scripts, marks and forms found (round 2): letters made from others in a font with more than one master,
// places of marks that go with the font's settings, and tools that say what they did.
import { beforeAll, describe, expect, it } from 'vitest';
import * as opentype from 'opentype.js';
import { createFont, METRIC_PRESETS } from '../src/fontlab/engine/newFont.js';
import { inkBounds, resolveContours } from '../src/fontlab/engine/project.js';
import { renameGlyph, setHead, setPost } from '../src/fontlab/engine/edits.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { addMaster, masterAsProject, masterProjects, setMasterGlyph } from '../src/fontlab/engine/masters.js';
import { followAll } from '../src/fontlab/engine/follow.js';
import { buildFromRecipe, detectComposites, layoutRecipe, toComponents } from '../src/fontlab/engine/recipes.js';
import { composeCharacter } from '../src/fontlab/engine/compose.js';
import { addAnchorClass, newAnchorClass, placeMarks, setAnchors, spreadAnchor } from '../src/fontlab/engine/anchors.js';
import { buildLetters, setMarkStyle, shapeFromLetter } from '../src/fontlab/engine/families.js';
import { proposeStemMarks } from '../src/fontlab/engine/scriptHelp.js';
import { beginLetter } from '../src/fontlab/engine/beginFrom.js';
import { dropDesign, useDesign as putDesign } from '../src/fontlab/engine/designs.js';
import { makeFigures } from '../src/fontlab/engine/generators.js';
import { stayingGlyphs } from '../src/studio/masterTools.js';
import { runTool } from '../src/studio/scriptTools.js';

const on = (x, y) => ({ x, y, on: true });
const box = (x0, y0, x1, y1) => [on(x0, y0), on(x0, y1), on(x1, y1), on(x1, y0)];
const move = (cs, dx, dy) => cs.map(c => c.map(q => ({ ...q, x: q.x + dx, y: q.y + dy })));
const font = async (map, scripts = ['Latn']) => {
  const p = await createFont({ family: 'F', upm: 1000, metrics: METRIC_PRESETS.latin, cps: Object.keys(map).map(c => c.codePointAt(0)), opentype, parseCff: b => opentype.parse(b) });
  return { ...p, design: { ...p.design, settings: { ...p.design?.settings, scripts } }, glyphs: p.glyphs.map((g) => { const d = g.unicodes.length ? map[String.fromCodePoint(g.unicodes[0])] : null; return d ? { ...g, ...d } : g; }) };
};
const gidOf = (p, c) => p.glyphs.findIndex(g => !g.removed && g.unicodes.includes(c.codePointAt(0)));
const nameOf = (p, c) => p.glyphs[gidOf(p, c)].name;
/** The font with a Bold, and the Bold's own drawings: character → { advance, contours }. */
const withBold = (p, bold) => Object.entries(bold).reduce((q, [c, d]) => setMasterGlyph(q, gidOf(q, c), 'Bold', d), addMaster(p, { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', name: 'Weight', default: 400 } }).project);
const inBold = (p) => masterProjects(p)[1];
const resolveDot = (p) => { const b = inkBounds(p, p.glyphs.findIndex(g => g.name === 'dot.nuqta')); return (b.xMin + b.xMax) / 2; };
beforeAll(async () => { await loadPathOps(); });

const A = { advance: 600, contours: [box(60, 0, 540, 520)] }; const A_BOLD = { advance: 800, contours: [box(60, 0, 740, 520)] };
const ACUTE = { advance: 0, contours: [box(-40, 600, 40, 700)] }; const ACUTE_BOLD = { advance: 0, contours: [box(-70, 600, 70, 700)] };
const EMPTY = { advance: 600, contours: [] };
const DRAWN = { advance: 600, contours: [...A.contours, ...move(ACUTE.contours, 300, 0)] }; const DRAWN_BOLD = { advance: 800, contours: [...A_BOLD.contours, ...move(ACUTE_BOLD.contours, 400, 0)] };

describe('a letter built from others in a font with a Bold', () => {
  it('is as wide there as its letter there, with the mark over the middle of it', async () => {
    const p = withBold(await font({ a: A, '\u0301': ACUTE, á: EMPTY }), { a: A_BOLD, '\u0301': ACUTE_BOLD }); const gid = gidOf(p, 'á');
    [true, false].forEach((linked) => {
      const q = followAll(p, buildFromRecipe(p, gid, '= a + \u0301', { linked }).project); const g = inBold(q).glyphs[gid];
      expect(q.glyphs[gid].advance).toBe(600); expect(g.advance, `linked ${linked}`).toBe(800);
      const top = resolveContours(inBold(q), gid).flat().filter(pt => pt.y >= 600).map(pt => pt.x); expect((Math.min(...top) + Math.max(...top)) / 2).toBe(400);
      expect(stayingGlyphs(q)).toEqual([]);
    });
    // side by side: the second begins where the first ends there
    const two = buildFromRecipe(p, gid, '= a & a').project; expect(inkBounds(inBold(two), gid)).toMatchObject({ xMin: 60, xMax: 1540 }); expect(inBold(two).glyphs[gid].advance).toBe(1600);
  });
  it('and takes the place of the drawing it had in every master', async () => {
    const p = withBold(await font({ a: A, '\u0301': ACUTE, á: DRAWN, 日: A, 月: A, 明: DRAWN }), { a: A_BOLD, '\u0301': ACUTE_BOLD, á: DRAWN_BOLD, 日: A_BOLD, 月: A_BOLD, 明: DRAWN_BOLD });
    const built = [buildFromRecipe(p, gidOf(p, 'á'), '= a + \u0301').project, buildLetters(p, [0xE1], { redo: true }).project, composeCharacter(p, '明', '⿰', ['日', '月'], { redo: true }).project];
    built.map(q => followAll(p, q)).forEach((q, i) => { const gid = gidOf(q, i === 2 ? '明' : 'á'); expect(q.glyphs[gid].components).toHaveLength(2); expect(inBold(q).glyphs[gid].contours, i).toEqual([]); expect(stayingGlyphs(q), i).toEqual([]); if (i < 2) expect(inBold(q).glyphs[gid].advance, i).toBe(800); });
  });
  it('found among the drawings stands in the Bold where it was drawn there, and one that is no copy there is left alone', async () => {
    const p = withBold(await font({ a: A, '\u0301': ACUTE, á: DRAWN }), { a: A_BOLD, '\u0301': ACUTE_BOLD, á: DRAWN_BOLD }); const gid = gidOf(p, 'á');
    const found = detectComposites(p); expect(found.map(x => x.gid)).toEqual([gid]); const q = followAll(p, toComponents(p, found));
    expect(stayingGlyphs(q)).toEqual([]); expect(inBold(q).glyphs[gid].advance).toBe(800); expect(inkBounds(inBold(q), gid)).toEqual(inkBounds(inBold(p), gid));
    const other = setMasterGlyph(p, gid, 'Bold', { advance: 800, contours: [...A_BOLD.contours, box(300, 610, 500, 720)] }); expect(detectComposites(other)).toEqual([]);
    expect(detectComposites(setMasterGlyph(p, gid, 'Bold', { ...DRAWN_BOLD, contours: DRAWN_BOLD.contours.slice(0, 1) }))).toEqual([]);
  });
  it('gives its shape and its dot in every master', async () => {
    const bowl = (w) => box(50, 0, w - 50, 300); const dot = (w, s) => box(w / 2 - s, -200, w / 2 + s, -200 + 2 * s);
    const p = withBold(await font({ ب: { advance: 700, contours: [bowl(700), dot(700, 40)] } }, ['Arab']), { ب: { advance: 900, contours: [bowl(900), dot(900, 70)] } });
    const { project: q } = shapeFromLetter(p, 0x0628); const shape = gidOf(q, 'ٮ'); const mark = q.glyphs.findIndex(g => g.name === 'dot.nuqta');
    expect(inBold(q).glyphs[shape]).toMatchObject({ advance: 900, contours: [bowl(900)] }); expect(inkBounds(q, mark).xMax - inkBounds(q, mark).xMin).toBe(80);
    const b = inkBounds(inBold(q), mark); expect(b.xMax - b.xMin).toBe(140); expect(stayingGlyphs(q)).toEqual([]);
  });
  it('is begun in every master from the letter there', async () => {
    const n = (w, s) => ({ advance: w, contours: [[on(60, 0), on(60, 500), on(w - 60, 500), on(w - 60, 0), on(w - 60 - s, 0), on(w - 60 - s, 420), on(60 + s, 420), on(60 + s, 0)]] });
    const p = withBold(await font({ n: n(600, 80), u: EMPTY }), { n: n(700, 140) }); const { project: q, gid } = beginLetter(p, 'u');
    expect(inBold(q).glyphs[gid].advance).toBe(700); expect(inkBounds(inBold(q), gid)).toMatchObject({ xMin: 60, xMax: 640 }); expect(stayingGlyphs(q)).toEqual([]);
    // what is drawn there already stays
    const own = beginLetter(setMasterGlyph(p, gid, 'Bold', n(650, 100)), 'u').project; expect(inBold(own).glyphs[gid].advance).toBe(650);
  });
  it('and so is a Thai letter without its foot', async () => {
    const yo = (w) => ({ advance: w, contours: [box(60, 0, w - 60, 500), box(200, -200, w - 200, -50)] }); const sign = { advance: 0, contours: [box(-120, -250, -40, -50)] };
    const p = withBold(await font({ ญ: yo(600), '\u0E38': sign }, ['Thai']), { ญ: yo(800), '\u0E38': sign }); const { project: q } = proposeStemMarks(p, 'Thai'); const gid = q.glyphs.findIndex(g => g.name === `${nameOf(q, 'ญ')}.less`);
    expect(inBold(q).glyphs[gid]).toMatchObject({ advance: 800, contours: [box(60, 0, 740, 500)] });
  });
});

it('a letter begun in an italic leans all over: the taller stem of h goes on from the stem of n, and u is n turned', async () => {
  const tan = Math.tan((12 * Math.PI) / 180); const lean = (cs) => cs.map(c => c.map(q => ({ ...q, x: Math.round(q.x + q.y * tan) }))); const n = [[on(60, 0), on(60, 500), on(540, 500), on(540, 0), on(460, 0), on(460, 420), on(140, 420), on(140, 0)]];
  const at = (cs, y) => cs.flat().filter(q => q.y === y).map(q => q.x).sort((a, b) => a - b); const p = setPost(await font({ n: { advance: 600, contours: lean(n) }, h: EMPTY, u: EMPTY }), { italicAngle: -12 });
  const straight = await font({ n: { advance: 600, contours: n }, h: EMPTY, u: EMPTY });
  ['h', 'u'].forEach((ch) => { const got = beginLetter(p, ch).project.glyphs[gidOf(p, ch)].contours; const want = lean(beginLetter(straight, ch).project.glyphs[gidOf(p, ch)].contours); const y = Math.max(...want.flat().map(q => q.y)); expect(at(got, y).length).toBeGreaterThan(1); at(got, y).forEach((x, i) => expect(Math.abs(x - at(want, y)[i]), ch).toBeLessThanOrEqual(2)); expect(at(got, 0).length).toBe(at(want, 0).length); });
});

it('dots of Arabic letters and raised figures go up along the slant of an italic', async () => {
  const tan = Math.tan((12 * Math.PI) / 180); const lean = (cs) => cs.map(c => c.map(q => ({ ...q, x: q.x + q.y * tan }))); const bowl = [[on(50, 0), on(50, 300), on(120, 300), on(120, 80), on(580, 80), on(580, 300), on(650, 300), on(650, 0)]]; const one = [box(200, 0, 300, 700)];
  const make = async (f) => { const p = setPost(await font({ ٮ: { advance: 700, contours: f(bowl) }, ت: EMPTY, ب: EMPTY, 1: { advance: 500, contours: f(one) } }, ['Arab']), { italicAngle: f === lean ? -12 : 0 }); return makeFigures(buildLetters(p, [0x062A, 0x0628]).project).project; };
  const [a, b] = [await make(x => x), await make(lean)];
  ['ت', 'ب'].forEach((c) => { const [l, m] = [a, b].map(p => p.glyphs[gidOf(p, c)].components.slice(1)); expect(l.length).toBeGreaterThan(0); l.forEach((o, i) => { expect(Math.abs(m[i].dy - o.dy), c).toBeLessThanOrEqual(2); expect(Math.abs(m[i].dx - (o.dx + tan * (m[i].dy)) - (resolveDot(a) - resolveDot(b))), c).toBeLessThanOrEqual(2); }); });
  const low = (p, n) => { const cs = p.glyphs.find(g => g.name === `${nameOf(p, '1')}${n}`).contours; const y = Math.min(...cs.flat().map(q => q.y)); const xs = cs.flat().filter(q => q.y === y).map(q => q.x); return [Math.min(...xs), y]; };
  ['.sups', '.subs'].forEach((n) => { const [x, y] = low(a, n); const [lx, ly] = low(b, n); expect(Math.abs(ly - y), n).toBeLessThanOrEqual(1); expect(Math.abs(lx - (x + y * tan)), n).toBeLessThanOrEqual(3); });
});

describe('places for marks', () => {
  it('stand off the letters as the built accents do, also when the distance is changed', async () => {
    let p = placeMarks(await font({ a: A, '\u0301': ACUTE, á: EMPTY }), ['Latn']).project; p = followAll(p, buildLetters(p, [0xE1]).project);
    const typed = (q) => { const c = q.anchors.find(x => x.id === 'auto-European-above-base'); return c.bases[nameOf(q, 'a')][1] - c.marks[nameOf(q, '\u0301')][1]; }; const built = (q) => q.glyphs[gidOf(q, 'á')].components[1].dy;
    expect(typed(p)).toBe(built(p)); const q = followAll(p, setMarkStyle(p, { gap: 1.5 })); expect(built(q)).toBe(built(p) + 100); expect(typed(q)).toBe(built(q));
  });
  it('lean with the letters in a master on a slant axis, typed and built', async () => {
    const tan = Math.tan((12 * Math.PI) / 180); const lean = (d) => ({ ...d, contours: d.contours.map(c => c.map(q => ({ ...q, x: Math.round(q.x + q.y * tan) }))) });
    let p = placeMarks(await font({ a: A, H: { advance: 700, contours: [box(60, 0, 640, 700)] }, '\u0301': ACUTE, á: EMPTY, Á: EMPTY }), ['Latn']).project; p = addMaster(p, { name: 'Slanted', location: { slnt: -12 }, axis: { tag: 'slnt', name: 'Slant', default: 0 } }).project;
    const drawn = followAll(p, ['a', 'H', '\u0301'].reduce((q, c) => setMasterGlyph(q, gidOf(q, c), 'Slanted', lean(p.glyphs[gidOf(p, c)])), p)); const q = followAll(drawn, buildLetters(drawn, [0xE1]).project);
    const at = (x, c) => { const g = x.anchors.find(k => k.id === 'auto-European-above-base'); const [n, m] = [nameOf(x, c), nameOf(x, '\u0301')]; return [0, 1].map(i => g.bases[n][i] - g.marks[m][i]); }; const there = masterAsProject(q, 'Slanted');
    ['a', 'H'].forEach((c) => { const [x, y] = at(q, c); const [lx, ly] = at(there, c); expect(ly).toBe(y); expect(Math.abs(lx - (x + y * tan)), c).toBeLessThanOrEqual(1); });
    expect(Math.abs(there.glyphs[gidOf(q, 'á')].components[1].dx - q.glyphs[gidOf(q, 'á')].components[1].dx)).toBeLessThanOrEqual(1);
  });
  it('go from one letter to the others of an italic along its slant', async () => {
    const tan = Math.tan((12 * Math.PI) / 180); const lean = (h) => ({ advance: 600, contours: [box(60, 0, 540, h).map(q => ({ ...q, x: Math.round(q.x + q.y * tan) }))] });
    let p = setPost(await font({ x: lean(500), l: lean(750), '\u0301': ACUTE }), { italicAngle: -12 }); const c = newAnchorClass('Above'); p = addAnchorClass(p, c); const [x, l, m] = ['x', 'l', '\u0301'].map(k => nameOf(p, k));
    const at = (h) => [Math.round(300 + (h + 50) * tan), h + 50]; p = setAnchors(setAnchors(p, c.id, 'marks', [[m, [0, 600]]]), c.id, 'bases', [[x, at(500)], [l, [0, 0]]]);
    const [px, py] = spreadAnchor(p, c.id, x, [x, l], n => inkBounds(p, p.glyphs.findIndex(g => g.name === n))).anchors[0].bases[l]; expect(py).toBe(800); expect(Math.abs(px - at(750)[0])).toBeLessThanOrEqual(1);
  });
  it('by the right stem are still the proposal’s own after the letter is renamed, and one moved by hand is not', async () => {
    const no = { advance: 600, contours: [box(60, 0, 540, 500)] }; const p = proposeStemMarks(await font({ น: no, บ: no, '\u0E48': ACUTE }, ['Thai']), 'Thai').project; const n = nameOf(p, 'น');
    const places = (q) => q.anchors.find(c => c.id === 'auto-Thai-above-base').bases; const wider = (q) => ({ ...q, glyphs: q.glyphs.map(g => (g.unicodes.includes(0x0E19) || g.unicodes.includes(0x0E1A) ? { ...g, contours: [box(60, 0, 640, 500)] } : g)) });
    const q = proposeStemMarks(wider(renameGlyph(p, gidOf(p, 'น'), 'nonu')), 'Thai').project; expect(places(q).nonu[0]).toBe(640);
    const moved = setAnchors(p, 'auto-Thai-above-base', 'bases', [[n, [500, 530]]]); const r = proposeStemMarks(wider(moved), 'Thai').project; expect(places(r)[n]).toEqual([500, 530]); expect(places(r)[nameOf(r, 'บ')][0]).toBe(640);
  });
});

describe('with a design on', () => {
  const on = (p, id, s) => followAll(p, putDesign(p, id, s).project); const off = (p, id) => followAll(p, dropDesign(p, id).project);
  it('marks lean with the letters: typed ones, built ones and the dot of shin stay over the letter', async () => {
    const tan = Math.tan((12 * Math.PI) / 180);
    for (const [script, letter, mark, whole] of [['Latn', 'a', '\u0301', 'á'], ['Beng', 'ক', '\u0981', null], ['Hebr', 'ש', '\u05C1', '\uFB2A']]) {
      let p = placeMarks(await font({ [letter]: A, [mark]: ACUTE, ...(whole && { [whole]: EMPTY }) }, [script]), [script]).project; if (whole) p = followAll(p, buildLetters(p, [whole.codePointAt(0)]).project);
      const typed = (q) => { const [c] = q.anchors; const [n, m] = [nameOf(q, letter), nameOf(q, mark)]; return [0, 1].map(i => c.bases[n][i] - c.marks[m][i]); }; const built = (q) => { const { dx, dy } = q.glyphs[gidOf(q, whole)].components[1]; return [dx, dy]; };
      const q = on(p, 'slant', { angle: 12 }); [typed, ...(whole ? [built] : [])].forEach((at) => { const [x, y] = at(p); const [lx, ly] = at(q); expect(ly, script).toBe(y); expect(Math.abs(lx - (x + y * tan)), script).toBeLessThanOrEqual(1); expect(at(off(q, 'slant'))).toEqual([x, y]); });
    }
  });
  it('a letter built from a recipe goes with its letters, there and back, whichever came first', async () => {
    const p = withBold(await font({ a: A, H: { advance: 700, contours: [box(60, 0, 640, 700)] }, '\u0301': ACUTE, á: EMPTY }), { a: A_BOLD, '\u0301': ACUTE_BOLD }); const gid = gidOf(p, 'á');
    [true, false].forEach((linked) => {
      const build = (q) => followAll(q, buildFromRecipe(q, gid, '= a + \u0301', { linked }).project); const seen = (q) => [q, inBold(q)].map(x => [x.glyphs[gid].advance, resolveContours(x, gid).map(c => c.map(pt => [pt.x, pt.y]))]);
      [['weight', { amount: 15 }], ['slant', { angle: 12 }]].forEach(([id, s]) => {
        const first = on(build(p), id, s); const then = build(on(p, id, s)); expect(first.glyphs[gid].advance, id).toBe(first.glyphs[gidOf(p, 'a')].advance); expect(seen(first), id).not.toEqual(seen(build(p)));
        expect(seen(then), id).toEqual(seen(first)); [first, then].forEach(q => expect(seen(off(q, id)), id).toEqual(seen(build(p))));
      });
    });
  });
});

it('the dots of shin and sin stand over the right and the left arm of their letter, built as typed', async () => {
  const p = await font({ ש: { advance: 700, contours: [box(50, 0, 650, 550)] }, '\u05C1': { advance: 0, contours: [box(-40, 600, 40, 680)] }, '\u05C2': { advance: 0, contours: [box(-40, 600, 40, 680)] }, '\uFB2A': EMPTY, '\uFB2B': EMPTY }, ['Hebr']);
  const q = buildLetters(p, [0xFB2A, 0xFB2B]).project; expect(['\uFB2A', '\uFB2B'].map(c => q.glyphs[gidOf(q, c)].components[1].dx)).toEqual([610, 90]);
  const c = placeMarks(p, ['Hebr']).project.anchors.find(x => x.id === 'auto-Hebrew-above-base'); expect(['\u05C1', '\u05C2'].map(m => c.bases[nameOf(p, 'ש')][0] - c.marks[nameOf(p, m)][0])).toEqual([610, 90]);
});

it('a vowel sign that is written before its letter stands there in a recipe', async () => {
  const p = await font({ ক: A, '\u09BF': { advance: 250, contours: [box(40, 0, 120, 700)] }, '\u09BE': { advance: 200, contours: [box(40, 0, 120, 600)] } }, ['Beng']);
  const i = layoutRecipe(p, '= ক + \u09BF'); expect(i.components.map(c => c.dx)).toEqual([250, 0]); expect(i.width).toBe(850);
  const aa = layoutRecipe(p, '= ক + \u09BE'); expect(aa.components.map(c => c.dx)).toEqual([0, 600]); expect(aa.width).toBe(800);
  expect(layoutRecipe(p, '= ক & ক + \u09BF').components.map(c => c.dx)).toEqual([0, 850, 600]);
});

it('a tool says it is done only when the change was taken', async () => {
  const p = await font({ a: A }); const said = []; const tool = (made) => () => ({ project: made }); const wait = () => new Promise((go) => { setTimeout(go, 5); });
  const taken = (fn) => { fn(p); return true; }; const refused = (fn) => { fn(p); return false; };
  runTool(taken, tool(setHead(p, { macStyle: 1 })), 'x', () => said.push('taken')); runTool(refused, tool(setHead(p, { macStyle: 1 })), 'x', () => said.push('refused')); runTool(refused, tool({ ...p }), 'x', () => said.push('as it was')); await wait();
  expect(said).toEqual(['taken', 'as it was']);
});
