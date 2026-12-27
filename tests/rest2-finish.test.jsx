// The finish pass, ink traps, the teeth of sin, weight on the wrong side, a tidy hand, adjustment masters and one stroke in one weight.
import { describe, it, expect, beforeAll } from 'vitest';
import fs from 'node:fs';
import React from 'react';
import { renderToString } from 'react-dom/server';
import * as opentype from 'opentype.js';
import { createFont, METRIC_PRESETS } from '../src/fontlab/engine/newFont.js';
import { setOutline, addGlyph, setSpacing } from '../src/fontlab/engine/edits.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { exactBounds } from '../src/fontlab/engine/outline.js';
import { inkSpans } from '../src/fontlab/engine/stems.js';
import { inkArea } from '../src/fontlab/engine/designOps.js';
import { DESIGN_BY_ID, DESIGNS } from '../src/fontlab/engine/designs.js';
import { clots, finish, notches, shrinkKnots, stepTeeth, teethOf, thinHeadline } from '../src/fontlab/engine/finishOps.js';
import { opticalCheck } from '../src/fontlab/engine/optical.js';
import { tidyHand, unevenness } from '../src/fontlab/engine/tidyHand.js';
import { wallOf } from '../src/fontlab/engine/lineUp.js';
import { addMaster, buildFromMasters, interpolateGlyph, masterAsProject, masterProjects, mastersOf, sameShape, setMasterGlyph } from '../src/fontlab/engine/masters.js';
import { growPoints, strokeGroups, strokesThere, tuneStroke } from '../src/fontlab/engine/strokeTune.js';
import { compileProject, openProject, resolveContours } from '../src/fontlab/engine/project.js';
import { headlineBand, headlineIn } from '../src/fontlab/engine/headline.js';
import { fontStems } from '../src/fontlab/engine/family.js';
import { editMaster } from '../src/studio/commands.js';
import AxisLine from '../src/studio/AxisLine.jsx';
import TidyWord from '../src/studio/TidyWord.jsx';

const P = (pts) => pts.map(([x, y]) => ({ x, y, on: true })); const box = (x0, y0, x1, y1) => P([[x0, y0], [x0, y1], [x1, y1], [x1, y0]]);
const at = (p, ch) => p.glyphs.findIndex(g => g.unicodes.includes(ch.codePointAt(0)));
const make = (chars, metrics = METRIC_PRESETS.latin) => createFont({ family: 'Finish', upm: 1000, metrics, cps: [...chars].map(c => c.codePointAt(0)), opentype, parseCff: (b) => opentype.parse(b) });
const put = (p, ch, cs) => { const i = at(p, ch); return setSpacing(setOutline(p, i, { contours: cs, components: [] }), i, { lsb: 50, rsb: 50 }); };
beforeAll(() => loadPathOps());
const T = [box(0, 420, 500, 500), box(210, 0, 290, 460)];

describe('ink traps and lighter joins', () => {
  it('two notches in the crotches of a T, none elsewhere, and never through the stroke', () => {
    const cut = notches(T, { depth: 30, width: 20 }); expect(exactBounds(cut)).toMatchObject({ xMin: 0, xMax: 500, yMin: 0, yMax: 500 }); expect(cut).toHaveLength(1); expect(inkArea(cut)).toBeLessThan(inkArea([...T]) ); const deep = notches(T, { depth: 400, width: 20 }); expect(inkSpans(deep, 'x', 440).length).toBeGreaterThan(0); expect(deep).toHaveLength(1);
    expect(notches([box(0, 0, 80, 500)], { depth: 30 })).toEqual([box(0, 0, 80, 500)]);
  });
  it('a soft one takes less and is curved', () => { const soft = notches(T, { depth: 12, width: 80, soft: true }); expect(soft.flat().some(q => !q.on)).toBe(true); expect(inkArea(soft)).toBeGreaterThan(inkArea(notches(T, { depth: 12, width: 0 })) * 0.9); });
  it('is a design for every script, the fourteenth', () => { expect(DESIGN_BY_ID.traps.group).toBe('all'); expect(DESIGNS.filter(d => d.group === 'all').map(d => d.id)).toEqual(expect.arrayContaining(['ends', 'corners', 'contrast', 'pen', 'slant', 'width', 'round', 'dots', 'traps', 'wear', 'inline', 'hollow', 'shadow', 'stencil'])); });
});

