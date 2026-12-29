import { describe, it, expect } from 'vitest';
import * as opentype from 'opentype.js';
import { makeTestFontBuffer } from './fixture.js';
import { openProject, compileProject } from '../src/fontlab/engine/project.js';
import { readSfnt } from '../src/fontlab/engine/sfnt.js';
import { addMaster, mastersOf, masterGlyph, setMasterGlyph, interpolateGlyph, glyphMasterStatus, carryEdit, removeMaster, buildFromMasters, masterAsProject, matchMasterGlyph } from '../src/fontlab/engine/masters.js';

const open = (buf) => openProject(buf, { parseCff: (b) => opentype.parse(b) });
const gidOf = (p, n) => p.glyphs.findIndex(g => g.name === n);
const shift = (cs, dx) => cs.map(c => c.map(p => ({ ...p, x: p.x + dx })));

describe('masters in one project', () => {
  it('adds a master, interpolates between them and builds a variable font', async () => {
    let p = await open(makeTestFontBuffer());
    const res = addMaster(p, { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', default: 400 } });
    p = res.project;
    expect(mastersOf(p).axes).toEqual([{ tag: 'wght', name: 'Weight', min: 400, default: 400, max: 700 }]);
    const B = gidOf(p, 'B');
    const base = p.glyphs[B];
    p = setMasterGlyph(p, B, 'Bold', { contours: shift(base.contours, 100), advance: base.advance + 200 });
    expect(glyphMasterStatus(p, B)).toEqual({ Bold: 'same' });
    const mid = interpolateGlyph(p, B, { wght: 550 });
    expect(mid.contours[0][0].x).toBe(base.contours[0][0].x + 50);
    expect(mid.advance).toBe(base.advance + 100);
    expect(interpolateGlyph(p, B, { wght: 700 }).advance).toBe(base.advance + 200);

    const { project } = buildFromMasters(p, { family: 'Test' });
    const t = readSfnt(compileProject(project)).tables;
    expect(t.has('fvar')).toBe(true);
    expect(t.has('gvar')).toBe(true);
    expect(masterAsProject(p, 'Bold').glyphs[B].advance).toBe(base.advance + 200);
  });

  it('keeps masters when saved, carries edits, and removes a master', async () => {
    let p = (await open(makeTestFontBuffer()));
    p = addMaster(p, { name: 'Light', location: { wght: 200 }, axis: { tag: 'wght', default: 400 } }).project;
    const A = gidOf(p, 'A');
    const q = await open(compileProject(p, { forStorage: true }));
    expect(mastersOf(q).masters).toEqual([{ name: 'Light', location: { wght: 200 } }]);
    expect(masterGlyph(q, A, 'Light').own).toBe(true);

    const before = p.glyphs[A].contours;
    const after = before.map((c, ci) => c.map((pt, pi) => (ci === 0 && pi === 0 ? { ...pt, x: pt.x + 7 } : pt)));
    const carried = carryEdit(before, after, masterGlyph(p, A, 'Light').contours);
    expect(carried[0][0].x).toBe(before[0][0].x + 7);
    expect(carryEdit(before, before, before)).toBe(null);

    // a master drawn the other way round would turn over on the way: Match puts it right
    p = setMasterGlyph(p, A, 'Light', { contours: before.map(c => [...c].reverse()), advance: 600 });
    expect(glyphMasterStatus(p, A).Light).toBe('differs');
    const met = matchMasterGlyph(p, A, 'Light'); expect(met.ok).toBe(true); p = met.project; expect(glyphMasterStatus(p, A).Light).toBe('same');
    p = removeMaster(p, 'Light');
    expect(mastersOf(p).masters).toEqual([]);
    expect(p.glyphs[A].meta?.masters).toBeUndefined();
    expect(matchMasterGlyph(p, A, 'Light').ok).toBe(false);
  });

  it('refuses a second master at the same place', async () => {
    let p = await open(makeTestFontBuffer());
    p = addMaster(p, { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', default: 400 } }).project;
    expect(() => addMaster(p, { name: 'Bold 2', location: { wght: 700 } })).toThrow(/already/);
    expect(() => addMaster(p, { name: 'Same', location: { wght: 400 } })).toThrow(/somewhere else/);
  });
});
