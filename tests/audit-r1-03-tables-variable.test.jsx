// Tables, projects and variable fonts: faults found by the deep audit.
import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import * as opentype from 'opentype.js';
import { makeTestFontBuffer } from './fixture.js';
import { openProject, compileProject, resolveContours, glyphBounds, styleName } from '../src/fontlab/engine/project.js';
import * as E from '../src/fontlab/engine/edits.js';
import { readSfnt } from '../src/fontlab/engine/sfnt.js';
import { readName, writeName, getName } from '../src/fontlab/engine/tables/name.js';
import { readGvar } from '../src/fontlab/engine/gvar.js';
import { addMaster, buildFromMasters, glyphMasterStatus, mastersOf } from '../src/fontlab/engine/masters.js';
import { buildVariable, readFvar, variationInfo, VariationModel } from '../src/fontlab/engine/variable.js';
import { buildVariableLayout, readKerning } from '../src/fontlab/engine/varLayout.js';
import { readStore } from '../src/fontlab/engine/varStore.js';
import { kernAsGpos, mergeLayout, pairPosSubtables, readLayout, writeLayout } from '../src/fontlab/engine/layoutMerge.js';
import { masterFont, moveMaster, stayingGlyphs, wordLine } from '../src/studio/masterTools.js';
import MastersPage from '../src/studio/MastersPage.jsx';
import AxisLine from '../src/studio/AxisLine.jsx';
import { defaultFileStem } from '../src/fontlab/labExport.js';
import { getHarfBuzz, layoutLine } from '../src/utils/hb.js';

const open = (b) => openProject(b, { parseCff: (x) => opentype.parse(x) });
const font = async () => { const p = await open(makeTestFontBuffer()); const { GSUB: _s, GPOS: _p, GDEF: _d, kern: _k, ...raw } = p.raw; return { ...p, raw }; };
const [A, V, B] = [2, 3, 4];
const u16 = (...v) => v.flatMap(x => [(x >> 8) & 255, x & 255]);
const part = (glyph, dx = 0, more = {}) => ({ glyph, dx, dy: 0, a: 1, b: 0, c: 0, d: 1, flags: 0, ...more });
const WGHT = { tag: 'wght', name: 'Weight', default: 400 };
const kernTable = (l, r, v) => new Uint8Array([...u16(0, 1), ...u16(0, 20, 1), ...u16(1, 6, 0, 0), ...u16(l, r, v)]);
/** A GPOS that kerns one pair in Latin text only. */
const latinKern = (l, r, v, flag = 0) => writeLayout('GPOS', ['latn'], [{ tag: 'kern', lookups: [0] }], [{ type: 2, flag, subtables: pairPosSubtables(new Map([[l, [[r, v]]]])) }]);
/** With kerning in GPOS for Latin and in an old table for every other script, as DejaVu and Liberation have it. */
const twice = (p, v) => {
  const pairs = (l, r, n) => ({ type: 2, subtables: pairPosSubtables(new Map([[l, [[r, n]]]])) });
  const GPOS = writeLayout('GPOS', ['DFLT', 'latn'], [{ tag: 'cpsp', lookups: [1] }, { tag: 'kern', lookups: [0] }], [pairs(A, V, v), pairs(B, B, 5)]);
  const at = new DataView(GPOS.buffer, GPOS.byteOffset); const list = at.getUint16(4); const dflt = list + at.getUint16(list + 6); at.setUint16(dflt + at.getUint16(dflt) + 4, 1); // the default script has 'cpsp' alone
  return { ...p, raw: { ...p.raw, GPOS, kern: kernTable(A, V, v) } };
};
const wider = (p, by = 100) => ({ ...p, glyphs: p.glyphs.map(g => ({ ...g, advance: g.advance + by, contours: g.contours.map(c => c.map(q => ({ ...q, x: q.x + by / 2 }))) })) });
const build = (list, more = {}) => buildVariable(list, { axes: [{ tag: 'wght', name: 'Weight', min: 400, default: 400, max: 700 }], locations: [{ wght: 400 }, { wght: 700 }], defaultIndex: 0, instances: [{ name: 'Regular', location: { wght: 400 } }, { name: 'Bold', location: { wght: 700 } }], family: 'Test Variable', ...more });

describe('a saved project', () => {
  it('keeps the drawing of a glyph whose layers are all left out of the font', async () => {
    const p = await font(); const glyphs = p.glyphs.slice(); glyphs[A] = { ...glyphs[A], edited: true, meta: { layers: [{ id: 'i1', kind: 'ink', name: 'Old', n: glyphs[A].contours.length, out: false }] } };
    const back = await open(compileProject({ ...p, glyphs }, { forStorage: true }));
    expect(back.glyphs[A].contours.map(c => c.length)).toEqual(p.glyphs[A].contours.map(c => c.length));
    expect(back.glyphs[A].meta.layers[0]).toMatchObject({ n: 1, out: false });
    expect(glyphBounds(await open(compileProject({ ...p, glyphs })), A)).toBe(null); // and the font does without it
  });
});