describe('the finish pass', () => {
  const ring = (cx, cy, R, n = 24) => P(Array.from({ length: n }, (_, i) => [cx + R * Math.cos((-i * 2 * Math.PI) / n), cy + R * Math.sin((-i * 2 * Math.PI) / n)]));
  const knot = [box(200, 0, 270, 600), ring(235, 60, 75)];
  it('a knot is found and gets smaller, the stem far from it stays', () => { expect(clots(knot).length).toBe(1); const s = shrinkKnots(knot, { amount: 20 }); const w = (cs, y) => { const [[a, b]] = inkSpans(cs, 'x', y); return b - a; }; expect(w(s, 60)).toBeLessThan(w(knot, 60) - 15); expect(w(s, 450)).toBeCloseTo(70, 0); expect(shrinkKnots([box(0, 0, 80, 500)], { amount: 20 })).toEqual([box(0, 0, 80, 500)]); });
  it('the headline is thinned alike in every letter, from below', () => {
    const band = { lo: 600, hi: 660, thick: 60 }; const KA = [box(0, 600, 500, 660), box(300, 0, 360, 660)]; const BA = [box(0, 600, 420, 660), box(100, 0, 160, 660), box(100, 100, 300, 160)]; const thin = (cs) => inkSpans(thinHeadline(cs, band, true, { amount: 20 }), 'y', 10)[0]; expect(thin(KA)).toEqual([612, 660]); expect(thin(BA)).toEqual([612, 660]); expect(thinHeadline(KA, band, false, { amount: 20 })).toBe(KA);
  });
  it('each touch at 0 is left out', () => { expect(finish(T, { joins: 0, knots: 0, line: 0, points: 0 }, {})).toBe(T); expect(inkArea(finish(T, { joins: 15 }, { stem: 80 }))).toBeLessThan(inkArea(finish(T, { joins: 0.01 }, { stem: 80 }))); });
});

describe('the teeth of sin', () => {
  const sin = [P([[0, 0], [0, 300], [60, 300], [60, 80], [300, 80], [300, 260], [340, 260], [340, 80], [420, 80], [420, 260], [460, 260], [460, 80], [540, 80], [540, 260], [600, 260], [600, 0]])];
  it('are found from the right and stepped down', () => { const t = teethOf(sin); expect(t.map(q => Math.round(q.y))).toEqual([260, 260, 260]); const s = stepTeeth(sin, { amount: 15 }); const u = teethOf(s).map(q => Math.round(q.y)); expect(u[0]).toBe(260); expect(u[1]).toBe(260 - 27); expect(u[2]).toBe(260 - 54); expect(exactBounds(s)).toMatchObject({ xMin: 0, xMax: 600, yMin: 0, yMax: 300 }); });
  it('a letter without three teeth is left', () => { const b = [box(0, 0, 400, 90)]; expect(stepTeeth(b, { amount: 15 })).toBe(b); });
});

describe('weight on the wrong side', () => {
  const vee = (left, right) => [P([[0, 500], [left, 500], [240, 0], [240 - left, 0]]), P([[200, 0], [440 - right, 500], [440, 500], [200 + right, 0]])];
  it('the one letter drawn the other way round is named', async () => {
    let p = await make('vwxyzk'); [...'vwxyz'].forEach((c) => { p = put(p, c, vee(90, 40)); }); p = put(p, 'k', vee(40, 90)); const rows = opticalCheck(p, { parts: ['shape'] }).rows.filter(x => x.kind === 'stress'); expect(rows.map(x => x.gid)).toEqual([at(p, 'k')]); expect(rows[0].note).toBe('thick where the others are thin');
    let q = p; q = put(q, 'k', vee(90, 40)); expect(opticalCheck(q, { parts: ['shape'] }).rows.filter(x => x.kind === 'stress')).toEqual([]);
  });
});

describe('a tidy hand', () => {
  it('60% leaves some of the unevenness, 100% none, and the width of the letters’ white stays', async () => {
    let p = await make('nmuvxz'); const X = p.os2.sxHeight; [...'nmuvxz'].forEach((c, i) => { p = put(p, c, [box(0, [0, 18, -22, 0, 25, 0][i], 300, X + [0, -30, 10, 40, 0, -45][i])]); }); const ids = [...'nmuvxz'].map(c => at(p, c)); const was = unevenness(wallOf(p), ids); const part = tidyHand(p, ids, { much: 60 }); const all = tidyHand(p, ids, { much: 100 }); const a = unevenness(wallOf(part.project), ids); expect(a).toBeLessThan(was * 0.65); expect(a).toBeGreaterThan(0); expect(unevenness(wallOf(all.project), ids)).toBeLessThan(a); expect(tidyHand(p, ids, { much: 0 }).project).toBe(p);
    expect(renderToString(<TidyWord project={p} apply={() => {}} />)).toContain('Tidy these letters');
  });
});

