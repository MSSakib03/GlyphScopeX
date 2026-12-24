// One change after another: what a glyph made from others keeps of its own, and which changes go to every master
// (round 6, 5001–5017). The letters are Kolmi's; the heavier master has the same points, moved out.
import fs from 'node:fs';
import { describe, it, expect, beforeAll } from 'vitest';
import * as opentype from 'opentype.js';
import { createFont, copyDrawingsFrom } from '../src/fontlab/engine/newFont.js';
import { openProject, compileProject, inkBounds } from '../src/fontlab/engine/project.js';
import { followAll } from '../src/fontlab/engine/follow.js';
import { setOutline, setSpacing, renameGlyph } from '../src/fontlab/engine/edits.js';
import { buildLetters, nudgeMarks, setMarkStyle } from '../src/fontlab/engine/families.js';
import { makeJoiningForms } from '../src/fontlab/engine/joining.js';
import { makeConjuncts, newConjunct } from '../src/fontlab/engine/conjunctBuilder.js';
import { autoPlaceAnchors, placeMarks, scriptsWithMarks, setAnchors } from '../src/fontlab/engine/anchors.js';
import { seatOf, holdOf } from '../src/fontlab/engine/signSpots.js';
import { addMaster, buildFromMasters, glyphMasterStatus, masterAsProject, setMasterGlyph } from '../src/fontlab/engine/masters.js';
import { pushOut } from '../src/fontlab/engine/inkAxis.js';
import { setHeadline } from '../src/fontlab/engine/headline.js';
import { makeStyle } from '../src/fontlab/engine/family.js';
import { splitIntoColorLayers } from '../src/fontlab/engine/color.js';
import { previewLink, resolveMetrics } from '../src/fontlab/engine/metricsExpr.js';
import { setMeta } from '../src/fontlab/engine/source.js';
import { projectToUfo, ufoToProject } from '../src/fontlab/engine/ufo.js';
import { runScript } from '../src/fontlab/engine/scriptApi.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { buildFontFile } from '../src/fontlab/labExport.js';
import { getHarfBuzz } from '../src/utils/hb.js';
import { masterFont, matchGlyph, renameMaster, runInMasters } from '../src/studio/masterTools.js';
import { editMaster } from '../src/studio/commands.js';

