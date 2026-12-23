import fs from 'node:fs';
import { describe, it, expect, beforeAll } from 'vitest';
import * as opentype from 'opentype.js';
import { openProject, compileProject } from '../src/fontlab/engine/project.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { getHarfBuzz, layoutLine } from '../src/utils/hb.js';
import { exactBounds } from '../src/fontlab/engine/outline.js';
import { inkSpans } from '../src/fontlab/engine/stems.js';
import { headlineBand, makeSignWidths, setHeadline } from '../src/fontlab/engine/headline.js';
import { cycleRule, makeForms, makeWordForms } from '../src/fontlab/engine/variants.js';
import { cascade, checkJoins, fixJoins, justifyLine, makeKashida } from '../src/fontlab/engine/joins.js';
import { fixOvershoot, opticalCheck } from '../src/fontlab/engine/optical.js';
import { ORNAMENTS, addOrnaments } from '../src/fontlab/engine/ornaments.js';
import { AXES, addInkAxis } from '../src/fontlab/engine/inkAxis.js';
import { buildFromMasters, glyphMasterStatus } from '../src/fontlab/engine/masters.js';
import { addColorLayer, setLayerPaint } from '../src/fontlab/engine/color.js';
import { nibLadder, nuqtas, penAngleLines } from '../src/fontlab/engine/writingGuides.js';
import { renameGlyph } from '../src/fontlab/engine/edits.js';
import { applyFea, projectToFea, parseFea } from '../src/fontlab/engine/fea.js';
import { measureFeel, feltPress } from '../src/fontlab/engine/brushes.js';
import { traceImage } from '../src/fontlab/engine/imageTrace.js';

const parseCff = b => (opentype.default || opentype).parse(b);
const bytes = (p) => { const b = compileProject(p); return b.buffer ? b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) : b; };
let kolmi; let hb;
const shape = (p, text, opts = {}) => layoutLine(hb, bytes(p), text, { fontSize: p.upm, ...opts });
const names = (p, text) => shape(p, text).glyphs.map(g => p.glyphs[g.id].name);
const gidOf = (p, ch) => p.glyphs.findIndex(g => g.unicodes.includes(ch.codePointAt(0)));
beforeAll(async () => {
  await loadPathOps(); hb = await getHarfBuzz();
  const b = fs.readFileSync(new URL('../fonts/kolmi/dist/Kolmi-Regular.ttf', import.meta.url)); kolmi = await openProject(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), { parseCff });
});

describe('forms chosen while typing', () => {
  const few = (p, s) => [...s].map(c => gidOf(p, c));
  it('takes the forms of letters in turn, across vowel signs too, and keeps going after a rename', () => {
    const { project, made } = makeForms(kolmi, few(kolmi, 'abnকম'), { count: 2 });
    expect(made).toBe(10);
    expect(names(project, 'aaaa')).toEqual(['uni0061', 'uni0061.var1', 'uni0061.var2', 'uni0061']);
    expect(names(project, 'কাকা').filter(n => /0995/.test(n))).toEqual(['uni0995', 'uni0995.var1']);
    const q = renameGlyph(project, gidOf(project, 'a'), 'a');
    expect(cycleRule(q).sets.some(s => s[0] === 'a')).toBe(true);
    expect(names(q, 'aa')).toEqual(['a', 'uni0061.var1']);
  });
  it('draws the forms again, but not one changed by hand', () => {
    const { project } = makeForms(kolmi, few(kolmi, 'a'), { count: 2 }); const id = project.glyphs.findIndex(g => g.name === 'uni0061.var1');
    const hand = { ...project, glyphs: project.glyphs.map((g, i) => (i === id ? { ...g, contours: g.contours.map(c => c.map(q => ({ ...q, x: q.x + 9 }))) } : g)) };
    const r = makeForms(hand, few(hand, 'a'), { count: 2, amount: 90, again: true });
    expect(r.made).toBe(1); expect(r.project.glyphs[id].contours).toBe(hand.glyphs[id].contours);
  });
  it('knows where a word starts and ends', () => {
    const s = makeWordForms(kolmi, few(kolmi, 'an'), 'start').project; const e = makeWordForms(kolmi, few(kolmi, 'an'), 'end').project;
    expect(names(s, 'an na').join(' ')).toBe('uni0061.beg uni006E space uni006E.beg uni0061');
    expect(names(e, 'an na, a').join(' ')).toBe('uni0061 uni006E.end space uni006E uni0061.end uni002C space uni0061.end');
  });
  it('stay when feature code is edited', () => {
    const { project } = makeForms(kolmi, few(kolmi, 'a'), { count: 1 });
    const q = applyFea(project, parseFea(projectToFea(project), project));
    expect(cycleRule(q)).toBeTruthy();
  });
});

