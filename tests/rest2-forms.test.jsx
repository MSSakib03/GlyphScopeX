// Four forms for a joined Latin hand, the grid of neighbours, and five forms from two drawings.
import { describe, it, expect, beforeAll } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import * as opentype from 'opentype.js';
import { createFont, METRIC_PRESETS } from '../src/fontlab/engine/newFont.js';
import { addGlyph, setOutline } from '../src/fontlab/engine/edits.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { compileProject } from '../src/fontlab/engine/project.js';
import { exactBounds } from '../src/fontlab/engine/outline.js';
import { inkSpans } from '../src/fontlab/engine/stems.js';
import { shapeWords } from '../src/fontlab/engine/collisions.js';
import { cursiveForms, dropJoined, joinDefaults, joinedLetters, joinedRules } from '../src/fontlab/engine/cursive.js';
import { beginSecond, between, fiveFromTwo, secondOf } from '../src/fontlab/engine/twice.js';
import { cycleRule } from '../src/fontlab/engine/variants.js';
import { addPiece, strokePiece, strokesOf } from '../src/fontlab/engine/live.js';
import { brushById } from '../src/fontlab/engine/brushSet.js';
import { getHarfBuzz } from '../src/utils/hb.js';
import CursiveForms from '../src/studio/CursiveForms.jsx';
import DrawTwice from '../src/studio/DrawTwice.jsx';

const P = (pts) => pts.map(([x, y]) => ({ x, y, on: true })); const box = (x0, y0, x1, y1) => P([[x0, y0], [x0, y1], [x1, y1], [x1, y0]]);
const at = (p, ch) => p.glyphs.findIndex(g => g.unicodes.includes(ch.codePointAt(0)));
const make = (chars) => createFont({ family: 'Joined', upm: 1000, metrics: METRIC_PRESETS.latin, cps: [...chars].map(c => c.codePointAt(0)), opentype, parseCff: (b) => opentype.parse(b) });
const put = (p, ch, cs, advance) => { const i = at(p, ch); const q = setOutline(p, i, { contours: cs, components: [] }); return { ...q, glyphs: q.glyphs.map((g, k) => (k === i ? { ...g, advance } : g)) }; };
const hand = async () => { let p = await make('nioN. '); p = put(p, 'n', [box(50, 0, 130, 500), box(300, 0, 380, 500), box(50, 420, 380, 500)], 430); p = put(p, 'i', [box(60, 0, 140, 500)], 200); p = put(p, 'o', [box(50, 0, 400, 80), box(50, 420, 400, 500), box(50, 0, 130, 500), box(320, 0, 400, 500)], 450); p = put(p, 'N', [box(50, 0, 130, 700), box(350, 0, 430, 700)], 480); return put(p, '.', [box(40, 0, 120, 80)], 160); };
beforeAll(() => loadPathOps());

describe('joined writing in Latin', () => {
  const how = { height: 140, thick: 60 };
  it('one drawing gives first, middle and last, and their joins meet at one height and thickness', async () => {
    const p = await hand(); const list = joinedLetters(p); expect(list.map(i => String.fromCodePoint(p.glyphs[i].unicodes[0])).sort()).toEqual(['i', 'n', 'o']); expect(joinDefaults(p).thick).toBeGreaterThan(20); const { project: q, made } = cursiveForms(p, list, how); expect(made).toBe(9);
    ['n', 'i', 'o'].forEach((c) => { const name = p.glyphs[at(p, c)].name; const g = (f) => q.glyphs.find(x => x.name === `${name}.${f}`); const right = (f) => inkSpans(g(f).contours, 'y', g(f).advance - 2)[0].map(Math.round); const left = (f) => inkSpans(g(f).contours, 'y', 2)[0].map(Math.round); [right('init'), right('medi'), left('medi'), left('fina')].forEach(([lo, hi]) => { expect(Math.abs(lo - 110)).toBeLessThanOrEqual(2); expect(Math.abs(hi - 170)).toBeLessThanOrEqual(2); }); expect(g('fina').advance - exactBounds(g('fina').contours).xMax).toBeCloseTo(p.glyphs[at(p, c)].advance - exactBounds(p.glyphs[at(p, c)].contours).xMax, 0); });
  });
  it('the font picks them by the neighbours, and a letter by itself, beside a capital or a stop stays as drawn', async () => {
    const p = await hand(); const { project: q } = cursiveForms(p, joinedLetters(p), how); const hb = await getHarfBuzz(); const forms = (w) => shapeWords(hb, compileProject(q), [w])[0].glyphs.map(g => (/\.(init|medi|fina)$/.exec(q.glyphs[g.gid].name)?.[1]) || '-');
    expect(forms('n')).toEqual(['-']); expect(forms('ni')).toEqual(['init', 'fina']); expect(forms('nioni')).toEqual(['init', 'medi', 'medi', 'medi', 'fina']); expect(forms('Nin n.')).toEqual(['-', 'init', 'fina', '-', '-', '-']); expect(joinedRules(dropJoined(q))).toEqual([]);
  });
  it('made again with other strokes, but never over a form drawn by hand', async () => {
    const p = await hand(); const one = cursiveForms(p, joinedLetters(p), how).project; const i = one.glyphs.findIndex(g => g.name === `${p.glyphs[at(p, 'n')].name}.medi`); const mine = setOutline(one, i, { contours: [box(0, 0, 100, 100)] }); const two = cursiveForms(mine, joinedLetters(p), { ...how, height: 200 }); expect(two.kept).toBe(1); expect(two.made).toBe(8); expect(two.project.glyphs[i].contours).toEqual(mine.glyphs[i].contours); expect(joinedRules(two.project)).toHaveLength(3);
  });
  it('the page', async () => { const p = await hand(); const html = renderToString(<CursiveForms project={cursiveForms(p, joinedLetters(p), how).project} apply={() => {}} script="Latn" family="x" buffer={null} onOpen={() => {}} ready gridNames={[]} />).replace(/<!-- -->/g, ''); expect(html).toContain('Draw them again like this'); expect(html).toContain('Which shape beside which neighbour'); });
});