const parseCff = b => opentype.parse(b); const metrics = { ascender: 900, descender: -350, lineGap: 0, xHeight: 500, capHeight: 700 };
const cps = (s) => [...new Set([...s].map(c => c.codePointAt(0)))]; const box = (x0, y0, x1, y1) => [{ x: x0, y: y0, on: true }, { x: x0, y: y1, on: true }, { x: x1, y: y1, on: true }, { x: x1, y: y0, on: true }];
const at = (p, x) => p.glyphs.findIndex(g => !g.removed && (g.name === x || ([...x].length === 1 && g.unicodes.includes(x.codePointAt(0)))));
const conj = (p, text) => p.glyphs.findIndex(g => !g.removed && g.meta?.conjunct?.text === text);
const step = (p, fn) => followAll(p, fn(p)); const draw = (p, x, contours, advance) => { const glyphs = p.glyphs.slice(); const i = at(p, x); glyphs[i] = { ...glyphs[i], contours, components: [], advance, edited: true }; return { ...p, glyphs }; };
const BOLD = { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', name: 'Weight', default: 400 } }; const ACUTE = '\u0301';
const withBold = (p, d = 14) => step(step(p, q => addMaster(q, BOLD).project), p => p.glyphs.reduce((q, g, i) => (g.removed || !g.contours?.length || g.meta?.conjunct ? q : setMasterGlyph(q, i, 'Bold', { contours: pushOut(g.contours, () => d), advance: g.advance && g.advance + 2 * d })), p));
const sides = (p, x) => { const i = typeof x === 'number' ? x : at(p, x); const b = inkBounds(p, i); return [Math.round(b.xMin), Math.round(p.glyphs[i].advance - b.xMax)]; };
const lower = (cs, by = 6) => { const ys = cs.flat().map(q => q.y); const mid = (Math.max(...ys) + Math.min(...ys)) / 2; return cs.map(c => c.map(q => (q.y > mid ? { ...q, y: q.y - by } : q))); };
const redraw = (p, x, by) => step(p, q => setOutline(q, at(q, x), { contours: lower(q.glyphs[at(q, x)].contours, by) })); const inBold = (p, fn) => step(p, q => editMaster(q, 'Bold', fn).project);
const bold = (p) => masterAsProject(p, 'Bold'); const every = (p) => p.glyphs.flatMap((g, i) => (i && !g.removed ? [i] : []));
const link = (p, x, m) => step(p, q => resolveMetrics(setMeta(q, [at(q, x)], { metrics: m }), { only: [at(q, x)] }).project);
const far = (a, b) => Math.max(...a.flatMap((c, i) => c.map((q, k) => Math.max(Math.abs(q.x - (b[i]?.[k]?.x ?? 1e4)), Math.abs(q.y - (b[i]?.[k]?.y ?? 1e4))))));
let hb; let latin; let bangla; let two; let arabic;
const shape = (buffer, text, axes) => {
  const f = new hb.Font(new hb.Face(new hb.Blob(buffer))); if (axes) f.setVariations(Object.entries(axes).map(([t, v]) => new hb.Variation(t, v))); const b = new hb.Buffer(); b.addText(text); b.guessSegmentProperties(); hb.shape(f, b);
  let x = 0; return b.getGlyphPositions().map((q) => { const o = [x + q.xOffset, q.yOffset]; x += q.xAdvance; return o; });
};

beforeAll(async () => {
  await loadPathOps(); hb = await getHarfBuzz(); const b = fs.readFileSync('fonts/kolmi/dist/Kolmi-Regular.ttf'); const kolmi = await openProject(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), { parseCff });
  const start = (text) => createFont({ family: 'T', metrics, cps: cps(text), opentype, parseCff });
  let p = await start(`aehnoxvlHAVTáé${ACUTE}`); p = draw(copyDrawingsFrom(p, kolmi).project, ACUTE, [box(-40, 560, 30, 690)], 0);
  p = step({ ...p, glyphs: p.glyphs.map(g => (/[áé]/.test(String.fromCodePoint(g.unicodes[0] || 32)) ? { ...g, contours: [], components: [] } : g)) }, q => buildLetters(q, cps('áé')).project); latin = step(p, q => placeMarks(q, scriptsWithMarks(q)).project);
  let n = await start('কতনপষমসঁ্'); n = makeConjuncts(n, ['ক্ত', 'ন্ত', 'ক্ষ', 'স্প']).project; const d = copyDrawingsFrom(n, kolmi).project; bangla = step(n, q => ({ ...q, glyphs: q.glyphs.map((g, i) => (g.meta?.conjunct ? g : d.glyphs[i])) })); two = withBold(bangla);
  let a = await start('\u0644\u0627\u064E'); a = draw(draw(draw(a, '\u0644', [box(60, 0, 420, 90), box(340, 0, 420, 700)], 480), '\u0627', [box(60, 0, 140, 700)], 200), '\u064E', [box(-60, 780, 60, 830)], 0);
  a = step(a, q => makeJoiningForms(q).project); arabic = step(a, q => placeMarks(q, scriptsWithMarks(q)).project);
}, 60000);

