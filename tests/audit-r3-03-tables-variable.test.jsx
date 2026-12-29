// Tables, projects and variable fonts: faults found by the third round of the deep audit.
import { describe, it, expect, beforeAll } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import * as opentype from 'opentype.js';
import { makeTestFontBuffer } from './fixture.js';
import { nastaliqFont } from './nastaliq-hand.js';
import { openProject, compileProject } from '../src/fontlab/engine/project.js';
import { Writer } from '../src/fontlab/engine/binary.js';
import { readSfnt, writeSfnt } from '../src/fontlab/engine/sfnt.js';
import { addMaster, buildFromMasters, removeMaster, setMasterGlyph } from '../src/fontlab/engine/masters.js';
import { buildVariable } from '../src/fontlab/engine/variable.js';
import { setKern } from '../src/fontlab/engine/kerning.js';
import { pairPosSubtables, writeGdef, writeLayout } from '../src/fontlab/engine/layoutMerge.js';
import { transformContours } from '../src/fontlab/engine/outline.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { followAll } from '../src/fontlab/engine/follow.js';
import { moveEnd, openTips } from '../src/fontlab/engine/nastaliq.js';
import { setCurs } from '../src/fontlab/engine/joins.js';
import { addPenMaster, masterFont, plainFont } from '../src/studio/masterTools.js';
import { createFont, METRIC_PRESETS } from '../src/fontlab/engine/newFont.js';
import { setSource } from '../src/fontlab/engine/source.js';
import { addPiece, strokePiece } from '../src/fontlab/engine/live.js';
import { brushById } from '../src/fontlab/engine/brushSet.js';
import { inkSpans } from '../src/fontlab/engine/stems.js';
import { setHeadline } from '../src/fontlab/engine/headStyle.js';
import { masterWithDesigns, useDesign as putDesign } from '../src/fontlab/engine/designs.js';
import { makeStyle, penFor } from '../src/fontlab/engine/family.js';
import { fitMade } from '../src/fontlab/engine/penWeight.js';
import { glyphMasterStatus } from '../src/fontlab/engine/masters.js';
import MastersPage from '../src/studio/MastersPage.jsx';
import { getHarfBuzz, layoutLine } from '../src/utils/hb.js';

const open = (b) => openProject(b, { parseCff: (x) => opentype.parse(x) });
const font = async () => { const p = await open(makeTestFontBuffer()); const { GSUB: _s, GPOS: _p, GDEF: _d, kern: _k, ...raw } = p.raw; return { ...p, raw }; };
const [A, V, B, F] = [2, 3, 4, 5]; const WGHT = { tag: 'wght', name: 'Weight', default: 400 };
const bold = (p, more = {}) => addMaster(p, { name: 'Bold', location: { wght: 700 }, axis: WGHT, ...more }).project;
const join = (list) => buildVariable(list, { axes: [{ ...WGHT, min: 400, max: 700 }], locations: [{ wght: 400 }, { wght: 700 }], defaultIndex: 0, instances: [{ name: 'Regular', location: { wght: 400 } }], family: 'Test Variable' }).project;
const kernGpos = (v) => writeLayout('GPOS', ['DFLT', 'latn'], [{ tag: 'kern', lookups: [0] }], [{ type: 2, flag: 8, markSet: null, subtables: pairPosSubtables(new Map([[A, [[V, v]]]])) }]);
let hb; beforeAll(async () => { hb = await getHarfBuzz(); });
const at = (bytes, text, coords, opts) => layoutLine(hb, bytes, text, { fontSize: 1000, ...(coords && { coords }), ...opts }).glyphs.map(g => [g.id, Math.round(g.x), Math.round(g.y)]);