describe('masters', () => {
  const family = async () => { let p = await make('nl'); p = put(p, 'n', [box(50, 0, 130, 500), box(300, 0, 380, 500)]); p = put(p, 'l', [box(50, 0, 130, 700)]); p = addMaster(p, { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', name: 'Weight', default: 400 } }).project; p = setMasterGlyph(p, at(p, 'n'), 'Bold', { contours: [box(50, 0, 190, 500), box(360, 0, 500, 500)], advance: 550 }); return setMasterGlyph(p, at(p, 'l'), 'Bold', { contours: [box(50, 0, 210, 700)], advance: 260 }); };
  it('an adjustment is what the others give, until a letter is changed in it', async () => {
    const p = await family(); const q = addMaster(p, { name: 'Mid', location: { wght: 550 }, adjust: true }).project; const n = at(q, 'n'); const l = at(q, 'l'); expect(q.glyphs[n].meta.masters.Mid).toBeUndefined(); const mid = masterAsProject(q, 'Mid'); expect(mid.glyphs[n].advance).toBe(490); expect(exactBounds(mid.glyphs[l].contours).xMax).toBe(170); expect(interpolateGlyph(q, n, { wght: 550 })).toEqual(interpolateGlyph(p, n, { wght: 550 }));
    const fixed = editMaster(q, 'Mid', x => setOutline(x, l, { contours: [box(50, 0, 160, 700)] })).project; expect(fixed.glyphs[l].meta.masters.Mid.contours[0]).toHaveLength(4); expect(fixed.glyphs[n].meta.masters.Mid).toBeUndefined(); expect(exactBounds(interpolateGlyph(fixed, l, { wght: 550 }).contours).xMax).toBe(160); expect(exactBounds(interpolateGlyph(fixed, l, { wght: 700 }).contours).xMax).toBe(210); expect(masterProjects(fixed)[2].glyphs[n].advance).toBe(490);
  });
  it('the variable font has it in its curves but not among its styles', async () => {
    const p = addMaster(await family(), { name: 'Mid', location: { wght: 550 }, adjust: true }).project; const l = at(p, 'l'); const { project } = buildFromMasters(editMaster(p, 'Mid', x => setOutline(x, l, { contours: [box(50, 0, 160, 700)] })).project); const f = opentype.parse(compileProject(project)); expect(f.tables.fvar.instances).toHaveLength(2); expect(mastersOf(p).all).toHaveLength(3);
  });
  it('one stroke thicker in one weight, point for point, so the weights still fit', async () => {
    const p = await family(); const n = at(p, 'n'); expect(strokeGroups(p.glyphs[n])).toEqual([[0], [1]]); const q = tuneStroke(p, n, 'Bold', [1], 10); const [main, bold] = strokesThere(q, n); expect(main.contours).toBe(p.glyphs[n].contours); expect(bold.fits).toBe(true); expect(exactBounds([bold.contours[1]])).toMatchObject({ xMin: 355, xMax: 505 }); expect(exactBounds([bold.contours[0]])).toMatchObject({ xMin: 50, xMax: 190 }); expect(sameShape(bold.contours, main.contours)).toBe(true);
    expect(exactBounds(growPoints([box(0, 0, 100, 100)], -10))).toMatchObject({ xMin: 10, xMax: 90, yMin: 10, yMax: 90 }); const hole = [box(0, 0, 300, 300), box(100, 100, 200, 200).reverse()]; const g = growPoints(hole, 10); expect(exactBounds([g[0]]).xMin).toBe(-10); expect(exactBounds([g[1]]).xMin).toBe(110);
  });
  it('the line of the axis shows masters, an adjustment and styles', async () => { let p = addMaster(await family(), { name: 'Mid', location: { wght: 550 }, adjust: true }).project; p = { ...p, design: { ...p.design, styles: [{ name: 'Medium', location: { wght: 500 } }] } }; const html = renderToString(<AxisLine project={p} apply={() => {}} />).replace(/<!-- -->/g, ''); expect(html).toContain('Bold · 700'); expect(html).toContain('Medium · 500'); expect(html).toContain('bg-amber-500'); expect(html).toContain('Stroke 1 in Bold'); expect(addGlyph).toBeTruthy(); });
});

describe('on Bangla words of Kolmi', () => {
  it('no touch and no trap cuts into the headline: it is as thick over every letter', async () => {
    const b = fs.readFileSync(new URL('../fonts/kolmi/dist/Kolmi-Regular.ttf', import.meta.url)); const p = await openProject(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), { parseCff: (x) => opentype.parse(x), fileName: 'k.ttf' }); const band = headlineBand(p); const stem = fontStems(p).x;
    const thick = (cs, w) => [0.04, 0.96].map((k) => { const s = inkSpans(cs, 'y', w * k).find(([a, z]) => z > band.lo + 5 && a < band.hi); return s ? Math.round(s[1] - s[0]) : null; });
    [...'কঘতনবমলষস'].forEach((c) => { const i = at(p, c); const cs = resolveContours(p, i); const w = p.glyphs[i].advance; thick(finish(cs, { joins: 20, knots: 20, line: 18, points: 6 }, { band, head: q => headlineIn(q, band), stem }), w).forEach(v => expect(Math.abs(v - 49)).toBeLessThanOrEqual(2)); thick(notches(cs, { depth: 34, width: 20, keep: band }), w).forEach((v, k) => expect(Math.abs(v - thick(cs, w)[k])).toBeLessThanOrEqual(1)); });
    expect(opticalCheck(p, { parts: ['shape'] }).rows.filter(x => x.kind === 'stress').length).toBeLessThan(4);
  });
});