describe('what a built letter keeps', () => {
  it('side bearings set by hand stay when the letter or the mark is redrawn (5001)', () => {
    const own = step(latin, p => setSpacing(p, at(p, 'á'), { lsb: 90, rsb: 100 })); expect(sides(own, 'á')).toEqual([90, 100]);
    [redraw(own, 'a'), redraw(own, ACUTE), step(own, p => setMarkStyle(p, { gap: 0.8 })), step(own, p => nudgeMarks(p, at(p, 'á'), 10, 5)), step(own, p => buildLetters(p, cps('á'), { redo: true }).project), redraw(redraw(own, 'a'), 'a')].forEach(p => expect(sides(p, 'á')).toEqual([90, 100]));
    expect(redraw(own, 'a', 60).glyphs[at(own, 'á')].components[1].dy).not.toBe(own.glyphs[at(own, 'á')].components[1].dy);
    // one without sides of its own goes on as its letter does
    const wide = step(latin, p => setSpacing(p, at(p, 'a'), { lsb: 71, rsb: 82 })); expect(sides(wide, 'á')).toEqual([71, 82]); expect(wide.glyphs[at(wide, 'á')].meta.built.wider).toBeUndefined();
    const back = step(own, p => setSpacing(p, at(p, 'á'), { lsb: sides(latin, 'a')[0], rsb: sides(latin, 'a')[1] })); expect(sides(redraw(back, 'a'), 'á')).toEqual(sides(latin, 'á'));
  });
  it('sides set in a project from before stay too, after it was saved (5001)', async () => {
    const p = step(latin, q => setSpacing(q, at(q, 'á'), { rsb: 100 })); const i = at(p, 'á'); const { wider: _w, shift: _s, ...built } = p.glyphs[i].meta.built;
    const old = await openProject(compileProject({ ...p, glyphs: p.glyphs.map((g, k) => (k === i ? { ...g, meta: { ...g.meta, built } } : g)) }, { forStorage: true }), { parseCff }); expect(sides(redraw(old, 'a'), 'á')[1]).toBe(100);
  });
  it('a linked side stays linked when the letter is made again (5001)', () => {
    const p = link(latin, 'á', { r: 'n+20' }); expect(sides(p, 'á')[1]).toBe(sides(p, 'n')[1] + 20);
    [redraw(p, 'a'), redraw(p, ACUTE), step(p, q => setSpacing(q, at(q, 'a'), { lsb: 90, rsb: 90 }))].forEach(q => expect(sides(q, 'á')[1]).toBe(sides(q, 'n')[1] + 20));
  });
  it('in a Bold or Italic made from the font the accents stay where they are when a letter is touched', async () => {
    for (const style of [{ weight: 700, italic: false }, { weight: 400, italic: true, angle: 10 }]) { const { project: s } = await makeStyle(latin, style); const i = at(s, 'á'); const q = redraw(s, 'a', 1); q.glyphs[i].components.forEach((c, k) => expect(Math.abs(c.dy - s.glyphs[i].components[k].dy) + Math.abs(c.dx - s.glyphs[i].components[k].dx)).toBeLessThan(5)); }
  });
});

describe('spacing links', () => {
  it('act in every master by the sides there (5005)', () => {
    let p = link(withBold(latin), 'h', { l: 'n' }); p = inBold(p, m => setSpacing(m, at(m, 'n'), { lsb: 120 }));
    expect(sides(bold(p), 'h')[0]).toBe(120); expect(sides(p, 'h')[0]).toBe(sides(p, 'n')[0]); expect(sides(p, 'n')[0]).not.toBe(120);
    expect(previewLink(bold(p), at(p, 'h'), 'l', 'n')).toEqual({ value: 120 });
    const typed = link(inBold(withBold(latin), m => setSpacing(m, at(m, 'n'), { lsb: 99 })), 'h', { l: 'n+1' }); expect(sides(bold(typed), 'h')[0]).toBe(100); expect(resolveMetrics(typed).changed).toEqual([]);
  });
  it('and recipes go by whole names when a glyph is renamed (5004)', () => {
    let p = latin; [['x', 'o-cy'], ['o', 'o'], ['v', 'l'], ['h', 'be']].forEach(([a, b]) => { if (at(p, b) >= 0 && p.glyphs[at(p, b)].name !== b && b !== 'o') p = renameGlyph(p, at(p, b), `was.${b}`); p = renameGlyph(p, at(p, a), b); });
    const after = (m, from, to) => renameGlyph(setMeta(p, [at(p, 'be')], m), p.glyphs.findIndex(g => g.name === from), to).glyphs[at(p, 'be')].meta;
    expect(after({ metrics: { l: 'o-cy' } }, 'o', 'o.alt').metrics.l).toBe('o-cy'); expect(after({ metrics: { l: 'o-10' } }, 'o', 'o.alt').metrics.l).toBe('o.alt-10'); expect(after({ metrics: { l: '=l(n)+l' } }, 'l', 'ell').metrics.l).toBe('=l(n)+ell');
    expect(after({ metrics: { r: '=(o + o-cy)/2' } }, 'o-cy', 'ocy').metrics.r).toBe('=(o + ocy)/2'); expect(after({ metrics: { l: 'o+5' } }, 'o', 'o-2').metrics.l).toBe('"o-2"+5'); expect(after({ metrics: { l: 'o' } }, 'o', 'o-2').metrics.l).toBe('"o-2"');
    expect(after({ recipe: '= o-cy + o@10,-5 ^500' }, 'o', 'o.alt').recipe).toBe('= o-cy + o.alt@10,-5 ^500');
  });
});