describe('a font whose own tables are damaged', () => {
  /** The font as a file with a table cut in half. */
  const cut = (p, tag, bytes) => { const { tables, flavor } = readSfnt(compileProject(p)); tables.set(tag, bytes.slice(0, bytes.length >> 1)); return open(writeSfnt(tables, flavor)); };
  it('takes masters, gives them, and makes a variable font, without the table that no app can read', async () => {
    const good = await font(); const bad = await cut(good, 'GPOS', kernGpos(-80)); expect(bad.damagedTables).toEqual(['GPOS']);
    for (const [a, source] of [[bad, good], [good, bad], [bad, bad], [bad, null]]) {
      const p = setKern(bold(a, { source }), 'A', 'V', -50);
      expect(at(compileProject(buildFromMasters(p).project), 'AV', { wght: 700 })[1][1]).toBe(550); expect(at(compileProject(masterFont(p, 'Bold')), 'AV')[1][1]).toBe(550);
      if (source) expect(readSfnt(compileProject(join([a, source]))).tables.has('GPOS')).toBe(false);
    }
  });
  it('is written, kerned and drawn on when the classes of its glyphs are cut off', async () => {
    const p = await cut(await font(), 'GDEF', writeGdef({ glyphClasses: new Map([1, 2, 3, 4, 5, 6].map(g => [g, 1 + (g % 2) * 2])), markAttach: new Map(), markSets: [] })); expect(p.damagedTables).toEqual(['GDEF']);
    expect(at(compileProject(setKern(p, 'A', 'V', -50)), 'AV')[1][1]).toBe(550); expect((await open(compileProject(p, { forStorage: true }))).damagedTables).toBe(undefined);
  });
});

describe('forms that rules put in the place of letters', () => {
  const classKern = (v) => { const w = new Writer(); w.u16(2).u16(0).u16(4).u16(0).u16(0).u16(0).u16(1).u16(2).i16(0).i16(v); w.setU16(2, w.pos); w.u16(1).u16(1).u16(A); w.setU16(8, w.pos); w.u16(2).u16(0); w.setU16(10, w.pos); w.u16(2).u16(1).u16(V).u16(V).u16(1); return writeLayout('GPOS', ['DFLT', 'latn'], [{ tag: 'kern', lookups: [0] }], [{ type: 2, flag: 8, markSet: null, subtables: [w.toBytes()] }]); };
  const both = async (make) => { const p = await font(); const q = { ...p, glyphs: p.glyphs.map((g, i) => (i === F ? { ...g, name: 'acutecomb', unicodes: [0x301], advance: 0 } : i === B ? { ...g, name: 'A.alt', unicodes: [] } : g)), rules: [{ kind: 'cycle', feature: 'calt', sets: [['A', 'A.alt']], input: ['A'], output: '' }] }; return make(q); };
  it('kern and carry marks in every style of a variable font as the letters do', async () => {
    for (const kern of [kernGpos, classKern]) {
      const m = (v, y) => both(p => ({ ...p, raw: { ...p.raw, GPOS: kern(v) }, anchors: [{ id: 'top', name: 'top', kind: 'base', marks: { acutecomb: [100, 500] }, bases: { A: [300, y] } }] }));
      const p = bold(await m(-80, 700), { source: await m(-200, 900) }); const vf = compileProject(buildFromMasters(p).project); const one = compileProject(masterFont(p, 'Bold'));
      ['AV', 'AAV', 'A\u0301', 'AA\u0301'].forEach((t) => { expect(at(vf, t, { wght: 700 })).toEqual(at(one, t)); expect(at(vf, t, { wght: 400 })).toEqual(at(compileProject(p), t)); });
      expect(at(vf, 'AAV', { wght: 700 }).map(g => g.slice(0, 2))).toEqual([[A, 0], [B, 600], [V, 1000]]); expect(at(vf, 'AA\u0301', { wght: 550 })[2]).toEqual([F, 800, 300].map((x, i) => (i === 2 ? -x : x)));
    }
  });
});

describe('a letter of parts that takes the width of one of them', () => {
  it('no longer says so where the widths part in another master', async () => {
    const p = await font(); const flags = (q) => q.glyphs[B].components.map(c => c.flags & 0x0200); const parts = [{ glyph: A, dx: 0, dy: 0, a: 1, b: 0, c: 0, d: 1, flags: 0x0200 }];
    const made = (w) => ({ ...p, glyphs: p.glyphs.map((g, i) => (i === B ? { ...g, contours: [], components: parts, advance: w } : i === A ? { ...g, advance: 600 } : g)) });
    expect(flags(join([made(600), made(600)]))).toEqual([0x0200]); expect(flags(join([made(600), made(650)]))).toEqual([0]); // (what draws the outline and does not read HVAR takes that width: FreeType)
  });
});

