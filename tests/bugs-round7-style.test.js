// Colour layers go with their shapes, built letters follow their parts in every master, and what a link or a
// variable font leaves alone (round 7, 6005–6016).
import fs from 'node:fs';
import { describe, it, expect, beforeAll } from 'vitest';
import * as opentype from 'opentype.js';
import { createFont, copyDrawingsFrom } from '../src/fontlab/engine/newFont.js';
import { openProject, inkBounds, resolveContours } from '../src/fontlab/engine/project.js';
import { asLines } from '../src/fontlab/engine/outline.js';
import { followAll } from '../src/fontlab/engine/follow.js';
import { duplicateGlyphs, setOutline, setSpacing } from '../src/fontlab/engine/edits.js';
import { buildLetters, setDot } from '../src/fontlab/engine/families.js';
import { makeJoiningForms, startForms } from '../src/fontlab/engine/joining.js';
import { placeMarks, scriptsWithMarks } from '../src/fontlab/engine/anchors.js';
import { addMaster, buildFromMasters, glyphMasterStatus, interpolateGlyph, masterAsProject, setMasterGlyph } from '../src/fontlab/engine/masters.js';
import { pushOut } from '../src/fontlab/engine/inkAxis.js';
import { makeStyle } from '../src/fontlab/engine/family.js';
import { splitIntoColorLayers } from '../src/fontlab/engine/color.js';
import { resolveMetrics } from '../src/fontlab/engine/metricsExpr.js';
import { setMeta } from '../src/fontlab/engine/source.js';
import { projectToUfo, ufoToProject } from '../src/fontlab/engine/ufo.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { readLayout } from '../src/fontlab/engine/layoutMerge.js';
import { withRules } from '../src/fontlab/engine/rules.js';
import { buildVariableLayout } from '../src/fontlab/engine/varLayout.js';
import { VariationModel } from '../src/fontlab/engine/variable.js';
import { masterFont, runInMasters, stayingGlyphs } from '../src/studio/masterTools.js';
import { editMaster } from '../src/studio/commands.js';

const parseCff = b => opentype.parse(b); const metrics = { ascender: 900, descender: -350, lineGap: 0, xHeight: 500, capHeight: 700 };
const cps = (s) => [...new Set([...s].map(c => c.codePointAt(0)))]; const box = (x0, y0, x1, y1) => [{ x: x0, y: y0, on: true }, { x: x0, y: y1, on: true }, { x: x1, y: y1, on: true }, { x: x1, y: y0, on: true }];
const at = (p, x) => p.glyphs.findIndex(g => !g.removed && (g.name === x || ([...x].length === 1 && g.unicodes.includes(x.codePointAt(0)))));
const step = (p, fn) => followAll(p, fn(p)); const start = (text) => createFont({ family: 'T', metrics, cps: cps(text), opentype, parseCff });
const draw = (p, x, contours, advance) => { const glyphs = p.glyphs.slice(); const i = at(p, x); glyphs[i] = { ...glyphs[i], contours, components: [], advance, edited: true }; return { ...p, glyphs }; };
const BOLD = { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', name: 'Weight', default: 400 } }; const ACUTE = '\u0301';
const added = (p) => step(p, q => addMaster(q, BOLD).project); const bold = (p) => masterAsProject(p, 'Bold'); const inBold = (p, fn) => step(p, q => editMaster(q, 'Bold', fn).project);
const withBold = (p, d = 14) => step(added(p), p => p.glyphs.reduce((q, g, i) => (g.removed || !g.contours?.length ? q : setMasterGlyph(q, i, 'Bold', { contours: pushOut(g.contours, () => d), advance: g.advance && g.advance + 2 * d })), p));
const places = (p, x) => { const g = p.glyphs[at(p, x)]; return [g.advance, ...g.components.flatMap(c => [c.dx, c.dy])]; };
const sides = (p, x) => { const b = inkBounds(p, at(p, x)); return [Math.round(b.xMin), Math.round(p.glyphs[at(p, x)].advance - b.xMax)]; };
let coloured; let latin; let arabic;
const COLOURED = ['i', 'j', '%', '?', '!', ':', '=', 'ড়', 'ঃ'];

beforeAll(async () => {
  await loadPathOps(); const b = fs.readFileSync('fonts/kolmi/dist/Kolmi-Regular.ttf'); const kolmi = await openProject(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), { parseCff });
  let c = await start('ij%?!:=\u09DC\u0983'); c = copyDrawingsFrom(c, kolmi).project; coloured = COLOURED.map(x => x.normalize('NFC')).filter(x => at(c, x) >= 0 && resolveContours(c, at(c, x)).length).reduce((q, x) => splitIntoColorLayers(q, at(q, x)).project, c);
  // (dots and strokes as other fonts have them)
  coloured = step(coloured, q => splitIntoColorLayers(draw(q, 'i', [box(60, 610, 150, 710), box(60, 0, 150, 520)], 210), at(q, 'i')).project);
  let p = await start(`aenáéà${ACUTE}\u0300`); p = draw(draw(copyDrawingsFrom(p, kolmi).project, ACUTE, [box(-40, 560, 30, 690)], 0), '\u0300', [box(-60, 570, 40, 680)], 0);
  p = step({ ...p, glyphs: p.glyphs.map(g => (/[áéà]/.test(String.fromCodePoint(g.unicodes[0] || 32)) ? { ...g, contours: [], components: [] } : g)) }, q => buildLetters(q, cps('áéà')).project); latin = step(p, q => placeMarks(q, scriptsWithMarks(q)).project);
  let a = await start('\u0628\u066E\u0627'); a = draw(draw(a, '\u066E', [box(60, 0, 520, 90), box(440, 0, 520, 300), box(60, 0, 140, 300)], 580), '\u0627', [box(60, 0, 140, 700)], 200);
  arabic = step(a, q => makeJoiningForms(q).project);
}, 60000);

