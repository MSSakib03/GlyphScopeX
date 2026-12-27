// The Designs page's own: bolder as a design, slanted stencil bridges, chance, the safe part of a slider; and a Bold whose round and busy letters keep even.
import { describe, it, expect, beforeAll } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import * as opentype from 'opentype.js';
import { createFont, METRIC_PRESETS } from '../src/fontlab/engine/newFont.js';
import { setOutline, setSpacing } from '../src/fontlab/engine/edits.js';
import { exactBounds } from '../src/fontlab/engine/outline.js';
import { inkSpans } from '../src/fontlab/engine/stems.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { DESIGN_BY_ID, designNow, dropDesign, useDesign as putDesign } from '../src/fontlab/engine/designs.js';
import { stencil } from '../src/fontlab/engine/designOps.js';
import { balanceOf, planStyle } from '../src/fontlab/engine/family.js';
import { surprise, surpriseText } from '../src/studio/surprise.js';
import DesignsPage from '../src/studio/DesignsPage.jsx';

const poly = (pts) => pts.map(([x, y]) => ({ x, y, on: true })); const box = (x0, y0, x1, y1) => poly([[x0, y0], [x0, y1], [x1, y1], [x1, y0]]); const hole = (x0, y0, x1, y1) => poly([[x0, y0], [x1, y0], [x1, y1], [x0, y1]]);
const at = (p, ch) => p.glyphs.findIndex(g => g.unicodes.includes(ch.codePointAt(0)));
const E = [box(50, 0, 130, 700), box(130, 0, 400, 70), box(130, 315, 380, 385), box(130, 630, 400, 700)];
const font = async () => { let p = await createFont({ family: 'D', upm: 1000, metrics: METRIC_PRESETS.latin, cps: [...'lHIEO'].map(c => c.codePointAt(0)), opentype, parseCff: (b) => opentype.parse(b) }); const d = (c, cs, a) => { p = setSpacing(setOutline(p, at(p, c), { contours: cs, components: [] }), at(p, c), { advance: a }); }; d('l', [box(60, 0, 140, 700)], 200); d('H', [box(60, 0, 140, 700), box(400, 0, 480, 700), box(140, 315, 400, 385)], 540); d('I', [box(60, 0, 140, 700)], 200); d('E', E, 440); d('O', [box(50, 0, 450, 700), hole(130, 70, 370, 630)], 500); return p; };

describe('designs', () => {
  beforeAll(() => loadPathOps());
  it('bolder: thicker strokes, the same height, the same white beside; and back again', async () => {
    const p = await font(); const { project: q } = putDesign(p, 'weight', { amount: 30 }); const w = (x, c, y = 200) => { const [s] = inkSpans(x.glyphs[at(x, c)].contours, 'x', y); return s[1] - s[0]; };
    expect(w(q, 'l')).toBeGreaterThan(98); expect(w(q, 'l')).toBeLessThan(110); const b = exactBounds(q.glyphs[at(q, 'l')].contours); expect(b.yMax).toBeCloseTo(700, -1); expect(Math.round(b.xMin)).toBe(60); expect(Math.round(q.glyphs[at(q, 'l')].advance - b.xMax)).toBe(60); expect(w(putDesign(p, 'weight', { amount: -20 }).project, 'l')).toBeLessThan(70);
    expect(designNow(q, 'weight').amount).toBe(30); expect(dropDesign(q, 'weight').project.glyphs[at(q, 'l')].contours).toEqual(p.glyphs[at(p, 'l')].contours);
  });
  it('a letter with three level strokes takes less of the weight at them, a plain one all of it', async () => {
    expect(balanceOf([box(0, 0, 400, 700)], 1000)).toEqual({ x: 1, y: 1 }); expect(balanceOf(E, 1000).y).toBeCloseTo(0.84); const plan = planStyle(await font(), { weight: 700 }); const [, low] = plan.point({ advance: 400 }, 0, -plan.dy * 0.84, plan.dy * 0.84); expect(low).toBeCloseTo(0, 5); expect(plan.point({ advance: 400 }, 0, 700 + plan.dy * 0.84, plan.dy * 0.84)[1]).toBeCloseTo(plan.point({ advance: 400 }, 0, 700 + plan.dy)[1], 5);
  });
  it('stencil bridges aslant: the gap at the top edge stands to the side of the one at the counter', () => {
    const O = [box(0, 0, 400, 700), hole(80, 70, 320, 630)]; const gap = (cs, y) => { const s = inkSpans(cs, 'x', y); return (s[0][1] + s[1][0]) / 2; }; const up = stencil(O, { bridge: 30 }); expect(gap(up, 695) - gap(up, 640)).toBeCloseTo(0, 0); const aslant = stencil(O, { bridge: 30, angle: 40 }); expect(gap(aslant, 695) - gap(aslant, 640)).toBeGreaterThan(35); expect(gap(aslant, 60) - gap(aslant, 5)).toBeGreaterThan(35);
  });
  it('a surprise: the same number the same look, never more than three, settings from the safe part', async () => {
    const p = await font(); expect(surprise(p, 42)).toEqual(surprise(p, 42)); const many = Array.from({ length: 60 }, (_, i) => surprise(p, i * 977 + 5)); expect(many.every(l => l.length >= 1 && l.length <= 3)).toBe(true); expect(new Set(many.map(l => JSON.stringify(l))).size).toBeGreaterThan(40);
    many.flat().forEach(({ id, settings }) => DESIGN_BY_ID[id].controls.filter(c => c.safe).forEach((c) => { expect(settings[c.key]).toBeGreaterThanOrEqual(c.safe[0]); expect(settings[c.key]).toBeLessThanOrEqual(c.safe[1]); })); expect(surpriseText([{ id: 'corners' }, { id: 'weight' }])).toBe('Soft corners, Lighter or bolder');
    const html = renderToString(<DesignsPage project={p} apply={() => {}} ready pages={[]} onPage={() => {}} />); expect(html).toContain('Surprise me'); expect(html).toContain('data-safe'); expect(html).toContain('back to the usual value');
  });
});
