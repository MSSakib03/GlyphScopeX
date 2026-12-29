// Tables, projects and variable fonts: faults found by the second round of the deep audit.
import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import * as opentype from 'opentype.js';
import { makeTestFontBuffer } from './fixture.js';
import { openProject, compileProject, resolveContours } from '../src/fontlab/engine/project.js';
import * as E from '../src/fontlab/engine/edits.js';
import { encodeGlyphVariations, expandGlyphVariations, readGvar } from '../src/fontlab/engine/gvar.js';
import { Writer } from '../src/fontlab/engine/binary.js';
import { readSfnt } from '../src/fontlab/engine/sfnt.js';
import { onGlyph, setContoursOfLayer, layersOf } from '../src/fontlab/engine/layers.js';
import { setSource, sourceOf } from '../src/fontlab/engine/source.js';
import { addMaster, buildFromMasters, glyphMasterStatus, interpolateGlyph, masterAsProject, setMasterGlyph } from '../src/fontlab/engine/masters.js';
import { buildVariable, variationInfo } from '../src/fontlab/engine/variable.js';
import { getName } from '../src/fontlab/engine/tables/name.js';
import { ownKern, setKern } from '../src/fontlab/engine/kerning.js';
import { pairPosSubtables, writeGdef, writeLayout } from '../src/fontlab/engine/layoutMerge.js';
import { glyphsToProject } from '../src/fontlab/engine/glyphsFile.js';
import { createFont } from '../src/fontlab/engine/newFont.js';
import { masterFont, stayingGlyphs } from '../src/studio/masterTools.js';
import AxisLine from '../src/studio/AxisLine.jsx';
import { getHarfBuzz, layoutLine } from '../src/utils/hb.js';

const open = (b) => openProject(b, { parseCff: (x) => opentype.parse(x) });
const font = async () => { const p = await open(makeTestFontBuffer()); const { GSUB: _s, GPOS: _p, GDEF: _d, kern: _k, ...raw } = p.raw; return { ...p, raw }; };
const [A, V, B] = [2, 3, 4]; const WGHT = { tag: 'wght', name: 'Weight', default: 400 };
const u16 = (...v) => v.flatMap(x => [(x >> 8) & 255, x & 255]);
const part = (glyph, dx = 0) => ({ glyph, dx, dy: 0, a: 1, b: 0, c: 0, d: 1, flags: 0 });
const kernTable = (l, r, v) => new Uint8Array([...u16(0, 1), ...u16(0, 20, 1), ...u16(1, 6, 0, 0), ...u16(l, r, v)]);
const shift = (cs, by) => cs.map(c => c.map(q => ({ ...q, x: q.x + by })));
const bold = (p, more = {}) => addMaster(p, { name: 'Bold', location: { wght: 700 }, axis: WGHT, ...more }).project;
const join = (list, more = {}) => buildVariable(list, { axes: [{ tag: 'wght', name: 'Weight', min: 400, default: 400, max: 700 }], locations: [{ wght: 400 }, { wght: 700 }], defaultIndex: 0, instances: [{ name: 'Regular', location: { wght: 400 } }], family: 'Test Variable', ...more });
/** A font whose B is a combining mark (é at U+0301), with this layout: `lookups` of kerning, `sets` of marks. */
const marked = (p, lookups, sets = []) => ({ ...p, glyphs: p.glyphs.map((g, i) => (i === B ? { ...g, name: 'acutecomb', unicodes: [0x301], advance: 0 } : i === V + 2 ? { ...g, name: 'gravecomb', unicodes: [0x300], advance: 0 } : g)), raw: { ...p.raw, GDEF: writeGdef({ glyphClasses: new Map([[A, 1], [V, 1], [B, 3], [V + 2, 3]]), markAttach: new Map(), markSets: sets }), ...(lookups && { GPOS: writeLayout('GPOS', ['DFLT', 'latn'], [{ tag: 'kern', lookups: lookups.map((_, i) => i) }], lookups.map(([v, flag = 0, markSet = null]) => ({ type: 2, flag, markSet, subtables: pairPosSubtables(new Map([[A, [[V, v]]]])) }))) }) } });
const gaps = async (bytes, coords) => { const hb = await getHarfBuzz(); return ['AV', 'A\u0301V', 'A\u0300V'].map((t) => { const g = layoutLine(hb, bytes, t, { fontSize: 1000, ...(coords && { coords }) }).glyphs; return Math.round(g[g.length - 1].x - g[0].x) - 600; }); };

