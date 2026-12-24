import { beforeAll, describe, expect, it } from 'vitest';
import * as opentype from 'opentype.js';
import { createFont } from '../src/fontlab/engine/newFont.js';
import { compileProject, openProject } from '../src/fontlab/engine/project.js';
import { addMaster, buildFromMasters, glyphMasterStatus, hasMasters, mastersOf, setMasterGlyph } from '../src/fontlab/engine/masters.js';
import { setOutline, setSpacing } from '../src/fontlab/engine/edits.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { makeStyle } from '../src/fontlab/engine/family.js';
import { makeConjuncts } from '../src/fontlab/engine/conjunctBuilder.js';
import { getHarfBuzz } from '../src/utils/hb.js';
import { testConjuncts } from '../src/fontlab/engine/conjuncts.js';
import { ensureConjunct } from '../src/fontlab/engine/conjunctBuilder.js';
import { addExtrema } from '../src/fontlab/engine/contourOps.js';
import { variationInfo } from '../src/fontlab/engine/variable.js';
import { mainPlace, masterFont, masterForStyle, moveMaster, renameMaster, runInMasters, samePoints, stayingGlyphs, styleMasters } from '../src/studio/masterTools.js';
import { undrawnChars, withoutUndrawn, changedUnderOldName, formsToDraw } from '../src/studio/exportTools.js';
import { putTraced } from '../src/studio/tracedGlyph.js';
import { findPoints, followSelections, savePoints } from '../src/studio/savedPoints.js';
import { buildFontFile } from '../src/fontlab/labExport.js';

