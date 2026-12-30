// All masters as UFOs with a .designspace: what is written is opened by the Studio's own reader as the same font.
import { beforeAll, describe, it, expect } from 'vitest';
import * as opentype from 'opentype.js';
import JSZip from 'jszip';
import { makeTestFontBuffer } from './fixture.js';
import { openProject } from '../src/fontlab/engine/project.js';
import { createFont } from '../src/fontlab/engine/newFont.js';
import { addGlyph } from '../src/fontlab/engine/edits.js';
import { setSource, sourceOf } from '../src/fontlab/engine/source.js';
import { addMaster, interpolateGlyph, masterAsProject, masterGlyph, mastersOf, setMasterGlyph } from '../src/fontlab/engine/masters.js';
import { kernFor, setKerning } from '../src/fontlab/engine/kerning.js';
import { chooseLicence } from '../src/fontlab/engine/licence.js';
import { readDesignspace } from '../src/fontlab/engine/glyphsFile.js';
import { buildDesignspaceZip, readUfo } from '../src/fontlab/labExport.js';
import { masterFont } from '../src/studio/masterTools.js';

const parseCff = (x) => opentype.parse(x); const deps = { createFont, opentype, parseCff };
const wide = (p, k) => ({ ...p, glyphs: p.glyphs.map(g => ({ ...g, advance: g.advance + 40 * k, contours: g.contours.map(c => c.map(q => ({ ...q, x: q.x > 250 ? q.x + 30 * k : q.x }))), components: g.components?.map(c => ({ ...c, dx: c.dx + 25 * k })) })) });
const at = (p, name) => p.glyphs.findIndex(g => g.name === name); const shape = (cs) => cs.map(c => c.map(q => [q.x, q.y, !!q.on])); let main; let zip; let back; let names;
beforeAll(async () => {
  let p = await openProject(makeTestFontBuffer(), { parseCff }); p = addGlyph(p, { name: 'AB', advance: 1200, components: [{ glyph: at(p, 'A'), dx: 0, dy: 0, a: 1, b: 0, c: 0, d: 1 }, { glyph: at(p, 'B'), dx: 600, dy: 0, a: 1, b: 0, c: 0, d: 1 }] });
  p = chooseLicence(setKerning(p, { 'A|V': -80, 'V|A': -60 }), 'ofl', { owner: 'A' });
  p = addMaster(p, { name: 'Black', location: { wght: 900 }, source: setKerning(wide(p, 4), { 'A|V': -140, 'V|A': -20 }), axis: { tag: 'wght', name: 'Weight', default: 400 } }).project;
  p = addMaster(p, { name: 'Wide & "loud"', location: { wght: 400, wdth: 125 }, source: wide(p, 2), axis: { tag: 'wdth', name: 'Width', default: 100 } }).project;
  p = addMaster(p, { name: 'Middle', location: { wght: 600 }, adjust: true }).project; const own = masterGlyph(p, at(p, 'B'), 'Middle');
  p = setMasterGlyph(p, at(p, 'B'), 'Middle', { contours: own.contours.map(c => c.map(q => ({ ...q, y: q.y > 100 ? q.y + 33 : q.y }))), advance: own.advance + 7 });
  main = setSource(p, { axes: mastersOf(p).axes.map(a => (a.tag === 'wght' ? { ...a, map: [[400, 400], [700, 600], [900, 900]] } : a)), styles: [{ name: 'Bold', location: { wght: 700, wdth: 100 } }] });
  const made = await buildDesignspaceZip(main, masterFont); zip = await JSZip.loadAsync(await made.blob.arrayBuffer()); names = Object.keys(zip.files).filter(n => !zip.files[n].dir);
  back = await readUfo([new File([await made.blob.arrayBuffer()], made.fileName)], deps);
}, 60000);