describe('conjuncts that lean', () => {
  it('an Italic’s conjunct changes by about as much as its letter does (5008)', async () => {
    const { project: s } = await makeStyle(bangla, { weight: 400, italic: true, angle: 10 }); const i = conj(s, 'ন্ত'); expect(s.glyphs[i].meta.conjunct.slant).toBeCloseTo(10, 1);
    const one = (p) => step(p, q => setOutline(q, at(q, 'ন'), { contours: q.glyphs[at(q, 'ন')].contours.map((c, a) => c.map((t, b) => (a || b ? t : { ...t, y: t.y + 1 }))) }));
    const near = (a, b) => { const [x, y] = [a, b].map(p => inkBounds(p, i)); return Math.max(...Object.keys(x).map(k => Math.abs(x[k] - y[k])), Math.abs(a.glyphs[i].advance - b.glyphs[i].advance)); };
    expect(near(s, one(s))).toBeLessThan(5);
    // one made before it was told that it leans
    const { slant: _s, pivot: _p, ...was } = s.glyphs[i].meta.conjunct; const old = { ...s, glyphs: s.glyphs.map((g, k) => (k === i ? { ...g, meta: { ...g.meta, conjunct: was } } : g)) }; expect(near(old, one(old))).toBeLessThan(5);
  });
  it('one made after the letters were slanted is as one made before (5009), in the Actions and by a script', () => {
    const text = 'ত্প'; const make = (p) => step(p, q => makeConjuncts(q, [text]).project); const slant = (p) => step(p, q => runInMasters(q, [{ id: 'slant', settings: { angle: 10 } }], every(q)).project);
    const [a, b] = [slant(make(bangla)), make(slant(bangla))].map(p => p.glyphs[conj(p, text)]); expect(b.meta.conjunct.slant).toBeCloseTo(10, 5); expect(far(a.contours, b.contours)).toBeLessThan(3);
    const none = { ...bangla, glyphs: bangla.glyphs.map(g => (g.meta?.conjunct ? { ...g, removed: true } : g)) }; expect(newConjunct(slant(none), text).slant).toBeCloseTo(10, 5); expect(newConjunct(bangla, text).slant).toBeUndefined();
    const run = runScript(bangla, 'for (const n of font.names()) font.transform(n, { skewX: 10 });'); expect(run.error).toBe(null); const c = step(bangla, () => run.project).glyphs[conj(bangla, 'ন্ত')].meta.conjunct; expect(c.live).toBe(true); expect(c.slant).toBeCloseTo(10, 5);
  });
});

describe('colour layers follow their letter', () => {
  const layer = (p, x) => p.glyphs[at(p, p.glyphs[at(p, x)].meta.colorLayers[0].glyph)].contours; const same = (p, x) => far(layer(p, x), p.glyphs[at(p, x)].contours);
  const coloured = (p, x) => step(p, q => splitIntoColorLayers(q, at(q, x)).project);
  it('after a UFO came back (5003)', async () => {
    const enc = new TextEncoder(); const files = projectToUfo(coloured(latin, 'h')).files.map(f => [f.path, typeof f.data === 'string' ? enc.encode(f.data) : f.data]); const { project } = await ufoToProject(new Map(files), { createFont, opentype, parseCff });
    expect(same(project, 'h')).toBe(0); expect(same(redraw(project, 'h', 30), 'h')).toBe(0);
  });
  it('after a headline style, and back (5010)', () => {
    const p = coloured(bangla, 'ক'); const n = step(p, q => setHeadline(q, { style: 'none' }).project); const r = redraw(n, 'ক'); expect(far(n.glyphs[at(n, 'ক')].contours, r.glyphs[at(r, 'ক')].contours)).toBeGreaterThan(3); expect(same(r, 'ক')).toBe(0);
    expect(same(step(n, q => setHeadline(q, { style: 'plain' }).project), 'ক')).toBe(0);
  });
  it('in a Bold made on the Styles page and in a master made a font (5011)', async () => {
    const { project: s } = await makeStyle(coloured(latin, 'h'), { weight: 700, italic: false }); expect(same(s, 'h')).toBe(0); expect(same(redraw(s, 'h'), 'h')).toBe(0);
    const f = masterFont(withBold(coloured(latin, 'h')), 'Bold'); expect(same(f, 'h')).toBe(0); expect(same(redraw(f, 'h'), 'h')).toBe(0);
  });
});

