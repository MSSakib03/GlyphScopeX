// Letters begun from drawn ones, parts shared by letters, ready parts and how they are laid.
import { describe, it, expect, beforeAll } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import * as opentype from 'opentype.js';
import { createFont, METRIC_PRESETS } from '../src/fontlab/engine/newFont.js';
import { setOutline, setSpacing } from '../src/fontlab/engine/edits.js';
import { exactBounds } from '../src/fontlab/engine/outline.js';
import { inkSpans } from '../src/fontlab/engine/stems.js';
import { followAll } from '../src/fontlab/engine/follow.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { drawnState } from '../src/fontlab/engine/counts.js';
import { beginLetter, beginningOf } from '../src/fontlab/engine/beginFrom.js';
import { letGoPart, makePart, sharedParts, usePartIn as putPartIn } from '../src/fontlab/engine/sharedParts.js';
import { readyParts, turnPart } from '../src/studio/readyParts.js';
import { parentOf } from '../src/studio/drawingOrder.js';
import PartsPanel from '../src/studio/PartsPanel.jsx';
import BeginLetters from '../src/studio/BeginLetters.jsx';

const poly = (pts) => pts.map(([x, y]) => ({ x, y, on: true })); const box = (x0, y0, x1, y1) => poly([[x0, y0], [x0, y1], [x1, y1], [x1, y0]]);
const at = (p, ch) => p.glyphs.findIndex(g => g.unicodes.includes(ch.codePointAt(0)));
const N = [poly([[60, 0], [60, 500], [340, 500], [420, 420], [420, 0], [340, 0], [340, 400], [140, 400], [140, 0]])]; const O = [poly([[50, 0], [50, 500], [450, 500], [450, 0]]), poly([[130, 80], [370, 80], [370, 420], [130, 420]])];
const make = async (chars, draw, metrics = METRIC_PRESETS.latin) => { let p = await createFont({ family: 'B', upm: 1000, metrics, cps: [...chars].map(c => c.codePointAt(0)), opentype, parseCff: (b) => opentype.parse(b) }); Object.entries(draw).forEach(([ch, [cs, adv]]) => { p = setSpacing(setOutline(p, at(p, ch), { contours: cs, components: [] }), at(p, ch), { advance: adv }); }); return p; };

describe('a letter begun from one that is drawn', () => {
  beforeAll(() => loadPathOps());
  it('h, m, u and r from n: as thick as n, at the font’s heights', async () => {
    const p = await make('nhmuro', { n: [N, 480] }); const b = (ch) => { const x = beginningOf(p, ch); return { ...x, box: exactBounds(x.contours) }; };
    const h = b('h'); expect(h.from).toBe('n'); expect(h.box.yMax).toBeGreaterThanOrEqual(700); expect(inkSpans(h.contours, 'x', 600)).toEqual([[60, 140]]); expect(inkSpans(h.contours, 'x', 100)).toHaveLength(2); expect(h.advance).toBe(480);
    const m = b('m'); expect(m.advance).toBe(480 + 280); expect(inkSpans(m.contours, 'x', 100)).toHaveLength(3); const u = b('u'); expect(u.box).toMatchObject({ yMin: 0, yMax: 500 }); expect(inkSpans(u.contours, 'x', 450)).toHaveLength(2); expect(inkSpans(u.contours, 'x', 50)).toHaveLength(1);
    const r = b('r'); expect(inkSpans(r.contours, 'x', 100)).toHaveLength(1); expect(r.box.xMax).toBeLessThan(330); expect(r.advance).toBeLessThan(400); expect(beginningOf(p, 'o')).toBeNull();
  });
  it('b, d, p, q from o, a letter of a group from its first one, and a mark that it was only begun', async () => {
    const p = await make('obdpq', { o: [O, 500] }); const spans = (ch, y) => inkSpans(beginningOf(p, ch).contours, 'x', y); expect(spans('b', 650)).toHaveLength(1); expect(spans('b', 650)[0][1] - spans('b', 650)[0][0]).toBe(80); expect(spans('d', 650)[0][0]).toBeGreaterThan(300); expect(spans('p', -100)).toHaveLength(1); expect(spans('q', 650)).toHaveLength(0);
    expect(parentOf('র')).toBe('ব'); expect(parentOf('ব')).toBeNull(); expect(parentOf('x')).toBeNull(); const bn = await make('বরক', { ব: [N, 600] }, METRIC_PRESETS.bangla); const { project, gid } = beginLetter(bn, 'র', { parent: parentOf('র') });
    expect(project.glyphs[gid].contours).toEqual(bn.glyphs[at(bn, 'ব')].contours); expect(project.glyphs[gid].advance).toBe(600); expect(drawnState(project, gid)).toBe('made'); expect(drawnState(setOutline(project, gid, { contours: [box(0, 0, 9, 9)] }), gid)).toBe('hand'); expect(beginLetter(project, 'ব', { parent: 'র' }).project).toBe(project);
    expect(renderToString(<BeginLetters project={p} apply={() => {}} chars={['b', 'd']} onOpen={() => {}} />)).toContain('Begin b from o');
  });
});

