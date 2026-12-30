// The ready scripts and sets of steps, each run on a real font: what it says it does is done, the font can still be built, and one Undo takes it back.
import fs from 'node:fs';
import * as opentype from 'opentype.js';
import { beforeAll, describe, expect, it } from 'vitest';
import { compileProject, inkBounds, openProject } from '../src/fontlab/engine/project.js';
import { clearGlyphs, renameGlyph } from '../src/fontlab/engine/edits.js';
import { actionById, runActionSet } from '../src/fontlab/engine/effects.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { runScript } from '../src/fontlab/engine/scriptApi.js';
import { sameProject } from '../src/fontlab/engine/equal.js';
import { mergeScriptResult } from '../src/studio/toolHelpers.js';
import { undoStep, withStep } from '../src/studio/useProjectDoc.js';
import { READY_SCRIPTS, READY_SETS } from '../src/studio/readyScripts.js';

const parseCff = (x) => opentype.parse(x); const at = (p, ch) => p.glyphs.findIndex(g => !g.removed && g.unicodes.includes(typeof ch === 'string' ? ch.codePointAt(0) : ch)); const width = (p, ch) => p.glyphs[at(p, ch)].advance;
let k; beforeAll(async () => { await loadPathOps(); const b = Buffer.from(JSON.parse(fs.readFileSync('fonts/kolmi/dist/Kolmi.gsx', 'utf8')).font, 'base64'); k = await openProject(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), { parseCff }); }, 60000);
/** Run one as the window does: a step of the history, taken back again. */
const run = async (name, p = k, selection = []) => {
  const s = READY_SCRIPTS.find(x => x.name === name); const r = runScript(p, s.code, { selection }); expect(r.error).toBeNull(); const d = withStep({ project: p, past: [], future: [] }, r.changed ? mergeScriptResult(p, r.project) : p, null, 'Script');
  if (r.changed) { expect(d.past).toHaveLength(1); expect(undoStep(d).project).toBe(p); const back = await openProject(compileProject(d.project), { parseCff }); expect(back.glyphs.length).toBe(d.project.glyphs.length); }
  return { ...r, project: d.project };
};
const without = (...chars) => clearGlyphs(k, chars.map(c => at(k, c)));