describe('letters that join, in a font with masters', () => {
  it('go on joining in the font of a master when one of them was changed after it came', async () => {
    const p = await font(); const named = { ...p, glyphs: p.glyphs.map((g, i) => (i === A ? { ...g, unicodes: [0x628], name: 'uni0628' } : i === V ? { ...g, unicodes: [0x62A], name: 'uni062A' } : g)) };
    const ends = (q, by) => setCurs(setCurs(q, [A], { entry: [600, 100], exit: [0, by] }), [V], { entry: [600, 100], exit: [0, 0] }); const start = ends(named, 0); const m = bold(start, { source: ends(named, 20) });
    const step = (bytes, coords) => { const l = at(bytes, '\u0628\u062A', coords); return Math.abs(l[0][2] - l[1][2]); }; const now = setCurs(m, [A], { entry: [600, 100], exit: [0, -50] });
    expect(step(compileProject(m))).toBe(100); expect(step(compileProject(masterFont(m, 'Bold')))).toBe(80); expect(step(compileProject(now))).toBe(150);
    expect(step(compileProject(masterFont(now, 'Bold')))).toBe(130); expect([400, 700].map(wght => step(compileProject(buildFromMasters(now).project), { wght }))).toEqual([150, 130]);
  });
  it('of a Nastaliq have their forms before others in the other weights too', async () => {
    await loadPathOps(); let p = await nastaliqFont(); p = followAll(p, openTips(p).project); const gid = (n) => p.glyphs.findIndex(g => g.name === n); const re = gid('uni066E.re.init');
    const wider = { ...p, glyphs: p.glyphs.map((g, i) => (i === re ? { ...g, contours: transformContours(g.contours, [1, 0, 0, 1, 40, 0]), advance: g.advance + 40, meta: { ...g.meta, curs: { ...g.meta.curs, exit: [g.meta.curs.exit[0] + 40, g.meta.curs.exit[1]] } } } : g)) };
    const place = (bytes, t, coords) => at(bytes, t, coords).map(g => g.slice(1)); const plain = place(compileProject(p), '\u0628\u0631');
    const m = bold(p, { source: wider }); const vf = buildFromMasters(m).project; const bytes = compileProject(vf);
    ['\u0628\u0631', '\u066E\u0631', '\u062A\u0631'].forEach((t) => { expect(place(bytes, t, { wght: 400 })).toEqual(place(compileProject(p), t)); expect(place(bytes, t, { wght: 700 })).toEqual(place(compileProject(masterFont(m, 'Bold')), t)); });
    expect(place(bytes, '\u0628\u0631', { wght: 700 })).toEqual([plain[0], [plain[1][0] - 40, plain[1][1]]]); const near = vf.glyphs.find(g => g.name === 'uni0628.re.init'); expect(near.vars).toBeTruthy();
    // and go on so when a letter of the variable font is changed
    const other = vf.glyphs.findIndex(g => g.name === 'uni0627'); const more = followAll(vf, { ...vf, glyphs: vf.glyphs.map((g, i) => (i === other ? { ...g, advance: g.advance + 10, edited: true } : g)) }); ['\u0628\u0631', '\u0645\u062D\u0628\u062A'].forEach(t => [400, 700].forEach(wght => expect(place(compileProject(more), t, { wght })).toEqual(place(bytes, t, { wght }))));
    // a copy that was made wider by hand, and an end that is moved
    let c = bold(p); c = setMasterGlyph(c, re, 'Bold', { contours: p.glyphs[re].contours, advance: p.glyphs[re].advance + 90 }); c = followAll(c, moveEnd(c, re, 'exit', [10, 200])); const w = (b, coords) => layoutLine(hb, b, '\u0628\u0631', { fontSize: 1000, ...(coords && { coords }) }).width;
    const cv = compileProject(buildFromMasters(c).project); expect(w(cv, { wght: 700 }) - w(cv, { wght: 400 })).toBe(90); expect(place(cv, '\u0628\u0631', { wght: 400 })).toEqual(place(compileProject(c), '\u0628\u0631'));
  }, 60000);
});