describe('headline and signs', () => {
  it('finds the headline and restyles it from the drawing each time', () => {
    const band = headlineBand(kolmi); expect(band).toMatchObject({ lo: 560, hi: 620 });
    const gid = gidOf(kolmi, 'ক'); const at = (p) => inkSpans(p.glyphs[gid].contours, 'y', 20).some(([a, b]) => a < 590 && b > 590);
    expect(at(kolmi)).toBe(true);
    const none = setHeadline(kolmi, { style: 'none', gids: [gid] }).project; expect(at(none)).toBe(false);
    const thick = setHeadline(none, { style: 'weight', amount: 150, gids: [gid] }).project; expect(at(thick)).toBe(true);
    expect(setHeadline(thick, { style: 'plain', gids: [gid] }).project.glyphs[gid].contours).toEqual(kolmi.glyphs[gid].contours);
  });
  it('picks a sign as wide as its letter', () => {
    const { project, signs, made } = makeSignWidths(kolmi); expect(signs).toContain('ি'); expect(made).toBeGreaterThan(1);
    const w = (t) => names(project, t).find(n => /^uni09BF/.test(n)); const reach = (n) => exactBounds(project.glyphs.find(g => g.name === n).contours).xMax;
    expect(reach(w('রি'))).toBeLessThan(reach(w('ক্ষি')) + 1); expect(new Set([w('রি'), w('ক্ষি'), w('মি')]).size).toBeGreaterThan(1);
  });
});

describe('joined writing', () => {
  const P = (x, y) => ({ x, y, on: true }); const bar = (y, h = 80, w = 500) => [[P(-5, y), P(-5, y + h), P(w / 2, y + h), P(w + 5, y + h), P(w + 5, y), P(w / 2, y)]];
  const font = () => {
    const p = { ...kolmi, rules: [], anchors: [], raw: {} }; const glyphs = [kolmi.glyphs[0]]; const rules = [];
    [['beh', 0x628, 0], ['seen', 0x633, 0], ['meem', 0x645, 60]].forEach(([n, cp, dy]) => { glyphs.push({ name: n, unicodes: [cp], advance: 500, contours: bar(0), components: [] }); ['init', 'medi', 'fina'].forEach((f) => { glyphs.push({ name: `${n}.${f}`, unicodes: [], advance: 500, contours: bar(f === 'medi' ? dy : 0), components: [] }); rules.push({ kind: 'sub', feature: f, input: [n], output: `${n}.${f}` }); }); });
    return { ...p, glyphs, rules, originalGlyphCount: glyphs.length };
  };
  it('finds the letter that joins too high, and bends it to the others', () => {
    const p = font(); const r = checkJoins(p, 'joined'); expect(r.usual.mid).toBeCloseTo(40, 3); expect(r.usual.thick).toBeCloseTo(80, 3);
    expect(r.rows.map(x => [p.glyphs[x.gid].name, x.kind, x.by])).toEqual([['meem.medi', 'height', 60], ['meem.medi', 'height', 60]]);
    const f = fixJoins(p, 'joined'); expect(checkJoins(f.project, 'joined').rows.filter(x => x.kind !== 'angle')).toEqual([]); // the angle stays the designer's
  });
  it('steps down with cursive attachment, the last letter on the line', () => {
    const { project, count } = cascade(font(), 40); expect(count).toBe(9);
    const l = shape(project, 'بسم'); const y = l.glyphs.map(g => Math.round(g.y ?? 0)); expect(new Set(y).size).toBe(3);
    const flat = shape(font(), 'بسم'); expect(Math.round(l.width)).toBe(Math.round(flat.width));
  });
  it('makes kashidas and lengthens a line by them', () => {
    const { project, made } = makeKashida(font()); expect(made).toBe(4);
    expect(names(project, 'بـــس')).toContain('uni0640.long3');
    const m = (s) => [...s].length * 10; const r = justifyLine('محمد سعيد', 120, m); expect(r.width).toBe(120); expect(r.text).toMatch(/سـ+ع/); expect(justifyLine('ادر', 90, m).text).toBe('ادر');
  });
});