describe('Ready scripts', () => {
  it('there are ten, with names of their own, and five sets of steps', () => { expect(READY_SCRIPTS).toHaveLength(10); expect(READY_SETS).toHaveLength(5); expect(new Set([...READY_SCRIPTS, ...READY_SETS].map(x => x.name)).size).toBe(15); });
  it('digits of one width, in every script, in the middle of it', async () => {
    const { project: p } = await run('Digits of one width'); for (const row of ['0123456789', '০১২৩৪৫৬৭৮৯']) { expect(new Set([...row].map(c => width(p, c))).size).toBe(1); expect(width(p, row[0])).toBe(Math.max(...[...row].map(c => width(k, c)))); for (const c of row) { const b = inkBounds(p, at(p, c)); expect(Math.abs(b.xMin - (width(p, c) - b.xMax))).toBeLessThanOrEqual(2); } }
    expect(width(p, 'ক')).toBe(width(k, 'ক'));
  }, 60000);
  it('side bearings in steps of 5', async () => {
    const { project: p } = await run('Side bearings in steps of 5'); for (const c of 'AকHo') { const g = p.glyphs[at(p, c)]; const b = inkBounds(p, at(p, c)); expect([Math.abs(Math.round(b.xMin) % 5), Math.abs(Math.round(g.advance - b.xMax) % 5)]).toEqual([0, 0]); }
  }, 60000);
  it('raised figures, with their feature; what is drawn already stays', async () => {
    const p0 = without('²'); const { project: p } = await run('Raised figures ⁰–⁹ from the digits', p0); const b = inkBounds(p, at(p, '²')); const two = inkBounds(p, at(p, '2')); expect(b.yMax - b.yMin).toBeCloseTo((two.yMax - two.yMin) * 0.6, -1); expect(Math.abs(b.yMax - two.yMax)).toBeLessThan(5);
    expect(p.rules.some(r => r.feature === 'sups' && r.input[0] === p.glyphs[at(p, '2')].name)).toBe(true); expect(at(p, '⁷')).toBeGreaterThan(0); const one = at(k, '¹'); if (one > 0) expect(p.glyphs[one]).toBe(p0.glyphs[one]);
  }, 60000);
  it('dashes from the hyphen', async () => {
    const { project: p } = await run('Dashes – — − from the hyphen', without(...'–—−'.split('').filter(c => at(k, c) > 0))); const h = inkBounds(p, at(p, '-')); for (const c of '–—−') { const b = inkBounds(p, at(p, c)); expect([b.yMin, b.yMax]).toEqual([Math.round(h.yMin), Math.round(h.yMax)]); } expect(width(p, '—')).toBe(p.upm);
    expect((await run('Dashes – — − from the hyphen', p)).changed).toBe(false);
  }, 60000);
  it('closing brackets from the opening ones, filled the same way', async () => {
    const { project: p } = await run('Closing brackets from the opening ones', without(')', ']')); const area = (c) => c.reduce((s, q, i) => { const n = c[(i + 1) % c.length]; return s + q.x * n.y - n.x * q.y; }, 0); const [o, c] = ['(', ')'].map(x => p.glyphs[at(p, x)]); expect(c.advance).toBe(o.advance); expect(Math.sign(area(c.contours[0]))).toBe(Math.sign(area(o.contours[0])));
    const [a, b] = [inkBounds(p, at(p, '(')), inkBounds(p, at(p, ')'))]; expect(Math.abs(a.xMin - (c.advance - b.xMax))).toBeLessThanOrEqual(1);
  }, 60000);
  it('spaces of every width', async () => { const { project: p } = await run('Spaces of every width'); expect(width(p, 0x2003)).toBe(p.upm); expect(width(p, 0x2007)).toBe(width(p, '0')); expect(p.glyphs[at(p, 0x2009)].contours).toEqual([]); }, 60000);
  it('plain names for numbered glyphs, and no others', async () => { const i = at(k, 'ক'); const { project: p } = await run('Plain names for glyphs called glyph12', renameGlyph(k, i, 'glyph12')); expect(p.glyphs[i].name).toBe('uni0995'); expect(p.glyphs.filter((g, j) => g.name !== k.glyphs[j].name && j !== i)).toEqual([]); }, 60000);
  it('the three that only tell change nothing', async () => {
    const lacks = await run('What a text needs that the font lacks', without('ক')); expect(lacks.changed).toBe(false); const none = await run('What a text needs that the font lacks'); expect(none.output[0]).toBe('Not in the font: none'); const gone = without('ব'); expect((await run('What a text needs that the font lacks', gone)).output[0]).toContain('ব');
    const wide = await run('Accented letters not as wide as their letter'); expect(wide.changed).toBe(false); expect(wide.output.at(-1)).toMatch(/^\d+ letters$/); const table = await run('Spacing as a table', k, [at(k, 'A')]); expect(table.output).toHaveLength(2); expect(table.output[1].split('\t')[2]).toBe(String(width(k, 'A')));
  }, 60000);
});

describe('Ready sets of steps', () => {
  it.each(READY_SETS.map(s => [s.name, s]))('%s: known steps with settings they have, one step to undo, and a font that can be built', async (_, s) => {
    s.steps.forEach((st) => { const a = actionById(st.id); expect(a).toBeTruthy(); Object.keys(st.settings || {}).forEach(key => expect(a.settings.map(x => x.key)).toContain(key)); });
    const ids = [...'AoকমR'].map(c => at(k, c)); const res = runActionSet(k, s.steps, ids); expect([res.skipped || [], res.failed || []]).toEqual([[], []]); const d = withStep({ project: k, past: [], future: [] }, res.project, null, 'Actions'); expect(undoStep(d).project).toBe(k);
    ids.forEach(i => expect(res.project.glyphs[i].contours.length).toBeGreaterThan(0)); expect(res.project.glyphs.every((g, i) => ids.includes(i) || g === k.glyphs[i] || sameProject(g, k.glyphs[i]) || g.components?.length || g.meta?.conjunct)).toBe(true);
    if (s.name !== 'Tidy the outlines') expect(res.changed).toEqual(expect.arrayContaining(ids)); await openProject(compileProject(res.project), { parseCff });
  }, 60000);
});