describe('another weight of a font with a headline style or a design on', () => {
  const B9 = 'কখগঘচজতনপবমলশসহ'; const gid = (p, c) => p.glyphs.findIndex(g => g.unicodes.includes(c.codePointAt(0))); const status = (p) => [...new Set([...B9].map(c => glyphMasterStatus(p, gid(p, c)).Bold))];
  const pen = (pts, t = 0) => strokePiece({ line: pts.slice(1).flatMap((b, i) => Array.from({ length: 12 }, (_, j) => ({ x: pts[i][0] + ((b[0] - pts[i][0]) * j) / 12, y: pts[i][1] + ((b[1] - pts[i][1]) * j) / 12, t: t++ * 8 }))).concat({ x: pts.at(-1)[0], y: pts.at(-1)[1], t: t * 8 }), size: 80, brush: brushById('round') });
  /** Letters that hang from a headline, written with a round pen. */
  const written = async () => {
    await loadPathOps(); const p = await createFont({ family: 'Pen', upm: 1000, metrics: METRIC_PRESETS.bangla, cps: [...B9].map(c => c.codePointAt(0)), opentype, parseCff: b => opentype.parse(b) });
    return [...B9].reduce((acc, c, k) => { const i = gid(acc, c); const q = [[[0, 610], [500, 610]], [[380, 610], [380, 40]], [[380, 480], [120 + k * 12, 330], [380, 60 + k * 10]]].reduce((x, l) => addPiece(x, i, pen(l)), acc); return { ...q, glyphs: q.glyphs.map((g, n) => (n === i ? { ...g, advance: 500 } : g)) }; }, setSource(p, { settings: { ...(p.design?.settings || {}), headline: 650 } }));
  };
  const O = { name: 'Bold', location: { wght: 700 }, axis: WGHT }; const styled = (p, style) => followAll(p, setHeadline(p, { style, amount: style === 'plain' ? 0 : 60 }).project);
  const line = (p, name) => inkSpans((name ? p.glyphs[gid(p, 'ক')].meta.masters[name] : p.glyphs[gid(p, 'ক')]).contours, 'y', 14).map(s => s.map(Math.round));
  it('is made from the drawings, so that its letters fit', async () => {
    for (const style of ['double', 'weight']) {
      const h = styled(await written(), style); const plain = plainFont(h); expect(line(plain)).toHaveLength(1); const start = fitMade(plain, (await makeStyle(plain, { weight: 700, from: 400 }, {})).project, penFor(plain, 700, 400));
      const m = masterWithDesigns(h, q => addMaster(q, { ...O, source: start })).project; expect(status(m)).toEqual(['same']); expect(line(m, 'Bold')).toHaveLength(line(h).length); expect(status(styled(m, 'plain'))).toEqual(['same']);
    }
  }, 60000);
  it('written with a thicker pen has the style as the main one, at its height, and goes on following the strokes', async () => {
    const p = await written(); const plain = addPenMaster(p, O, 700, 400).project; const want = line(plain, 'Bold'); expect(want).toHaveLength(1);
    const m = addPenMaster(styled(p, 'double'), O, 700, 400).project; const [low, high] = line(m, 'Bold'); expect([low[0], high[1]]).toEqual(want[0]); expect(high[0] - low[1]).toBeGreaterThan(50); expect(line(styled(m, 'plain'), 'Bold')).toEqual(want);
    const more = (q) => followAll(q, addPiece(q, gid(q, 'ক'), pen([[200, 300], [240, 200], [260, 60]]))); const status1 = (q) => glyphMasterStatus(q, gid(q, 'ক')).Bold;
    for (const q of [m, styled(plain, 'double'), followAll(plain, putDesign(plain, 'slant', {}).project)]) { expect(status1(q)).toBe('same'); const n = more(q); expect(n.glyphs[gid(n, 'ক')].contours.length).toBeGreaterThan(q.glyphs[gid(q, 'ক')].contours.length); expect(status1(n)).toBe('same'); }
  }, 60000);
});

describe('the page Masters', () => {
  it('names the axis a new master goes on, also one the font has of its own', async () => {
    const p = addMaster(await font(), { name: 'Swash', location: { SWSH: 100 }, axis: { tag: 'SWSH', name: 'Swash', default: 0 } }).project;
    const html = renderToString(<MastersPage project={p} apply={() => {}} onOpenProject={() => {}} onShowGlyphs={() => {}} />); expect(html).toContain('<option value="SWSH" selected="">'); expect(html).toContain('<option value="wght">');
  });
  it('adds and removes a master of a font with very many glyphs without a stop', async () => {
    const p = await font(); const many = { ...p, glyphs: [...p.glyphs, ...Array.from({ length: 30000 }, (_, i) => ({ ...p.glyphs[A], name: `g${i}`, unicodes: [] }))] }; const t = performance.now();
    const m = bold(many, { source: many }); expect(m.glyphs[30007].meta.masters.Bold.contours).toHaveLength(1); const q = removeMaster(m, 'Bold'); expect(q.glyphs[30007].meta).toBe(undefined); expect(q.glyphs[1].meta).toBe(undefined); expect(performance.now() - t).toBeLessThan(2500); // (3 s and more for each when every glyph was written into a list of its own)
  });
});