describe('changes that go to every master', () => {
  it('points at extremes are taken over glyph by glyph (5007)', () => {
    // one letter that loses a contour is no reason for another to stop varying, whose Bold alone would get two new points and not one
    const curve = (y) => [[{ x: 0, y: 0, on: true }, { x: 0, y: 300, on: true }, { x: 500, y, on: false }, { x: 300, y: 0, on: true }]]; const speck = [box(0, 0, 200, 300), box(400, 0, 401, 1)];
    let p = draw(draw(two, 'ষ', speck, 450), 'প', curve(150), 400); p = setMasterGlyph(setMasterGlyph(p, at(p, 'ষ'), 'Bold', { contours: speck, advance: 460 }), at(p, 'প'), 'Bold', { contours: curve(400), advance: 420 });
    const r = runInMasters(p, [{ id: 'problems', settings: {} }], [at(p, 'ষ'), at(p, 'প')]); const g = r.project.glyphs[at(p, 'প')]; expect(r.project.glyphs[at(p, 'ষ')].contours.length).toBe(1);
    expect(g.contours[0].length).toBeGreaterThan(4); expect(glyphMasterStatus(r.project, at(p, 'প')).Bold).toBe('same'); expect(r.lost).not.toContain(at(p, 'প'));
  });
  it('a mark place moved by hand is moved as far in the others (5012)', () => {
    const p = withBold(latin); const c = p.anchors.find(x => x.kind !== 'mark' && x.bases[p.glyphs[at(p, 'o')].name]); const n = p.glyphs[at(p, 'o')].name; const place = (q) => q.anchors.find(x => x.id === c.id).bases[n]; const up = (q) => { const [x, y] = place(q); return setAnchors(q, c.id, 'bases', [[n, [x + 3, y + 10]]]); };
    const [r, b] = [place(p), place(bold(p))]; expect(b).not.toEqual(r);
    [step(p, up), inBold(p, up)].forEach((q) => { expect(place(q)).toEqual([r[0] + 3, r[1] + 10]); expect(place(bold(q))).toEqual([b[0] + 3, b[1] + 10]); });
  });
  it('marks on لا stand on their own letters in the variable font (5002)', async () => {
    const p = withBold(arabic); const text = '\u0644\u064E\u0627\u064E'; const vf = await buildFontFile(buildFromMasters(p).project, { compact: true });
    for (const [q, wght] of [[p, 400], [masterFont(p, 'Bold'), 700]]) { const want = shape(await buildFontFile(q, { compact: true }), text); const got = shape(vf, text, { wght }); expect(want.length).toBe(3); expect(want[0][0]).not.toBe(want[1][0]); want.forEach((o, i) => o.forEach((v, k) => expect(Math.abs(v - got[i][k])).toBeLessThan(2.1))); }
  });
  it('another name for a master changes nothing (5013)', () => {
    const i = conj(two, 'ক্ত'); const q = renameMaster(two, 'Bold', 'Heavy'); expect(followAll(two, q)).toBe(q); expect(q.glyphs[i].meta.masters.Heavy).toBe(two.glyphs[i].meta.masters.Bold);
    const r = step(q, p => editMaster(p, 'Heavy', m => setOutline(m, at(m, 'ক'), { contours: lower(m.glyphs[at(m, 'ক')].contours) })).project); expect(r.glyphs[i].meta.masters.Heavy).not.toBe(q.glyphs[i].meta.masters.Heavy);
  });
});