describe('a letter that is still to be drawn', () => {
  it('follows the main master in one that came from another font, once it is drawn', async () => {
    const whole = await font(); const half = E.setOutline(whole, V, { contours: [], components: [] });
    let p = bold(half, { source: half }); expect(p.glyphs[V].meta?.masters).toBe(undefined); expect(p.glyphs[1].meta.masters.Bold.contours).toEqual([]); // (a space keeps its width there)
    p = E.setOutline(p, V, { contours: whole.glyphs[V].contours }); expect(glyphMasterStatus(p, V).Bold).toBe('none');
    expect(masterFont(p, 'Bold').glyphs[V].contours).toHaveLength(1);
    expect(bold({ ...half, opened: true, glyphs: half.glyphs.map(g => ({ ...g, edited: false })) }, { source: half }).glyphs[V].meta?.masters).toBe(undefined); // (also a letter that an opened font left empty)
  });
  it('keeps the drawing that the other font has of it', async () => {
    const whole = await font(); const p = bold(E.setOutline(whole, V, { contours: [], components: [] }), { source: { ...whole, upm: 500 } });
    expect(resolveContours(masterAsProject(p, 'Bold'), V)[0].map(q => q.x)).toEqual(whole.glyphs[V].contours[0].map(q => q.x * 2));
  });
  it('does so in a Glyphs file too', async () => {
    const square = (w) => `paths = ({closed = 1;nodes = ("0 0 LINE","0 100 LINE","${w} 100 LINE","${w} 0 LINE");});`; const lay = (id, w, paths = '') => `{layerId = "${id}";width = ${w};${paths}}`;
    const text = `{familyName = Test;unitsPerEm = 1000;fontMaster = ({id = m1;weightValue = 100;ascender = 800;descender = -200;capHeight = 700;xHeight = 500;},{id = m2;weight = Bold;weightValue = 200;ascender = 800;descender = -200;capHeight = 700;xHeight = 500;});glyphs = ({glyphname = A;unicode = 0041;layers = (${lay('m1', 500)},${lay('m2', 600, square(300))});},{glyphname = B;unicode = 0042;layers = (${lay('m1', 500)},${lay('m2', 600)});});}`;
    const { project: p, notes } = await glyphsToProject(text, { createFont, opentype, parseCff: b => opentype.parse(b) }); const at = (n) => p.glyphs.find(g => g.name === n).meta?.masters?.Bold;
    expect(at('A').contours).toHaveLength(1); expect(at('B')).toBe(undefined); expect(notes.join(' ')).not.toContain('other parts');
  });
});