describe('colour layers go with their shapes', () => {
  const inside = (lines, x, y) => { let w = 0; lines.forEach(c => c.forEach((a, i) => { const b = c[(i + 1) % c.length]; if ((a.y > y) !== (b.y > y) && x < a.x + ((y - a.y) * (b.x - a.x)) / (b.y - a.y)) w += b.y > a.y ? 1 : -1; })); return w !== 0; };
  const layersOf = (p, x) => p.glyphs[at(p, x)].meta.colorLayers.map(l => resolveContours(p, at(p, l.glyph)).map(asLines)); const lettersOf = (p) => p.glyphs.filter(g => g.meta?.colorLayers && !g.removed).map(g => g.name);
  const boxOf = (cs) => { const pts = cs.flat(); const [x, y] = ['x', 'y'].map(k => pts.map(q => q[k])); return [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)]; };
  /** The share of the points of a letter that have another colour than before; the letters are laid over each other. */
  const off = (p, n, q, m = n) => {
    const [a, b] = [resolveContours(p, at(p, n)).map(asLines), resolveContours(q, at(q, m)).map(asLines)]; const [A, B] = [boxOf(a), boxOf(b)]; const [la, lb] = [layersOf(p, n), layersOf(q, m)]; const colour = (l, x, y) => l.findLastIndex(cs => inside(cs, x, y)); let all = 0; let bad = 0;
    for (let i = 0; i < 24; i++) for (let j = 0; j < 24; j++) { const [u, v] = [(i + 0.47) / 24, (j + 0.47) / 24]; const [x, y, s, t] = [A[0] + (A[2] - A[0]) * u, A[1] + (A[3] - A[1]) * v, B[0] + (B[2] - B[0]) * u, B[1] + (B[3] - B[1]) * v]; if (!inside(a, x, y) || !inside(b, s, t)) continue; all++; if (colour(la, x, y) !== colour(lb, s, t)) bad++; }
    return bad / all;
  };
  const each = (q, what) => lettersOf(coloured).forEach(n => expect(off(coloured, n, q), `${what} ${n}`).toBeLessThan(0.03));
  it('in a Bold and a Light made on the Styles page (6011)', async () => { expect(lettersOf(coloured).length).toBeGreaterThan(5); for (const weight of [300, 700]) each((await makeStyle(coloured, { weight, italic: false })).project, weight); });
  it('after actions, on the letter alone or on its layers too (6013)', () => {
    const own = lettersOf(coloured).map(n => at(coloured, n)); const all = coloured.glyphs.flatMap((g, i) => (i && !g.removed ? [i] : []));
    [['overlaps', {}], ['weight', { amount: 12 }], ['round', { radius: 8 }]].forEach(([id, settings]) => [own, all].forEach((gids) => {
      const q = step(coloured, p => runInMasters(p, [{ id, settings }], gids).project); each(q, id);
      each(step(q, p => setSpacing(p, at(p, 'i'), { lsb: 90 })), `${id}, then moved`); // still followed
    }));
  });
  it('in copies, a UFO and the masters', async () => {
    const thick = (p, gids) => step(p, q => runInMasters(q, [{ id: 'weight', settings: { amount: 12 } }], gids).project); const names = lettersOf(coloured); const n0 = coloured.glyphs.length;
    const copies = thick(step(coloured, p => duplicateGlyphs(p, names.map(n => at(p, n)))), names.map((_, k) => n0 + k)); names.forEach((n, k) => expect(off(coloured, n, copies, copies.glyphs[n0 + k].name)).toBeLessThan(0.03));
    const enc = new TextEncoder(); const files = projectToUfo(coloured).files.map(f => [f.path, typeof f.data === 'string' ? enc.encode(f.data) : f.data]); const { project } = await ufoToProject(new Map(files), { createFont, opentype, parseCff });
    // another app gave the contours another order
    const mixed = { ...project, glyphs: project.glyphs.map(g => (g.meta?.colorLayers ? { ...g, contours: g.contours.slice().reverse() } : g)) }; each(thick(mixed, names.map(n => at(mixed, n))), 'ufo');
    const two = withBold(coloured); each(masterFont(two, 'Bold'), 'Bold'); each(masterFont(step(two, p => runInMasters(p, [{ id: 'overlaps', settings: {} }], names.map(n => at(p, n))).project), 'Bold'), 'Bold joined');
  });
  it('one retouched by hand takes a style as every glyph does, and stays as it is otherwise (6012)', async () => {
    const [dot] = coloured.glyphs[at(coloured, 'i')].meta.colorLayers.map(l => l.glyph); const p = step(coloured, q => setOutline(q, at(q, dot), { contours: [box(60, 650, 150, 750)] })); const { project: s } = await makeStyle(p, { weight: 700, italic: false });
    const b = inkBounds(s, at(s, dot)); expect(b.xMax - b.xMin).toBeGreaterThan(100); expect(off(p, 'i', s)).toBeLessThan(0.1);
    const q = step(p, z => runInMasters(z, [{ id: 'weight', settings: { amount: 12 } }], [at(z, 'i')]).project); expect(q.glyphs[at(q, dot)].contours).toBe(p.glyphs[at(p, dot)].contours);
  });
});

