// What changed since the last export: the note the project keeps of a file that was made, what is told from it, and the words for the font log.
import fs from 'node:fs';
import React from 'react';
import { renderToString } from 'react-dom/server';
import * as opentype from 'opentype.js';
import { beforeAll, describe, expect, it } from 'vitest';
import { makeTestFontBuffer } from './fixture.js';
import { compileProject, openProject } from '../src/fontlab/engine/project.js';
import { addGlyph, clearGlyphs, setNames, setOutline, setSpacing } from '../src/fontlab/engine/edits.js';
import { addMaster, masterGlyph, setMasterGlyph } from '../src/fontlab/engine/masters.js';
import { setKern, setKerning } from '../src/fontlab/engine/kerning.js';
import { setMeta, setSource, sourceOf } from '../src/fontlab/engine/source.js';
import { inOneGo } from '../src/fontlab/engine/pieces.js';
import { compareFonts } from '../src/fontlab/engine/fontVersions.js';
import { exportNote, keepExportNote, lastExport, sinceExport, withExportNote } from '../src/fontlab/engine/sinceExport.js';
import { changeGroups, changeLine, logEntry, withLogEntry } from '../src/studio/exportWords.js';
import { withStep, undoStep } from '../src/studio/useProjectDoc.js';
import { SinceExport } from '../src/studio/SinceExport.jsx';

const parseCff = (b) => opentype.parse(b); const open = (b) => openProject(b, { parseCff }); const at = (p, n) => p.glyphs.findIndex(g => g.name === n);
const AT = new Date(2026, 11, 30, 9, 0).getTime();
const noted = (p) => withExportNote(p, inOneGo(exportNote(p, { file: 'Test.ttf', at: AT }))); const since = (p) => inOneGo(sinceExport(p, lastExport(p)));
const taller = (p, n) => setOutline(p, at(p, n), { contours: p.glyphs[at(p, n)].contours.map(c => c.map(q => ({ ...q, y: q.y > 300 ? q.y + 20 : q.y }))) });
let p; beforeAll(async () => { p = noted(await open(makeTestFontBuffer())); });