describe('the letters between the masters', () => {
  const seen = async (p, gid, wght) => { const m = interpolateGlyph(p, gid, { wght }); return m && m.advance; };
  it('are as in the font where the axis goes by a map that does not name its ends', async () => {
    let p = await font(); p = bold(p, { source: { ...p, glyphs: p.glyphs.map(g => ({ ...g, advance: g.advance + 300, contours: shift(g.contours, 100) })) } });
    p = setSource(p, { axes: sourceOf(p).axes.map(a => ({ ...a, map: [[500, 650], [600, 680]] })) }); const vf = compileProject(buildFromMasters(p).project); const hb = await getHarfBuzz();
    for (const wght of [400, 450, 500, 550, 600, 650, 700]) { const [a, b] = layoutLine(hb, vf, 'AA', { fontSize: 1000, coords: { wght } }).glyphs; expect(Math.abs(await seen(p, A, wght) - (b.x - a.x))).toBeLessThanOrEqual(1); }
    expect(await seen(p, A, 450)).toBe(725);
  });
  it('stay still where the font leaves them: turned over on the way, or made of other parts', async () => {
    const p = await font(); const g = p.glyphs[B]; const flat = [g.contours[0].map((q, i, l) => ({ ...l[(i + 2) % l.length] }))]; // (each corner in the place of the one across)
    const q = setMasterGlyph(bold(p), B, 'Bold', { contours: flat, advance: 700 }); expect(glyphMasterStatus(q, B).Bold).toBe('differs'); expect(buildFromMasters(q).report.problems.map(x => x.name)).toEqual(['B']); expect(interpolateGlyph(q, B, { wght: 550 })).toBe(null);
    const built = E.setOutline(p, B, { contours: [], components: [part(A)] }); const o = setMasterGlyph(bold(built), B, 'Bold', { contours: [], advance: 900, other: true }); expect(interpolateGlyph(o, B, { wght: 700 })).toBe(null);
  });
  it('are without a layer that the font does without', async () => {
    let p = bold(await font()); const own = p.glyphs[B].contours; p = E.setOutline(p, B, { contours: [...own, ...shift(own, 500)] }); p = setMasterGlyph(p, B, 'Bold', { contours: [...own, ...shift(own, 500)], advance: 700 });
    const glyphs = p.glyphs.slice(); glyphs[B] = { ...glyphs[B], meta: { ...glyphs[B].meta, layers: [{ id: 'i1', kind: 'ink', name: 'A', n: 1 }, { id: 'i2', kind: 'ink', name: 'B', n: 1, out: false }] } };
    expect(interpolateGlyph({ ...p, glyphs }, B, { wght: 550 }).contours).toHaveLength(1); expect(stayingGlyphs({ ...p, glyphs })).not.toContain(B);
  });
  it('show a letter that cannot change as the main master has it', async () => {
    const p = await font(); const q = setMasterGlyph(bold(p), A, 'Bold', { contours: p.glyphs[B].contours, advance: 700 });
    const html = (x) => renderToString(<AxisLine project={x} apply={() => {}} />).replace(/<!-- -->/g, ''); const word = html(q); expect(word).toContain('it stays as in Regular');
    const drawn = /<svg data-morph.*?<\/svg>/s.exec(word)[0]; const letters = /aria-label="(\w+) at this place"/.exec(word)[1]; expect(letters).toContain('A'); expect(drawn.match(/<path/g)).toHaveLength(letters.length);
  });
});

describe('kerning with a mark between the letters', () => {
  it('goes by the lookup it comes from, also in the styles between', async () => {
    const p = await font(); const sets = [[B], [V + 2]]; const vf = async (a, b) => { const bytes = compileProject(join([marked(p, a, sets), marked(p, b, sets)]).project); return [await gaps(bytes, { wght: 400 }), await gaps(bytes, { wght: 700 })]; };
    // one that looks past marks and one that does not
    expect(await vf([[-10, 8], [-30, 0]], [[-50, 8], [-100, 0]])).toEqual([[-40, -10, -10], [-150, -50, -50]]);
    // one that looks past some marks: those that are not in its set
    expect(await vf([[-10, 16, 0]], [[-50, 16, 0]])).toEqual([[-10, 0, -10], [-50, 0, -50]]);
  });
  it('is changed too when a pair is set in a font that looks past some marks', async () => {
    const p = marked(await font(), [[-60, 16, 0]], [[B], [V + 2]]); expect(ownKern(p)(A, V)[2]).toEqual({ flag: 16, markSet: 0 });
    expect(await gaps(compileProject(setKern(p, 'A', 'V', -20)))).toEqual([-20, 0, -20]);
  });
  it('is right in a font with an old table only', async () => {
    const p = marked(await font(), null); const old = (v) => ({ ...p, raw: { ...p.raw, kern: kernTable(A, V, v) } });
    expect(await gaps(compileProject(setKern(old(-100), 'A', 'V', -40)))).toEqual([-40, -40, -40]);
    expect(await gaps(compileProject(join([old(-100), old(-200)]).project), { wght: 700 })).toEqual([-200, -200, -200]);
  });
});