const parseCff = (b) => opentype.parse(b);
const box = (x1, y1, x2, y2) => [{ x: x1, y: y1, on: true }, { x: x1, y: y2, on: true }, { x: x2, y: y2, on: true }, { x: x2, y: y1, on: true }];
// a leaning oval: its extremes are not at its points
const oval = (dx = 0, w = 200) => [[100, 0], [w, 60], [w + 80, 300], [w + 40, 520]].map(([x, y], i) => ({ x: x + dx, y, on: i % 2 === 0 }));
const font = async (text, metrics = {}) => {
  const p = await createFont({ family: 'T', metrics: { ascender: 800, descender: -200, lineGap: 0, xHeight: 500, capHeight: 700, ...metrics }, cps: [...text].map(c => c.codePointAt(0)), opentype });
  return { ...p, glyphs: p.glyphs.map((g) => { const ch = g.unicodes[0] !== undefined && String.fromCodePoint(g.unicodes[0]); return !ch || ch === ' ' || /\p{M}/u.test(ch) ? g : { ...g, advance: 500, contours: [box(50, 0, 450, 500)], components: [] }; }) };
};
const of = (p, ch) => p.glyphs.findIndex(g => !g.removed && g.unicodes.includes(ch.codePointAt(0)));
const bold = (p) => addMaster(p, { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', name: 'Weight', default: 400 } }).project;
beforeAll(() => loadPathOps());

describe('masters: names, places and what varies', () => {
  it('lists the glyphs that stay the same in the variable font', async () => {
    let p = bold(await font('HIO')); const O = of(p, 'O');
    expect(stayingGlyphs(p)).toEqual([]);
    p = setMasterGlyph(p, O, 'Bold', { contours: [box(0, 0, 9, 9), box(0, 0, 5, 5)], advance: 500 });
    expect(stayingGlyphs(p)).toEqual([O]);
  });
  it('renames and moves a master, with its drawings and other data kept', async () => {
    let p = bold(await font('HO')); const H = of(p, 'H');
    p = setMasterGlyph(p, H, 'Bold', { contours: [box(20, 0, 480, 500)], advance: 540 });
    p = { ...p, design: { ...p.design, masters: p.design.masters.map(m => ({ ...m, kept: 1 })) } };
    p = moveMaster(renameMaster(p, 'Bold', 'Black'), 'Black', 'wght', 900);
    expect(mastersOf(p).masters).toEqual([{ name: 'Black', location: { wght: 900 }, kept: 1 }]);
    expect(p.glyphs[H].meta.masters.Black.advance).toBe(540);
    expect(mastersOf(p).axes[0]).toMatchObject({ min: 400, default: 400, max: 900 });
    p = moveMaster(renameMaster(p, 'Regular', 'Book'), 'Book', 'wght', 380);
    expect(mastersOf(p)).toMatchObject({ mainName: 'Book', mainLocation: { wght: 380 } });
    expect(mastersOf(p).axes[0]).toMatchObject({ min: 380, default: 380, max: 900 });
    expect(() => moveMaster(p, 'Black', 'wght', 380)).toThrow(/already sits/);
    expect(() => renameMaster(p, 'Black', 'Book')).toThrow(/already/);
  });
  it('puts the main master of an optical size axis at a real size', async () => {
    const p = await font('H');
    expect(mainPlace(p, 'opsz')).toBe(12);
    expect(mainPlace({ ...p, os2: { ...p.os2, usLowerOpticalPointSize: 180, usUpperOpticalPointSize: 400 } }, 'opsz')).toBe(9);
    const q = addMaster(p, { name: 'Display', location: { opsz: 24 }, axis: { tag: 'opsz', default: mainPlace(p, 'opsz') } }).project;
    expect(variationInfo(buildFromMasters(q).project).axes[0]).toMatchObject({ min: 12, default: 12, max: 24 });
  });
});

describe('a style drawn as a master', () => {
  it('is that master in the family, not one made by machine', async () => {
    let p = bold(await font('HO')); const H = of(p, 'H');
    p = setMasterGlyph(p, H, 'Bold', { contours: [box(7, 0, 493, 500)], advance: 611 });
    const list = styleMasters(p, { weight: 400, italic: false });
    const m = masterForStyle(list, { weight: 700, italic: false, name: 'Bold' });
    expect(m.name).toBe('Bold');
    expect(masterForStyle(list, { weight: 900, italic: false, name: 'Black' })).toBe(null);
    const f = masterFont(p, m.name, 'Bold', 700);
    expect(f.glyphs[H].advance).toBe(611);
    expect(f.os2.usWeightClass).toBe(700); expect(f.os2.fsSelection & 32).toBe(32); expect(hasMasters(f)).toBe(false);
    expect((await makeStyle(p, { weight: 700 })).project.glyphs[H].advance).not.toBe(611);
  });
  it('leaves out masters that change something else', async () => {
    const p = addMaster(await font('H'), { name: 'Bold', location: { wdth: 75 }, axis: { tag: 'wdth', default: 100 } }).project;
    expect(styleMasters(p, { weight: 400, italic: false })).toEqual([]);
  });
});

describe('actions in a font with masters', () => {
  it('gives every master the new points, so the glyph still varies', async () => {
    let p = bold(await font('HO')); const O = of(p, 'O');
    p = setOutline(p, O, { contours: [oval()] }); p = setMasterGlyph(p, O, 'Bold', { contours: [oval(-10, 260)], advance: 560 });
    const res = runInMasters(p, [{ id: 'extrema', settings: {} }], [O]);
    expect(res.changed).toEqual([O]); expect(res.lost).toEqual([]);
    expect(res.project.glyphs[O].contours[0].length).toBeGreaterThan(4);
    expect(glyphMasterStatus(res.project, O).Bold).toBe('same');
  });
  it('names the glyphs that no longer fit', async () => {
    let p = bold(await font('HO')); const O = of(p, 'O');
    p = setMasterGlyph(p, O, 'Bold', { contours: [[{ x: 0, y: 0, on: true }, { x: 0, y: 500, on: true }, { x: 5, y: 505, on: true }, { x: 9, y: 0, on: true }]], advance: 560 });
    const whole = p; const shown = { ...p, glyphs: p.glyphs.map((g, i) => (i === O ? { ...g, contours: g.meta.masters.Bold.contours } : g)) };
    const res = runInMasters(shown, [{ id: 'round', settings: { radius: 2 } }], [O], whole);
    expect(res.lost).toEqual([O]);
  });
  it('samePoints follows points that were taken away, and refuses a change of shape', () => {
    const a = [[...box(0, 0, 100, 100)].flatMap((q, i, l) => [q, { x: (q.x + l[(i + 1) % 4].x) / 2, y: (q.y + l[(i + 1) % 4].y) / 2, on: true }])];
    const b = [a[0].map(q => ({ ...q, x: q.x * 2 }))];
    expect(samePoints(a, [box(0, 0, 100, 100)], b)[0].map(q => q.x)).toEqual([0, 0, 200, 200]);
    expect(samePoints(a, [box(0, 0, 150, 100)], b)).toBe(null);
  });
});

describe('traced letters', () => {
  it('keep a mark without a width without one, with its ink where it was', async () => {
    let p = await font('কু'); const u = of(p, 'ু');
    expect(p.glyphs[u].advance).toBe(0);
    const fresh = putTraced(p, u, [box(0, -200, 200, -40)], { cp: 0x9C1 });
    expect(fresh.glyphs[u].advance).toBe(0);
    expect(fresh.glyphs[u].contours[0][0].x).toBe(-350); // the middle of the ink under the middle of a letter 500 wide
    p = setOutline(p, u, { contours: [box(-300, -200, -100, -50)] });
    const again = putTraced(p, u, [box(0, -200, 100, -40)], { cp: 0x9C1 });
    expect(again.glyphs[u].contours[0][0].x).toBe(-250); expect(again.glyphs[u].advance).toBe(0);
    const ka = of(p, 'ক'); expect(putTraced(p, ka, [box(0, 0, 300, 500)], { cp: 0x995 }).glyphs[ka].advance).toBe(300);
  });
  it('find the glyph the font’s own rules give a conjunct', async () => {
    let p = await font('কত্'); p = setOutline(p, of(p, '্'), { contours: [box(-200, -100, -50, -20)] });
    p = makeConjuncts(p, ['ক্ত'], {}).project;
    // the same font come from a file: no record of its conjuncts, only its rules in GSUB
    const q = await openProject(compileProject(p), { parseCff });
    const bare = { ...q, rules: [], glyphs: q.glyphs.map(g => ({ ...g, meta: undefined })) };
    const [seen] = testConjuncts(await getHarfBuzz(), compileProject(bare), bare, ['ক্ত']);
    const res = ensureConjunct(bare, 'ক্ত', seen);
    expect(res.project).toBe(bare); expect(res.gid).toBeGreaterThan(0);
  });
});

describe('downloads', () => {
  it('leave out characters nobody drew', async () => {
    let p = await font('abc '); const b = of(p, 'b'); p = setOutline(p, b, { contours: [] });
    expect(undrawnChars(p)).toEqual([b]);
    const q = await openProject(await buildFontFile(withoutUndrawn(p), { compact: true }), { parseCff });
    expect(of(q, 'b')).toBe(-1); expect(of(q, 'a')).toBeGreaterThan(0); expect(of(q, ' ')).toBeGreaterThan(0);
  });
  it('say when a changed font still has the name it came with', async () => {
    const file = compileProject(await font('ab')); const p = await openProject(file, { parseCff }); const doc = { original: file, past: [], project: p };
    expect(await changedUnderOldName(doc, parseCff)).toBe(false);
    const changed = setSpacing(p, of(p, 'a'), { lsb: 90 });
    expect(await changedUnderOldName({ ...doc, project: changed }, parseCff)).toBe(true);
    expect(await changedUnderOldName({ ...doc, original: null, project: changed }, parseCff)).toBe(false);
  });
  it('name the forms that are still copies of their letters', async () => {
    let p = await font('র'); const ra = of(p, 'র');
    p = { ...p, glyphs: [...p.glyphs, { ...p.glyphs[ra], name: `${p.glyphs[ra].name}.reph`, unicodes: [], contours: [], components: [{ glyph: ra, a: 0.4, b: 0, c: 0, d: 0.4, dx: 0, dy: 500 }] }] };
    expect(formsToDraw(p).map(f => f.label)).toEqual(['র: reph']);
  });
});

describe('saved selections', () => {
  const o = oval(); const cs = [[o[2], o[3], o[0], o[1]], box(400, 0, 500, 100)];
  it('stand for the same points after points were added', () => {
    const saved = savePoints(cs, new Set(['0:2', '1:1', '1:2'])); const now = addExtrema(cs).contours;
    const { keys, missing } = findPoints(now, saved);
    expect(missing).toBe(0);
    expect(keys.map((k) => { const [c, i] = k.split(':'); return now[c][i].x; }).sort()).toEqual([100, 400, 500].sort());
    expect(keys).not.toContain('0:2');
  });
  it('find points that were only moved, and say which are gone', () => {
    const saved = savePoints(cs, new Set(['1:1']));
    expect(findPoints([cs[0], cs[1].map(q => ({ ...q, x: q.x + 33 }))], saved)).toEqual({ keys: ['1:1'], missing: 0 });
    expect(findPoints([cs[0], cs[1].filter((_, i) => i !== 1)], saved)).toEqual({ keys: [], missing: 1 });
    expect(findPoints(cs, ['1:1', '9:9'])).toEqual({ keys: ['1:1'], missing: 1 }); // from an older project
  });
  it('are carried along by a change', () => {
    const p = { glyphs: [{ contours: cs, meta: { selections: { a: savePoints(cs, new Set(['1:1'])) } } }] };
    const moved = { glyphs: [{ ...p.glyphs[0], contours: [cs[0], cs[1].map(q => ({ ...q, x: q.x + 33 }))] }] };
    const q = followSelections(p, moved);
    expect(q.glyphs[0].meta.selections.a).toEqual(['1:1:433:100:4']);
    expect(followSelections(p, { ...p })).toEqual(p);
  });
});