describe('What changed since the last export', () => {
  it('says nothing changed when nothing did, also after the project was saved and opened again', async () => {
    expect(since(p)).toEqual({ letters: [], other: [] });
    const back = await open(compileProject(p, { forStorage: true })); expect(lastExport(back)).toEqual(lastExport(p)); expect(since(back)).toEqual({ letters: [], other: [] });
  });
  it('names the letters, the kerning by its first letter, the features and the numbers of the line', () => {
    let q = setSpacing(taller(p, 'A'), at(p, 'B'), { advance: 700 }); q = addGlyph(q, { name: 'empty', unicodes: [0x44], advance: 500 }); q = clearGlyphs(q, [at(q, 'V')]);
    q = setNames(setKern(q, 'A', 'B', -33), { 9: 'Somebody' }); const was = q.hhea.ascender; q = { ...q, hhea: { ...q.hhea, ascender: was + 50 }, rules: [...(q.rules || []), { kind: 'sub', feature: 'liga', input: ['A', 'B'], output: 'i' }] };
    const d = since(q); const of = (n) => d.letters.find(l => l.name === n);
    expect(of('A')).toMatchObject({ kind: 'changed', what: ['drawing'] }); expect(of('B').what).toContain('width'); expect(of('V')).toMatchObject({ kind: 'gone', now: null });
    expect(of('empty')).toBeUndefined(); // (nobody drew it: it is in no file)
    const part = (n) => d.other.find(o => o.part === n)?.what; expect(part('Kerning')).toEqual(['A']); expect(part('Features')).toEqual(['liga']); expect(part('Line spacing')).toContain(`ascender ${was} → ${was + 50}`); expect(part('Names and licence')).toEqual([]); expect(part('Marks')).toBeUndefined();
  });
  it('counts a letter as added once it is drawn, and as taken out when it is left out of downloads', () => {
    const q = setMeta(taller(addGlyph(p, { name: 'fresh', unicodes: [0x44], advance: 500, contours: p.glyphs[at(p, 'A')].contours }), 'fresh'), [at(p, 'B')], { noExport: true }); const d = since(q);
    expect(d.letters).toEqual(expect.arrayContaining([expect.objectContaining({ name: 'fresh', kind: 'new' }), expect.objectContaining({ name: 'B', kind: 'gone' })])); expect(d.letters).toHaveLength(2);
  });
  it('sees a drawing that changed in another master only', () => {
    const m = noted(addMaster(p, { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', default: 400 } }).project); expect(since(m)).toEqual({ letters: [], other: [] }); const own = masterGlyph(m, at(m, 'A'), 'Bold');
    const n = setMasterGlyph(m, at(m, 'A'), 'Bold', { contours: own.contours.map(c => c.map(q => ({ ...q, x: q.x + 9 }))), advance: own.advance }); expect(since(n).letters).toEqual([expect.objectContaining({ name: 'A', what: ['in Bold'] })]);
  });
  it('sees kerning of three letters and lookups of feature code, and so do kept versions of the font', () => {
    const q = setSource(p, { kernIn: { 'A|B|V': [-10, 0] }, lookups: [{ name: 'x', table: 'GSUB', uses: [{ feature: 'calt' }], items: [] }] });
    expect(since(q).other).toEqual([{ part: 'Kerning', what: ['A'] }, { part: 'Features', what: [''] }]); expect(inOneGo(compareFonts(q, p)).other).toEqual(['Kerning', 'Features']);
  });
  it('knows a kerning group by the name people read', () => {
    const q = setKerning(setSource(p, { groups: { '@kern1.round': ['A', 'B'] } }), { '@kern1.round|V': -20 }); expect(since(q).other).toEqual([{ part: 'Kerning', what: ['round'] }]);
  });
  it('is no step of its own, stays when a step is undone, and when an older state is put back', () => {
    const plain = withExportNote(p, null); let d = { project: plain, past: [], future: [] }; d = withStep(d, taller(plain, 'A'), null, 'Drew');
    const note = lastExport(p); const put = (x) => withExportNote(x, note); d = withStep(d, put(d.project), put, 'Exported', { record: false }); expect(d.past).toHaveLength(1);
    d = undoStep(d); expect(lastExport(d.project)).toBe(note); expect(lastExport(keepExportNote(d.project, plain))).toBe(note); expect(lastExport(keepExportNote(plain, p))).toBeNull();
  });
  it('stays small beside the font, with a real Bengali one', async () => {
    const b = Buffer.from(JSON.parse(fs.readFileSync('fonts/kolmi/dist/Kolmi.gsx', 'utf8')).font, 'base64'); const k = noted(await open(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)));
    expect(since(k)).toEqual({ letters: [], other: [] }); expect(JSON.stringify(lastExport(k)).length).toBeLessThan(b.length * 0.1); // (18 KB beside 230)
    const ka = k.glyphs.findIndex(g => g.unicodes.includes(0x995)); const q = setSpacing(k, ka, { advance: k.glyphs[ka].advance + 30 }); expect(changeGroups(q, since(q)).find(g => g.id === 'width').list).toContain('ক');
  }, 60000);
});

describe('The words', () => {
  it('stand in one line, and on top of the font log with the version and the day', () => {
    const q = setKern(taller(p, 'A'), 'A', 'B', -33); const groups = changeGroups(q, since(q)); expect(changeLine(groups)).toBe('1 glyph drawn otherwise, kerning');
    const entry = logEntry(q, groups, AT); expect(entry).toMatch(/2026-12-30\n- Drawn otherwise: A\n- Kerning: A$/);
    expect(sourceOf(withLogEntry(setSource(q, { fontlog: 'Older\n' }), entry)).fontlog).toBe(`${entry}\n\nOlder\n`);
  });
  it('call a letter that is gone by its character', () => {
    const groups = changeGroups(p, { letters: ['uni0988', 'V', 'uni0988.half'].map(name => ({ name, kind: 'gone', now: null, what: [] })), other: [] }); expect(groups[0].list).toEqual(['ঈ', 'V', 'ঈ as a half form']); expect(changeLine(groups)).toBe('3 glyphs taken out');
  });
  it('are in the window, and nothing is there for a font never exported', () => {
    const draw = (x) => renderToString(<SinceExport project={x} apply={() => true} whole />).replace(/<!-- -->/g, ''); expect(draw(withExportNote(p, null))).toBe('');
    expect(draw(p)).toContain('Nothing has changed since Test.ttf'); expect(draw(taller(p, 'A'))).toContain('Drawn otherwise'); expect(draw(taller(p, 'A'))).toContain('Write this in the font log');
  });
});