describe('letters built from parts', () => {
  it('keep sides set before the marks had the places of today (6009)', () => {
    const own = step(latin, p => setSpacing(p, at(p, 'á'), { lsb: 90, rsb: 100 })); const i = at(own, 'á'); const g = own.glyphs[i]; const { shift: _s, wider: _w, off: _o, ...built } = g.meta.built;
    const old = { ...own, glyphs: own.glyphs.map((x, k) => (k === i ? { ...g, components: g.components.map((c, n) => (n ? { ...c, dx: c.dx + 19, dy: c.dy - 22 } : c)), meta: { ...g.meta, built } } : x)) };
    const touched = step(old, p => setOutline(p, at(p, 'a'), { contours: p.glyphs[at(p, 'a')].contours.map((c, n) => (n ? c : [{ ...c[0], y: c[0].y + 1 }, ...c.slice(1)])) })); expect(sides(touched, 'á')).toEqual(sides(old, 'á')); expect(Math.abs(places(touched, 'á')[4] - places(old, 'á')[4])).toBeLessThan(2);
  });
  const wider = (m, by) => setSpacing(setOutline(m, at(m, 'a'), { contours: m.glyphs[at(m, 'a')].contours.map(c => c.map(q => ({ ...q, x: Math.round(q.x * by), y: Math.round(q.y * by) }))) }), at(m, 'a'), { advance: 700 });
  it('follow them in another master as in the main one, and only there (6014)', () => {
    const p = added(latin); const there = inBold(p, m => wider(m, 1.2)); const here = step(latin, m => wider(m, 1.2));
    ['á', 'à'].forEach((x) => { expect(places(bold(there), x)).toEqual(places(here, x)); expect(places(there, x)).toEqual(places(latin, x)); }); expect(places(bold(there), 'é')).toEqual(places(latin, 'é'));
    // Regular changed, with an a of its own in Bold: the letters built there stay with that
    const main = step(there, m => wider(m, 0.9)); expect(places(bold(main), 'á')).toEqual(places(bold(there), 'á'));
  });
  it('keep a mark moved by hand there', () => {
    const p = inBold(added(latin), m => { const glyphs = m.glyphs.slice(); const i = at(m, 'á'); glyphs[i] = { ...glyphs[i], components: glyphs[i].components.map((c, k) => (k ? { ...c, dx: c.dx + 25, dy: c.dy + 40 } : c)) }; return { ...m, glyphs }; });
    const [a, b] = [added(latin), p].map(q => places(bold(inBold(q, m => wider(m, 1.2))), 'á')); expect([b[3] - a[3], b[4] - a[4]]).toEqual([25, 40]);
  });
  it('stay whole in the variable font when their letter stays (6016)', () => {
    let p = withBold(latin); p = inBold(p, m => setOutline(m, at(m, 'a'), { contours: [box(20, 0, 600, 500)] })); const stay = stayingGlyphs(p); expect(stay).toContain(at(p, 'a')); expect(stay).toContain(at(p, 'á')); expect(stay).not.toContain(at(p, 'é'));
    const { project } = buildFromMasters(p); expect(project.glyphs[at(p, 'á')].vars).toBeNull(); expect(project.glyphs[at(p, 'é')].vars).not.toBeNull();
  });
  it('joining forms and dots are drawn in every master (6015)', () => {
    const letters = cps('\u066E'); const p = withBold(arabic, 20); const q = step(p, x => startForms(x, letters, { height: 40, thick: 70 }).project); const n = q.glyphs[at(q, '\u066E')].name;
    ['init', 'medi', 'fina'].forEach((f) => { const i = at(q, `${n}.${f}`); expect(q.glyphs[i].contours.length, f).toBeGreaterThan(0); expect(glyphMasterStatus(q, i).Bold, f).toBe('same'); const [r, b] = [inkBounds(q, i), inkBounds(bold(q), i)]; expect(b.yMax - b.yMin).toBeGreaterThan(r.yMax - r.yMin + 20); expect(interpolateGlyph(q, i, { wght: 550 })).not.toBeNull(); });
    const d = step(step(q, x => buildLetters(x, cps('\u0628')).project), x => setDot(x, { shape: 'round', size: 100 })); const k = at(d, d.glyphs[at(d, '\u0628')].meta.built.mark); expect(glyphMasterStatus(d, k).Bold).toBe('same'); expect(inkBounds(bold(d), k).yMax).toBeGreaterThan(inkBounds(d, k).yMax);
  });
});