describe('parts', () => {
  it('a shared part: other letters have it, all follow when it is redrawn, one can let go', async () => {
    const p = await make('nhmo', { n: [[box(60, 0, 140, 500), box(300, 0, 380, 500)], 440], h: [[box(60, 0, 140, 700)], 440], o: [O, 500] }); const made = makePart(p, at(p, 'n'), [1], 'leg'); let q = made.project; expect(made.name).toBe('part.leg');
    expect(q.glyphs[at(q, 'n')].contours).toHaveLength(2); expect(exactBounds(q.glyphs[at(q, 'n')].contours)).toMatchObject({ xMin: 60, xMax: 380 }); expect(q.glyphs.at(-1).meta).toMatchObject({ noExport: true, tags: ['part'] });
    const res = putPartIn(q, 'part.leg', [at(q, 'h'), at(q, 'm'), at(q, 'n')], at(q, 'n')); expect(res.changed).toEqual([at(q, 'h'), at(q, 'm')]); q = res.project; expect(q.glyphs[at(q, 'm')].advance).toBe(440); expect(sharedParts(q)[0]).toMatchObject({ label: 'leg', used: [at(q, 'n'), at(q, 'h'), at(q, 'm')].sort((a, b) => a - b) });
    const free = letGoPart(q, at(q, 'm'), 'part.leg'); const part = free.glyphs.findIndex(g => g.name === 'part.leg'); const next = followAll(free, setOutline(free, part, { contours: [box(300, 0, 380, 400)] })); const legTop = (ch) => Math.max(...next.glyphs[at(next, ch)].contours.at(-1).map(c => c.y)); expect(legTop('n')).toBeLessThan(500 + 1); expect(sharedParts(free)[0].used).toHaveLength(2);
    expect(next.glyphs[at(next, 'm')].contours).toBe(free.glyphs[at(free, 'm')].contours); expect(next.glyphs[at(next, 'h')].contours).not.toBe(free.glyphs[at(free, 'h')].contours);
  });
  it('ready parts are as thick as the letters; one is turned and flipped before it is placed', async () => {
    const p = await make('কতন', { ক: [[box(0, 560, 500, 620), box(200, 0, 270, 560)], 500], ত: [[box(0, 560, 500, 620), box(300, 0, 370, 560)], 500], ন: [[box(0, 560, 500, 620), box(300, 0, 370, 560)], 500] }, METRIC_PRESETS.bangla); const list = readyParts(p); expect(list.map(x => x.id)).toEqual(expect.arrayContaining(['headline', 'stem', 'wedge', 'knot'])); const stem = exactBounds(list.find(x => x.id === 'stem').contours); expect(stem.xMax - stem.xMin).toBe(70); expect(stem.yMax).toBe(560); expect(exactBounds(list.find(x => x.id === 'headline').contours)).toMatchObject({ yMin: 560, yMax: 620 });
    const L = [poly([[0, 0], [0, 100], [20, 100], [20, 20], [60, 20], [60, 0]])]; const area = (cs) => cs[0].reduce((s, a, i, l) => { const b = l[(i + 1) % l.length]; return s + a.x * b.y - b.x * a.y; }, 0); const turned = turnPart(L, { turn: 1 }); expect(exactBounds(turned)).toMatchObject({ xMin: 0, yMin: 0, xMax: 100, yMax: 60 }); expect(Math.sign(area(turned))).toBe(Math.sign(area(L))); expect(Math.sign(area(turnPart(L, { flipX: true })))).toBe(Math.sign(area(L))); expect(turnPart(L, {})[0].map(q => [q.x, q.y])).toEqual(L[0].map(q => [q.x, q.y]));
    expect(renderToString(<PartsPanel project={p} apply={() => {}} current={at(p, 'ক')} pointSel={new Set()} />)).toContain('Stem under the headline');
  });
});