describe('Masters as UFOs with a designspace', () => {
  it('holds a UFO for each master, the designspace, and the licence', () => {
    expect(new Set(names.filter(n => /\.ufo\//.test(n)).map(n => n.split('/')[0])).size).toBe(3); expect(names.filter(n => /\.designspace$/.test(n))).toHaveLength(1); expect(names).toContain('OFL.txt');
  });
  it('says where everything sits, by the map of the axis', async () => {
    const ds = readDesignspace(await zip.file(/\.designspace$/)[0].async('string')); expect(ds.axes.map(a => [a.tag, a.name, a.min, a.default, a.max])).toEqual([['wght', 'Weight', 400, 400, 900], ['wdth', 'Width', 100, 100, 125]]); expect(ds.axes[0].map).toEqual([[400, 400], [700, 600], [900, 900]]);
    expect(ds.sources.map(s => [s.name, s.location.wght, s.location.wdth, s.layer, s.copiesInfo])).toEqual([['Regular', 400, 100, null, true], ['Black', 900, 100, null, false], ['Wide & "loud"', 400, 125, null, false], ['Middle', 600, 100, 'Middle', false]]);
    expect(ds.instances.find(i => i.name === 'Bold').location).toEqual({ wght: 600, wdth: 100 }); for (const s of ds.sources) expect(names.some(n => n.startsWith(`${s.filename}/`))).toBe(true);
  });
  it('opens again with the same masters, axes, maps and styles', () => {
    const a = mastersOf(main); const b = mastersOf(back.project); expect(b.mainName).toBe(a.mainName); expect(b.masters.map(m => [m.name, m.location.wght, m.location.wdth ?? 100, !!m.adjust])).toEqual([['Black', 900, 100, false], ['Wide & "loud"', 400, 125, false], ['Middle', 600, 100, true]]); expect(b.axes.map(x => x.map || null)).toEqual(a.axes.map(x => x.map || null));
    expect(b.axes.map(x => [x.tag, x.name, x.min, x.default, x.max])).toEqual(a.axes.map(x => [x.tag, x.name, x.min, x.default, x.max])); expect(sourceOf(back.project).styles).toContainEqual({ name: 'Bold', location: { wght: 700, wdth: 100 } });
  });
  it('has the same drawings in every master, parts and all', () => {
    const q = back.project; expect(q.glyphs.map(g => g.name)).toEqual(main.glyphs.map(g => g.name));
    main.glyphs.forEach((g, i) => { for (const n of ['Regular', 'Black', 'Wide & "loud"']) { const [x, y] = [masterAsProject(main, n).glyphs[i], masterAsProject(q, n).glyphs[i]]; expect([g.name, n, shape(y.contours), y.advance, (y.components || []).map(c => [c.glyph, c.dx, c.dy])]).toEqual([g.name, n, shape(x.contours), x.advance, (x.components || []).map(c => [c.glyph, c.dx, c.dy])]); } });
    expect(shape(masterGlyph(q, at(q, 'B'), 'Middle').contours)).toEqual(shape(masterGlyph(main, at(main, 'B'), 'Middle').contours)); expect(q.glyphs[at(q, 'A')].meta.masters.Middle).toBeUndefined();
  });
  it('has the same letters between the masters', () => {
    const q = back.project; for (const loc of [{ wght: 500 }, { wght: 700 }, { wght: 800, wdth: 110 }]) for (const n of ['A', 'B', 'AB', 'space']) { const [x, y] = [interpolateGlyph(main, at(main, n), loc), interpolateGlyph(q, at(q, n), loc)]; expect([n, loc, y && shape(y.contours), y?.advance]).toEqual([n, loc, x && shape(x.contours), x?.advance]); }
  });
  it('has the kerning of each master', () => {
    const k = (p, n) => { const f = masterAsProject(p, n, { layout: true }); return [kernFor(f, 'A', 'V').value, kernFor(f, 'V', 'A').value]; }; expect(k(main, 'Black')).toEqual([-140, -20]);
    for (const n of ['Regular', 'Black', 'Wide & "loud"']) expect([n, k(back.project, n)]).toEqual([n, k(main, n)]);
  });
  it('stays the same however often it goes out and in', async () => {
    const again = await buildDesignspaceZip(back.project, masterFont); const bytes = await again.blob.arrayBuffer(); const two = await readUfo([new File([bytes], again.fileName)], deps); const third = await buildDesignspaceZip(two.project, masterFont);
    const all = async (b) => { const z = await JSZip.loadAsync(b); return Promise.all(Object.keys(z.files).filter(n => !z.files[n].dir).sort().map(async n => [n, /\.(designspace|glif)$|(contents|kerning|groups|layercontents)\.plist$/.test(n) ? await z.file(n).async('string') : ''])); }; expect(await all(await third.blob.arrayBuffer())).toEqual(await all(bytes));
  });
  it('says so when there is one master only', async () => { await expect(buildDesignspaceZip(setSource(main, { masters: [] }), masterFont)).rejects.toThrow(/second master/); });
});