describe('what stays as it is in another master', () => {
  it('a linked letter that is not drawn there (6005)', () => {
    const base = added(latin); const i = at(base, 'n'); const p = { ...base, glyphs: base.glyphs.map((g, k) => { if (k !== i) return g; const { masters: _m, ...meta } = g.meta || {}; return { ...g, meta }; }) }; expect(glyphMasterStatus(p, i).Bold).toBe('none');
    let q = step(p, x => resolveMetrics(setMeta(x, [i], { metrics: { l: x.glyphs[at(x, 'e')].name } }), { only: [i] }).project); q = inBold(q, m => setSpacing(m, at(m, 'e'), { lsb: 130 })); expect(glyphMasterStatus(q, i).Bold).toBe('none');
  });
  it('a mark lookup no feature lists keeps to those that call it (6007)', () => {
    const p = withBold(latin); const heavy = bold(p); const table = (q) => { const { GPOS } = withRules(q, { GSUB: null, GPOS: null, GDEF: null }); const b = GPOS.slice(); const v = new DataView(b.buffer); const fl = v.getUint16(6); for (let k = 0; k < v.getUint16(fl); k++) v.setUint16(fl + v.getUint16(fl + 6 + k * 6) + 2, 0); return b; };
    // (another place in Bold, whatever the letters do)
    const far = { ...heavy, anchors: heavy.anchors.map(c => ({ ...c, bases: Object.fromEntries(Object.entries(c.bases).map(([n, [x, y]]) => [n, [x + 30, y + 20]])) })) };
    const projects = [{ ...p, raw: { ...p.raw, GPOS: table(p) }, anchors: [] }, { ...heavy, raw: { ...heavy.raw, GPOS: table(far) }, anchors: [] }]; const was = readLayout(projects[0].raw.GPOS, 'GPOS');
    const { GPOS, report } = buildVariableLayout(projects, 0, new VariationModel([{}, { wght: 1 }], ['wght']), ['wght']); const now = readLayout(GPOS, 'GPOS'); expect(report.anchors).toBeGreaterThan(0); expect(now.lookups.map(l => l.type)).toEqual(was.lookups.map(l => l.type)); expect(now.features.every(f => !f.lookups.length)).toBe(true);
  });
});
