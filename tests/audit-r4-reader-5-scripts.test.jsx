// The ready scripts and sets read again on what Kolmi does not show: Arabic and Persian digits, marks without a width, a font with masters.
import React from 'react';
import { renderToString } from 'react-dom/server';
import * as opentype from 'opentype.js';
import { beforeAll, describe, expect, it } from 'vitest';
import { makeTestFontBuffer } from './fixture.js';
import { compileProject, openProject } from '../src/fontlab/engine/project.js';
import { putGlyph } from '../src/fontlab/engine/edits.js';
import { addMaster, glyphMasterStatus, masterGlyph } from '../src/fontlab/engine/masters.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { rect } from '../src/fontlab/engine/shapes.js';
import { runScript } from '../src/fontlab/engine/scriptApi.js';
import { runInMasters } from '../src/studio/masterTools.js';
import { READY_SCRIPTS, READY_SETS } from '../src/studio/readyScripts.js';
import ScriptDialog from '../src/studio/ScriptDialog.jsx';

const parseCff = (b) => opentype.parse(b); let p; const at = (q, c) => q.glyphs.findIndex(g => !g.removed && g.unicodes.includes(typeof c === 'string' ? c.codePointAt(0) : c));
const run = (q, name) => { const r = runScript(q, READY_SCRIPTS.find(s => s.name === name).code); expect(r.error).toBeNull(); return r; };
const glyph = (q, chars, advance, contours = [rect(33, 0, 300, 500)]) => putGlyph(q, { unicodes: [...chars].map(c => c.codePointAt(0)), advance, contours }).project;
beforeAll(async () => { await loadPathOps(); p = await openProject(makeTestFontBuffer(), { parseCff }); });

describe('Ready scripts on other fonts', () => {
  it('Arabic and Persian digits that share their drawings get one width, also where some have their own', () => {
    let q = p; [...'٠١٢٣٧٨٩'].forEach((c) => { q = glyph(q, c + String.fromCodePoint(c.codePointAt(0) + 0x90), 500); }); [...'٤٥٦'].forEach((c) => { q = glyph(q, c, 510); }); [...'۴۵۶'].forEach((c) => { q = glyph(q, c, 640); });
    const { project: r } = run(q, 'Digits of one width'); for (const row of ['٠١٢٣٤٥٦٧٨٩', '۰۱۲۳۴۵۶۷۸۹']) expect(new Set([...row].map(c => r.glyphs[at(r, c)].advance))).toEqual(new Set([640]));
  });
  it('side bearings in steps leave marks without a width without one, where they are', () => {
    const mark = [rect(-303, 600, -101, 700)]; const q = glyph(glyph(p, '\u064E', 0, mark), 'ب', 512); const { project: r } = run(q, 'Side bearings in steps of 5'); expect(r.glyphs[at(r, 0x64E)]).toBe(q.glyphs[at(q, 0x64E)]); expect(runScript(r, "const g = font.glyph('ب'); print(g.lsb, g.rsb)").output).toEqual(['35 210']);
  });
  it('a text is not said to lack a sign that its letter has in it, nor a joiner', () => {
    const base = READY_SCRIPTS.find(s => s.name === 'What a text needs that the font lacks').code; const said = (q, text) => { const r = runScript(q, base.replace(/`[^`]*`/, JSON.stringify(text))); expect(r.error).toBeNull(); return r.output[0]; };
    const q = glyph(glyph(p, '\u09DF', 500), 'ত', 500); expect(said(q, '\u09DFত\u200C')).toBe('Not in the font: none'); expect(said(q, 'ক\u09BC')).toMatch(/ক .$/u);
  });
  it('the window says that a script changes one master', () => {
    const m = addMaster(p, { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', default: 400 } }).project; const html = (q) => renderToString(<ScriptDialog project={q} apply={() => {}} onClose={() => {}} />); expect(html(m)).toContain('a script changes'); expect(html(p)).not.toContain('other masters');
  });
});
describe('Ready sets on a font with masters', () => {
  it.each(READY_SETS.map(s => [s.name, s]))('%s: every letter still fits its masters, or is told', (_, s) => {
    const m = addMaster(p, { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', default: 400 } }).project; const ids = [...'AB'].map(c => at(m, c)); const res = runInMasters(m, s.steps, ids); expect(res.failed).toEqual([]);
    ids.forEach(i => { expect(res.lost.includes(i) || glyphMasterStatus(res.project, i).Bold !== 'differs').toBe(true); expect(masterGlyph(res.project, i, 'Bold').contours.length).toBeGreaterThan(0); }); compileProject(res.project);
  });
});