describe('Bold as a font of its own', () => {
  it('keeps a conjunct drawn by hand there, and its sides (5014)', () => {
    const [i, k] = [conj(two, 'ক্ষ'), conj(two, 'ক্ত')]; const mine = [box(20, 0, 300, 600)];
    const p = inBold(inBold(two, m => setOutline(m, i, { contours: mine })), m => setSpacing(m, k, { lsb: 77, rsb: 66 })); const f = redraw(masterFont(p, 'Bold'), 'ক');
    expect(far(mine, f.glyphs[i].contours)).toBe(0); expect(f.glyphs[i].meta.conjunct.live).toBe(false); expect(sides(f, k)).toEqual([77, 66]); expect(f.glyphs[k].meta.conjunct.live).toBe(true); expect(p.glyphs[i].meta.conjunct.live).toBe(true);
  });
  it('leans its conjuncts when it is a slanted master', () => {
    let p = step(bangla, q => addMaster(q, { name: 'Italic', location: { slnt: -12 }, axis: { tag: 'slnt', name: 'Slant', default: 0 } }).project); p = step(p, q => editMaster(q, 'Italic', m => runInMasters(m, [{ id: 'slant', settings: { angle: 12 } }], every(m), q).project).project);
    expect(masterFont(p, 'Italic').glyphs[conj(p, 'ন্ত')].meta.conjunct.slant).toBeCloseTo(12, 0); expect(p.design.settings?.slant).toBeUndefined();
  });
  it('Match points gives a conjunct there the points of the main one, but not one drawn by hand (5016)', () => {
    const i = conj(two, 'ন্ত'); const there = two.glyphs[i].meta.masters.Bold; const more = there.contours.map((c, k) => (k ? c : [c[0], { x: Math.round((c[0].x + c[1].x) / 2), y: Math.round((c[0].y + c[1].y) / 2), on: true }, ...c.slice(1)]));
    const old = setMasterGlyph(two, i, 'Bold', { contours: more, advance: there.advance }); expect(glyphMasterStatus(old, i).Bold).toBe('differs'); const r = matchGlyph(old, i, 'Bold'); expect(r.ok).toBe(true);
    const q = followAll(old, r.project); expect(glyphMasterStatus(q, i).Bold).toBe('same'); expect(q.glyphs[i].meta.conjunct.masters).toBeUndefined(); expect(q.glyphs[i].contours).toBe(two.glyphs[i].contours);
    const hand = setMasterGlyph(two, i, 'Bold', { contours: [box(0, 0, 90, 500)], advance: 300 }); expect(matchGlyph(hand, i, 'Bold').ok).toBe(false);
  });
});

describe('places of marks', () => {
  it('a mark moved by hand goes into its new group as it was moved (5015)', () => {
    const cedilla = '\u0327'; let p = draw({ ...latin, glyphs: [...latin.glyphs, { ...latin.glyphs[at(latin, ACUTE)], name: 'uni0327', unicodes: [0x327] }] }, 'uni0327', [box(-30, -200, 40, 0)], 0); const id = 'auto-European-below-base'; const letters = Object.fromEntries(['a', 'o', 'H'].map(c => [p.glyphs[at(p, c)].name, [250, 0]]));
    p = placeMarks({ ...p, anchors: [] }, ['Latn']).project; const fresh = p.anchors.find(c => c.auto.place === 'touch').marks[p.glyphs[at(p, cedilla)].name];
    // as an older version had it: with the other marks below
    const n = p.glyphs[at(p, cedilla)].name; const old = autoPlaceAnchors({ ...p, anchors: [{ id, name: 'European: below', kind: 'base', auto: { scripts: ['Latn'], side: 'below' }, marks: { [n]: [0, 0] }, bases: letters }] }, id, x => inkBounds(p, at(p, x)), { side: 'below' }); const [x, y] = old.anchors[0].marks[n];
    const hand = setAnchors(old, id, 'marks', [[n, [x + 30, y + 25]]]); const got = placeMarks(hand, ['Latn']).project.anchors.find(c => c.auto.place === 'touch'); expect(got.marks[n]).toEqual([fresh[0] + 30, fresh[1] + 25]); expect(got.own.marks).toEqual([n]);
  });
  it('the ra of Devanagari leans on a stem and hangs under a bowl (5017)', () => {
    const caret = [[{ x: 0, y: 0, on: true }, { x: 100, y: 120, on: true }, { x: 200, y: 0, on: true }, { x: 150, y: 0, on: true }, { x: 100, y: 60, on: true }, { x: 50, y: 0, on: true }]]; const o = { gap: 20, upm: 1000, mark: caret, leans: true };
    const top = (letter) => { const y = seatOf('phala', letter, o)[1] - holdOf('phala', caret)[1]; return [y, y + 120]; }; // the caret, from foot to tip
    const stem = [box(300, 0, 370, 600), box(100, 530, 370, 600)]; const ring = (r0) => Array.from({ length: 24 }, (_, i) => ({ x: Math.round(250 + r0 * Math.sin((i * Math.PI) / 12)), y: Math.round(200 + r0 * Math.cos((i * Math.PI) / 12)), on: true })); const bowl = [ring(200), ring(140).reverse(), box(210, 390, 280, 600)];
    expect(top(stem)[0]).toBeGreaterThan(-40); expect(top(bowl)[1]).toBeLessThan(60); expect(top(bowl)[1]).toBeGreaterThan(0);
    const mid = [box(230, 0, 300, 600), box(50, 530, 450, 600)]; expect(top(mid)[0]).toBeGreaterThan(-40); const dotted = [...bowl, box(220, -120, 280, -60)]; expect(top(dotted)[1]).toBeLessThan(-120);
  });
});