describe('looking over, axes, ornaments, colour', () => {
  it('finds round letters that do not pass the line, and lets them', () => {
    const only = new Set([...'HEFTLIOCGSD'].map(c => gidOf(kolmi, c))); const P = (x, y) => ({ x, y, on: true }); const C = (x, y) => ({ x, y, on: false, cubic: true });
    const o = [P(0, 350), C(0, 550), C(120, 700), P(300, 700), C(480, 700), C(600, 550), P(600, 350), C(600, 150), C(480, 0), P(300, 0), C(120, 0), C(0, 150)]; const h = [P(0, 0), P(0, 700), P(400, 700), P(400, 0)]; const round = new Set([...'OCGS'].map(c => gidOf(kolmi, c)));
    const p = { ...kolmi, glyphs: kolmi.glyphs.map((g, i) => (only.has(i) ? { ...g, contours: [round.has(i) ? o : h] } : g)) };
    const rows = opticalCheck(p, { only, parts: ['shape'] }).rows.filter(x => x.kind === 'overshoot'); expect(rows).toHaveLength(8);
    const f = fixOvershoot(p, rows).project; expect(exactBounds(f.glyphs[[...round][0]].contours).yMax).toBeGreaterThan(705); expect(opticalCheck(f, { only, parts: ['shape'] }).rows.filter(x => x.kind === 'overshoot')).toEqual([]);
  });
  it('makes slider axes whose masters keep the points', () => {
    const some = { ...kolmi, glyphs: kolmi.glyphs.slice(0, 60) };
    let q = some; AXES.forEach((ax) => { q = addInkAxis(q, ax.id).project; });
    q.glyphs.forEach((g, i) => { if (i && g.contours.length) expect(Object.values(glyphMasterStatus(q, i))).toEqual(['same', 'same', 'same']); });
    expect(buildFromMasters(q).project.raw.fvar).toBeTruthy();
  });
  it('adds every ornament on its character', () => {
    const { project, made, gids } = addOrnaments(kolmi, ORNAMENTS.map(o => o.id)); expect(made).toBe(ORNAMENTS.length); gids.forEach(i => expect(project.glyphs[i].contours.length).toBeGreaterThan(0));
    expect(addOrnaments(project, ['rosette']).made).toBe(0);
  });
  it('writes gradients as COLR 1 with plain colours inside, and keeps them in a saved project', async () => {
    const gid = gidOf(kolmi, 'A'); let { project: p, name } = addColorLayer(kolmi, gid, { color: 0 }); p = setLayerPaint(p, gid, name, { type: 'linear', to: 2, angle: 90 }); p = setLayerPaint(addColorLayer(p, gid, { color: 1 }).project, gid, `${p.glyphs[gid].name}.layer2`, { type: 'radial', to: 3 });
    const font = await openProject(bytes(p), { parseCff }); const colr = font.raw.COLR; const v = new DataView(colr.buffer, colr.byteOffset, colr.byteLength);
    expect(v.getUint16(0)).toBe(1); expect(v.getUint16(2)).toBe(1); expect(v.getUint16(v.getUint32(4))).toBe(gid);
    const base = v.getUint32(14); expect(v.getUint32(base)).toBe(1); expect(v.getUint8(base + v.getUint32(base + 6))).toBe(1);
    const layers = v.getUint32(18); expect(v.getUint32(layers)).toBe(2); const kinds = [0, 1].map((k) => { const at = layers + v.getUint32(layers + 4 + k * 4); return [v.getUint8(at), v.getUint8(at + 6)]; }); expect(kinds).toEqual([[10, 4], [10, 6]]);
    const s = compileProject(p, { forStorage: true }); const back = await openProject(s.buffer ? s.buffer.slice(s.byteOffset, s.byteOffset + s.byteLength) : s, { parseCff }); expect(back.glyphs[gid].meta.paints[name]).toMatchObject({ type: 'linear', to: 2 }); expect(back.glyphs[gid].meta.colorLayers).toHaveLength(2);
  });
});

describe('the pen and the paper', () => {
  it('rules guides from the nib', () => {
    expect(penAngleLines({ x0: 0, y0: 0, x1: 400, y1: 400 }, 45, 80).length).toBeGreaterThan(4);
    expect(nibLadder(0, 80, 5, 2).map(q => q.y)).toEqual([0, 80, 160, 240, 320, -80, -160]);
    expect(nuqtas(0, 0, 80, 3, 45)).toHaveLength(3);
  });
  it('learns how a hand presses', () => {
    const f = measureFeel(Array.from({ length: 100 }, (_, i) => 0.1 + 0.4 * (i / 99))); expect(f.lo).toBeGreaterThan(0.09); expect(f.hi).toBeLessThan(0.51);
    expect(feltPress(0.3, f)).toBeCloseTo(0.5, 1); expect(feltPress(0.6, f)).toBe(1); expect(measureFeel([0.5, 0.5])).toBe(null);
  });
  it('keeps the rough edge of ink when asked, in fewer points than the pixels have', () => {
    const w = 200; const data = new Uint8ClampedArray(w * w * 4).fill(255); let edge = 0;
    for (let y = 40; y < 160; y++) { const a = 60 + Math.round(3 * Math.sin(y * 1.1) + 2 * Math.sin(y * 0.37)); const b = 140 + Math.round(3 * Math.sin(y * 0.9)); edge += 2; for (let x = a; x < b; x++) { const i = (y * w + x) * 4; data[i] = data[i + 1] = data[i + 2] = 0; } }
    const img = { data, width: w, height: w }; const n = (o) => traceImage(img, { smooth: 1.6, ...o }).flat().length;
    expect(n({ edge: true })).toBeGreaterThan(n({}) * 1.5); expect(n({ edge: true })).toBeLessThan(edge * 3);
  });
});
