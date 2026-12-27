// What a tester found (Hands-on 4): a made Bold as a master, messages off the buttons, a drawing imported, names, counts.
import { describe, it, expect, beforeAll } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import * as opentype from 'opentype.js';
import { createFont, METRIC_PRESETS } from '../src/fontlab/engine/newFont.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { setOutline } from '../src/fontlab/engine/edits.js';
import { inkSpans } from '../src/fontlab/engine/stems.js';
import { makeStyle, penFor } from '../src/fontlab/engine/family.js';
import { fitMade } from '../src/fontlab/engine/penWeight.js';
import { addMaster, glyphMasterStatus } from '../src/fontlab/engine/masters.js';
import { addPiece, strokePiece } from '../src/fontlab/engine/live.js';
import { brushById } from '../src/fontlab/engine/brushSet.js';
import { glyphOutlineProblems } from '../src/fontlab/engine/outlineChecks.js';
import { cursiveForms } from '../src/fontlab/engine/cursive.js';
import { countDrawn } from '../src/fontlab/engine/counts.js';
import { footOver } from '../src/toastPlace.js';
import ImportDrawing from '../src/studio/ImportDrawing.jsx';
import { VIEW_AIDS } from '../src/studio/viewAids.js';

beforeAll(() => loadPathOps());
const make = (chars) => createFont({ family: 'F', upm: 1000, metrics: METRIC_PRESETS.latin, cps: [...chars].map(c => c.codePointAt(0)), opentype, parseCff: b => opentype.parse(b) }); const at = (p, c) => p.glyphs.findIndex(g => g.unicodes.includes(c.codePointAt(0)));
const poly = (...l) => l.map(c => c.map(([x, y]) => ({ x, y, on: true })));

describe('a Bold master', () => {
  it('begun from a made Bold is heavier and fits point for point, also at a weight between the usual ones', async () => {
    let p = await make('nl'); p = setOutline(p, at(p, 'n'), { contours: poly([[60, 0], [60, 500], [420, 500], [420, 0], [340, 0], [340, 430], [140, 430], [140, 0]]) }); p = setOutline(p, at(p, 'l'), { contours: poly([[60, 0], [60, 700], [140, 700], [140, 0]]) }); const stem = (cs) => { const [a, b] = inkSpans(cs, 'x', 200)[0]; return b - a; }; const widths = [];
    for (const w of [600, 650, 700]) { const made = (await makeStyle(p, { weight: w, from: 400 })).project; const res = addMaster(p, { name: 'B', location: { wght: w }, source: made, axis: { tag: 'wght', name: 'Weight', default: 400 } }); expect(res.differs).toEqual([]); expect(glyphMasterStatus(res.project, at(p, 'n'))).toEqual({ B: 'same' }); widths.push(stem(res.project.glyphs[at(p, 'n')].meta.masters.B.contours)); }
    expect(widths[0]).toBeGreaterThan(84); expect(widths[1]).toBeGreaterThan(widths[0]); expect(widths[2]).toBeGreaterThan(widths[1]);
  });
});
describe('a Bold master of overlapping strokes', () => {
  it('keeps the points as well', async () => { let p = await make('n'); const i = at(p, 'n'); p = setOutline(p, i, { contours: poly([[100, 0], [100, 500], [180, 500], [180, 0]], [[100, 420], [100, 500], [460, 500], [460, 420]], [[380, 0], [380, 500], [460, 500], [460, 0]]) }); const made = (await makeStyle(p, { weight: 700, from: 400 })).project; const fit = fitMade(p, made, penFor(p, 700, 400)); const res = addMaster(p, { name: 'B', location: { wght: 700 }, source: fit, axis: { tag: 'wght', name: 'Weight', default: 400 } }); expect(res.differs).toEqual([]); const c = fit.glyphs[i].contours[0].map(q => q.x); expect(Math.max(...c) - Math.min(...c)).toBeGreaterThan(95); });
});
describe('messages', () => {
  const win = { w: 360, h: 740 }; const box = { w: 328, h: 56, foot: 64 };
  it('stand above the buttons at the foot of a wizard, and stay where nothing is under them', () => { const f = footOver([{ left: 200, right: 344, top: 640, bottom: 684 }, { left: 16, right: 90, top: 640, bottom: 684 }], win, box); expect(win.h - f).toBeLessThanOrEqual(640); expect(footOver([{ left: 200, right: 344, top: 100, bottom: 140 }], win, box)).toBe(64); });
  it('with buttons all the way up it stays at its place rather than leave the window', () => { expect(footOver(Array.from({ length: 16 }, (_, i) => ({ left: 0, right: 360, top: i * 46, bottom: i * 46 + 44 })), win, box)).toBe(64); });
});
describe('small ones', () => {
  it('a drawing can be imported from a dialog of its own', async () => { const p = await make('n'); const html = renderToString(<ImportDrawing project={p} apply={() => {}} gid={at(p, 'n')} onClose={() => {}} />).replace(/<!-- -->/g, ''); expect(html).toContain('into n'); expect(html).toContain('Choose an SVG or a PDF'); });
  it('the numbers at the edges are not called rulers', () => { expect(VIEW_AIDS.map(a => a.name)).not.toContain('Rulers'); expect(VIEW_AIDS.find(a => a.key === 'kin').about).toContain('long press'); });
  it('nothing is said about the points a brush makes in a stroke that stays one; the same outline by hand is judged', async () => { let p = await make('n'); const i = at(p, 'n'); p = addPiece(p, i, strokePiece({ line: Array.from({ length: 60 }, (_, k) => ({ x: 100 + k * 6, y: 250 + Math.sin(k / 9) * 200, t: k * 8 })), size: 80, brush: brushById('bangla-reed') })); const kinds = (g) => glyphOutlineProblems(g).map(x => x.kind); expect(kinds(p.glyphs[i]).filter(k => ['flat', 'close', 'kink'].includes(k))).toEqual([]); const bare = { ...p.glyphs[i], contours: [...p.glyphs[i].contours, poly([[0, 0], [0, 300], [1, 300.5], [90, 300], [90, 0]])[0]] }; expect(kinds(bare)).toContain('close'); });
  it('forms made for joined writing count as made, not as drawn', async () => { let p = await make('nlo'); [...'nl'].forEach((c) => { p = setOutline(p, at(p, c), { contours: poly([[60, 0], [60, 500], [140, 500], [140, 0]]) }); }); const r = cursiveForms(p, [at(p, 'n'), at(p, 'l')], { height: 40, thick: 60 }); expect(r.made).toBe(6); expect(countDrawn(r.project)).toMatchObject({ hand: 2, made: 6 }); });
});