describe('opening and writing tables', () => {
  it('places parts whose offset is told in their own scale where font programs draw them', async () => {
    let p = await font(); p = E.setOutline(p, B, { contours: [], components: [part(A, 100, { dy: 200, a: 0.5, d: 0.5, flags: 0x0800 })] });
    const q = await open(compileProject(p)); const c = q.glyphs[B].components[0];
    expect([c.dx, c.dy, c.flags & 0x0800]).toEqual([50, 100, 0]);
    const own = resolveContours(q, A).flat(); expect(resolveContours(q, B).flat().map(o => [o.x, o.y])).toEqual(own.map(o => [o.x * 0.5 + 50, o.y * 0.5 + 100]));
  });
  it('writes no name in a language that the table has no list for', () => {
    const rec = (languageID, value) => ({ platformID: 3, encodingID: 1, languageID, nameID: 1, value });
    expect(readName(writeName([rec(0x409, 'Test'), rec(0x8000, 'Probe')])).map(r => r.value)).toEqual(['Test']);
  });
  it('lets the width of a glyph that no longer varies stand still too', async () => {
    const p = await font(); const vf = build([p, wider(p)]).project; expect(readGvar(readSfnt(compileProject(vf)).tables.get('gvar')).glyphs[B]).toBeTruthy();
    // as many points as before, but drawn with a curve that needs more of them in the file
    const q = E.setOutline(vf, B, { contours: [[{ x: 0, y: 0, on: true }, { x: 0, y: 900, on: false, cubic: true }, { x: 900, y: -900, on: false, cubic: true }, { x: 900, y: 900, on: true }]] });
    const { tables } = readSfnt(compileProject(q)); expect(readGvar(tables.get('gvar')).glyphs[B]).toBe(null);
    const hvar = tables.get('HVAR'); const add = readStore(hvar, 20); expect([add(0, A, [1]), add(0, B, [1])]).toEqual([100, 0]);
  });
});

describe('kerning that lookups of several scripts hold', () => {
  it('counts once', async () => {
    const p = twice(await font(), -80); const raw = kernAsGpos(p.raw); expect(raw.kern).toBe(undefined);
    expect([...readKerning({ ...p, raw })]).toEqual([['A V', -80]]);
  });
  it('comes with a master as it is, into its own font and into the variable one', async () => {
    const hb = await getHarfBuzz(); const gap = (b, coords) => { const [a, v] = layoutLine(hb, b, 'AV', { fontSize: 1000, ...(coords && { coords }) }).glyphs; return Math.round(v.x - a.x); };
    const { project } = addMaster(twice(await font(), -40), { name: 'Bold', location: { wght: 700 }, axis: WGHT, source: twice(await font(), -120) });
    expect(gap(compileProject(masterFont(project, 'Bold')))).toBe(480);
    const vf = compileProject(buildFromMasters(project).project); expect([gap(vf, { wght: 400 }), gap(vf, { wght: 700 })]).toEqual([560, 480]);
  });
  it('reads the pairs with every glyph that has no class', async () => {
    const cov = u16(1, 1, A); const c1 = u16(1, A, 1, 0); const c2 = u16(1, V, 1, 1); const at = 16 + 4;
    const sub = new Uint8Array([...u16(2, at, 4, 0, at + 6, at + 14, 1, 2), ...u16(-25, -60), ...cov, ...c1, ...c2]);
    const GPOS = writeLayout('GPOS', ['latn'], [{ tag: 'kern', lookups: [0] }], [{ type: 2, subtables: [sub] }]);
    const got = readKerning({ ...(await font()), raw: { GPOS } }); expect([got.get('A V'), got.get('A B')]).toEqual([-60, -25]);
  });
});

describe('kerning that varies', () => {
  it('looks past marks where the kerning of the font does', async () => {
    const p = await font(); const kerned = (v, flag) => ({ ...p, raw: { ...p.raw, GPOS: latinKern(A, V, v, flag) } });
    const flags = (flag) => readLayout(build([kerned(-40, flag), kerned(-120, flag)]).project.raw.GPOS, 'GPOS').lookups.map(l => l.flag);
    expect([flags(8), flags(0)]).toEqual([[8, 8], [0, 0]]);
  });
  it('fits however many pairs one letter has', () => {
    const glyphs = Array.from({ length: 9001 }, (_, i) => ({ name: `g${i}`, unicodes: [], advance: 500, contours: [], components: [] }));
    const master = (v) => ({ glyphs, raw: {}, kerning: new Map(glyphs.slice(1).map(g => [`g0 ${g.name}`, v])) });
    const { GPOS, report } = buildVariableLayout([master(-10), master(-50)], 0, new VariationModel([{}, { wght: 1 }], ['wght']), ['wght']);
    expect(report.kerning).toBe(9000); const [look] = readLayout(GPOS, 'GPOS').lookups; const v = new DataView(GPOS.buffer, GPOS.byteOffset); const n = look.subtables.map(s => v.getUint16(s + v.getUint16(s + 10)));
    expect(n.reduce((s, x) => s + x, 0)).toBe(9000); expect(n.length).toBeGreaterThan(1);
  });
});