describe('draw twice, get five', () => {
  const line = (pts) => strokePiece({ line: Array.from({ length: 20 }, (_, i) => { const t = i / 19; const [a, b, c] = pts; return { x: a[0] * (1 - t) ** 2 + 2 * b[0] * t * (1 - t) + c[0] * t * t, y: a[1] * (1 - t) ** 2 + 2 * b[1] * t * (1 - t) + c[1] * t * t, t: i * 10 }; }), size: 60, brush: brushById('round'), exact: true });
  const two = async () => { let p = await make('no'); const n = at(p, 'n'); p = addPiece(p, n, line([[100, 0], [90, 250], [100, 500]])); p = addPiece(p, n, line([[100, 400], [300, 600], [320, 0]])); const b = beginSecond(p, n); p = addPiece(b.project, b.gid, line([[120, 0], [130, 250], [90, 520]])); p = addPiece(p, b.gid, line([[110, 380], [340, 640], [360, 0]])); return { p, n, m: b.gid }; };
  it('strokes are blended as strokes and stay live', async () => { const { p, n, m } = await two(); expect(secondOf(p, n)).toBe(m); const mid = between(p, n, m, 0.5); expect(mid.items).toHaveLength(2); expect(mid.items[1].line.at(-1)[0]).toBeCloseTo(340, 0); expect(mid.items[0].line[0][0]).toBeCloseTo(110, 0); });
  it('three more, the same every time, and all five in turn', async () => {
    const { p, n } = await two(); const one = fiveFromTwo(p, [n]); const again = fiveFromTwo(p, [n]); expect(one.made).toBe(3); const name = p.glyphs[n].name; expect(cycleRule(one.project).sets[0]).toEqual([name, `${name}.var2`, `${name}.var1`, `${name}.var3`, `${name}.var4`]); [2, 3, 4].forEach((k) => { const g = (r) => r.project.glyphs.find(x => x.name === `${name}.var${k}`); expect(g(one).contours).toEqual(g(again).contours); expect(g(one).contours.length).toBeGreaterThan(0); });
    const hb = await getHarfBuzz(); const w = shapeWords(hb, compileProject(one.project), ['nnnnn'])[0]; expect(new Set(w.glyphs.map(g => g.gid)).size).toBe(5);
  });
  it('outlines with the same points are blended point by point, others are said to be apart', async () => {
    let p = await make('no'); const n = at(p, 'n'); p = setOutline(p, n, { contours: [box(0, 0, 100, 500)] }); p = addGlyph(p, { name: `${p.glyphs[n].name}.var1`, advance: 300, contours: [box(20, 0, 140, 520)] }); expect(exactBounds(between(p, n, secondOf(p, n), 0.5).contours)).toMatchObject({ xMin: 10, xMax: 120, yMax: 510 }); const odd = setOutline(p, secondOf(p, n), { contours: [box(0, 0, 9, 9), box(20, 0, 40, 9)] }); expect(fiveFromTwo(odd, [n])).toMatchObject({ made: 0, apart: [p.glyphs[n].name] });
    expect(strokesOf(p.glyphs[n])).toEqual([]); expect(renderToString(<DrawTwice project={p} apply={() => {}} family="x" onOpen={() => {}} ready />)).toContain('Draw a letter twice, get five');
  });
});