describe('a variable font that is drawn on', () => {
  /** Only the first two points of a glyph told, as font makers write it. */
  const sparse = (x) => { const w = new Writer(32); w.u16(1).u16(0); w.u16(0).u16(0x8000 | 0x2000).f2dot14(1); const at = w.pos; w.setU16(2, at); w.u8(2).u8(1).u8(0).u8(1); w.u8(1).i8(x[0]).i8(x[1]).u8(0x81); w.setU16(4, w.pos - at); return w.toBytes(); };
  const moves = (p, i) => { const g = p.glyphs[i]; let e = -1; const pts = g.contours.flat(); return expandGlyphVariations(g.vars, 1, [], pts.length + 4, pts, g.contours.map(c => (e += c.length)))[0].x.map(Math.round); };
  it('keeps what its other styles do with the points that were left alone', async () => {
    const start = join([await font(), await font()]).project; const glyphs = start.glyphs.slice(); glyphs[A] = { ...glyphs[A], vars: sparse([0, 100]) }; const p = { ...start, glyphs }; const was = moves(p, A);
    const next = p.glyphs[A].contours.map(c => c.map((q, i) => (i === 1 ? { ...q, x: q.x + 400 } : q)));
    expect(moves(E.setOutline(p, A, { contours: next }), A)).toEqual(was); expect(moves(onGlyph(p, A, g => setContoursOfLayer(g, layersOf(g).find(l => l.kind === 'ink').id, next)), A)).toEqual(was);
    const moved = E.setOutline(p, A, { contours: shift(p.glyphs[A].contours, 30) }); expect(moved.glyphs[A].vars).toBe(p.glyphs[A].vars); // (as a whole: nothing to tell)
    expect(readGvar(readSfnt(compileProject(p)).tables.get('gvar')).glyphs[A]).toBeTruthy(); expect(encodeGlyphVariations([])).toBe(null);
  });
});

describe('the styles of a variable font', () => {
  it('have each name once: the master that is called as a style elsewhere is the style of its own place', async () => {
    const p = addMaster(await font(), { name: 'Bold', location: { wght: 900 }, axis: WGHT }).project; const s = (name, wght) => ({ name, location: { wght } });
    const names = (styles) => variationInfo(buildFromMasters(setSource(p, { styles })).project).instances.map(i => `${i.name} ${i.location.wght}`);
    expect(names([s('Bold', 700), s('Black', 900)])).toEqual(['Regular 400', 'Black 900', 'Bold 700']); expect(names([s('Bold', 700)])).toEqual(['Regular 400', 'Bold 900']); expect(names([s('Medium', 500), s('Heavy', 900)])).toEqual(['Regular 400', 'Bold 900', 'Medium 500']);
  });
  it('call the places of an italic axis by name', async () => {
    const p = await font(); const { project } = join([p, p], { axes: [{ tag: 'ital', name: 'Italic', min: 0, default: 0, max: 1 }], locations: [{ ital: 0 }, { ital: 1 }], instances: [{ name: 'Regular', location: { ital: 0 } }, { name: 'Italic', location: { ital: 1 } }] });
    const stat = project.raw.STAT; const v = new DataView(stat.buffer, stat.byteOffset); const list = v.getUint32(14); const at = [0, 1].map(i => list + v.getUint16(list + i * 2));
    expect(at.map(q => getName(project.names, v.getUint16(q + 6)))).toEqual(['Roman', 'Italic']); expect(at.map(q => v.getUint16(q + 4))).toEqual([2, 0]);
  });
});