describe('the names of a variable font', () => {
  it('are its own, and those of the italic for an italic one', async () => {
    const p = await font(); const upright = build([p, wider(p)]).project;
    expect(getName(upright.names, 2)).toBe('Regular'); expect(getName(upright.names, 3)).toContain(getName(upright.names, 6));
    const it = E.renameFamily(p, 'Test', 'Italic'); const leaning = build([it, wider(it)], { instances: [{ name: 'Italic', location: { wght: 400 } }, { name: 'Bold Italic', location: { wght: 700 } }] }).project;
    expect(it.os2.fsSelection & 1).toBe(1); expect([styleName(leaning), getName(leaning.names, 1)]).toEqual(['Italic', 'Test Variable']);
    expect(variationInfo(leaning).instances.map(i => i.name)).toEqual(['Italic', 'Bold Italic']);
    expect(defaultFileStem(leaning)).toBe('Test-Variable-Italic');
  });
});

describe('masters', () => {
  const withParts = async (list) => E.setOutline(await font(), B, { contours: [], components: list });
  it('leave a letter that one of them makes of other parts as the main one has it, as the page says', async () => {
    const other = E.setSpacing(await withParts([part(V)]), [B], { advance: 900 }); const { project } = addMaster(await withParts([part(A), part(V, 300)]), { name: 'Bold', location: { wght: 700 }, axis: WGHT, source: wider(other) });
    expect(glyphMasterStatus(project, B).Bold).toBe('differs'); expect(stayingGlyphs(project)).toEqual([B]);
    const { project: vf, report } = buildFromMasters(project); expect(report.problems.map(x => x.name)).toEqual(['B']); expect(vf.glyphs[B].vars).toBe(null);
  });
  it('see that a part of another size is not the same part', async () => {
    const r = addMaster(await withParts([part(A)]), { name: 'Bold', location: { wght: 700 }, axis: WGHT, source: await withParts([part(A, 0, { a: 0.5, d: 0.5 })]) });
    expect(r.differs).toEqual(['B']); expect(glyphMasterStatus(r.project, B).Bold).toBe('differs');
  });
  it('give the font no axis on which they all stand at one place', async () => {
    let p = addMaster(await font(), { name: 'Bold', location: { wght: 700 }, axis: WGHT }).project; p = addMaster(p, { name: 'Wide', location: { wdth: 125 }, axis: { tag: 'wdth', name: 'Width', default: 100 } }).project;
    p = moveMaster(moveMaster(p, 'Wide', 'wght', 500), 'Wide', 'wdth', 100); expect(mastersOf(p).axes.map(a => a.min === a.max)).toEqual([false, true]);
    const vf = await open(compileProject(buildFromMasters(p).project)); expect(readFvar(vf.raw.fvar).axes.map(a => a.tag)).toEqual(['wght']); expect(vf.gvarInfo.axisCount).toBe(1);
  });
  it('are measured from where the main one stands, not from what the font once said', async () => {
    const p = moveMaster(addMaster(await font(), { name: 'Black', location: { wght: 900 }, axis: WGHT }).project, 'Regular', 'wght', 800); expect(p.os2.usWeightClass).toBeLessThan(700);
    const html = renderToString(<MastersPage project={p} apply={() => {}} onOpenProject={() => {}} onShowGlyphs={() => {}} />).replace(/<!-- -->/g, '');
    expect(html).toContain('your letters lighter'); // (700 is offered)
  });
});

describe('the line between the masters', () => {
  it('writes a word of a right-to-left script from the right', () => {
    const m = (advance) => ({ contours: [[{ x: 0, y: 0, on: true }, { x: 10, y: 0, on: true }, { x: 10, y: 10, on: true }]], advance }); const word = [m(100), { advance: 50 }, m(300)];
    expect([wordLine(word, false), wordLine(word, true)].map(l => [l.width, l.items.map(i => i.x)])).toEqual([[450, [0, 150]], [450, [350, 0]]]);
  });
  it('shows', async () => {
    const p = addMaster(await font(), { name: 'Bold', location: { wght: 700 }, axis: WGHT }).project;
    expect(renderToString(<AxisLine project={p} apply={() => {}} />)).toContain('aria-valuemax="700"');
  });
});
