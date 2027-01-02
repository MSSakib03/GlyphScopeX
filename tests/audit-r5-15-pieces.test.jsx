// Small capitals and figures are made a letter at a time (engine/pieces.js): the page is not held, and the same comes out as in one go.
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import React from 'react';

const h = vi.hoisted(() => { globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} }; return { cells: [], at: 0, said: [], away: [] }; });
vi.mock('react', async (load) => { // a window as a plain function: its hooks keep what they hold in `cells`, what it does when it closes lies in `away`
  const real = await load(); const cell = (make) => { const i = h.at++; h.cells[i] ??= make(); return h.cells[i]; };
  const hooks = { useState: (v) => { const c = cell(() => { const s = { v: typeof v === 'function' ? v() : v }; s.set = (n) => { s.v = typeof n === 'function' ? n(s.v) : n; }; return s; }); return [c.v, c.set]; }, useRef: v => cell(() => ({ current: v })), useMemo: f => { h.at++; return f(); }, useContext: c => c._currentValue,
    useEffect: (f, on) => { const c = cell(() => ({ first: true })); if (c.first && on?.length === 0) { const end = f(); if (end) h.away.push(end); } c.first = false; } };
  return { ...real, ...hooks, default: { ...real.default, ...hooks } };
});
vi.mock('react-hot-toast', () => ({ default: Object.assign((m) => { h.said.push(m); }, { error(m) { h.said.push(m); }, success(m) { h.said.push(m); } }) }));
vi.mock('../src/studio/toolHelpers.js', async load => ({ ...await load(), useEscape() {} }));

import * as opentype from 'opentype.js';
import GenerateDialog from '../src/studio/GenerateDialog.jsx';
import * as generators from '../src/fontlab/engine/generators.js';
import { createFont, METRIC_PRESETS } from '../src/fontlab/engine/newFont.js';
import { setOutline, setSpacing } from '../src/fontlab/engine/edits.js';
import { drawnBefore, useDesign as putDesign } from '../src/fontlab/engine/designs.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';

const box = (x0, y0, x1, y1) => [[x0, y0], [x0, y1], [x1, y1], [x1, y0]].map(([x, y]) => ({ x, y, on: true }));
const at = (p, ch) => p.glyphs.findIndex(g => g.unicodes.includes(ch.codePointAt(0)));
const make = async (draw) => Object.entries(draw).reduce((p, [ch, cs]) => setSpacing(setOutline(p, at(p, ch), { contours: cs, components: [] }), at(p, ch), { advance: 500 }), await createFont({ family: 'T', upm: 1000, metrics: METRIC_PRESETS.latin, cps: Object.keys(draw).map(c => c.codePointAt(0)), opentype }));
/** What a generator gives, and how often it gave way. */
const steps = (gen) => { let n = 0; for (;;) { const r = gen.next(); if (r.done) return [r.value, n]; n++; } };
const all = (n, out = []) => { if (Array.isArray(n)) n.forEach(x => all(x, out)); else if (n && typeof n === 'object' && n.props) { out.push(n); Object.values(n.props).forEach((v) => { if (v && typeof v === 'object') all(v, out); }); } return out; };
const words = (n) => (n === null || n === undefined || typeof n === 'boolean' ? '' : Array.isArray(n) ? n.map(words).join('') : typeof n === 'object' ? words(n.props?.children) : String(n));
let font;
beforeAll(async () => { await loadPathOps(); font = await make(Object.fromEntries([...'ABCHOabcho012'].map((c, i) => [c, [box(60, 0, 140 + i * 3, 700), box(300, 0, 380, 700 - i * 9)]]))); });
beforeEach(() => { h.said.length = 0; h.cells = []; h.away.length = 0; });

describe('small capitals and figures', () => {
  it('are made a letter at a time, and are the same as in one go', () => {
    const [caps, n] = steps(generators.makingSmallCaps(font)); expect(caps).toEqual(generators.makeSmallCaps(font)); expect(caps.made).toHaveLength(5); expect(n).toBeGreaterThanOrEqual(5);
    const [figs, m] = steps(generators.makingFigures(font)); expect(figs).toEqual(generators.makeFigures(font)); expect(figs.made).toHaveLength(6); expect(m).toBeGreaterThanOrEqual(3);
  });
  it('get the designs that are on, one by one too', () => {
    const { project: p } = putDesign(font, 'slant', {}); expect(p.glyphs[at(p, 'H')].contours).not.toEqual(font.glyphs[at(font, 'H')].contours);
    const [res, n] = steps(generators.makingSmallCaps(p)); expect(res).toEqual(generators.makeSmallCaps(p)); expect(n).toBeGreaterThanOrEqual(26 + res.made.length);
    const sc = res.project.glyphs.findIndex(g => g.name === `${p.glyphs[at(p, 'h')].name}.sc`); expect(res.project.glyphs[sc].contours).not.toEqual(drawnBefore(res.project).glyphs[sc].contours); expect(res.project.glyphs[at(p, 'H')]).toBe(p.glyphs[at(p, 'H')]);
  });
  it('are not put in the font once the window was closed', async () => {
    const run = async (close) => {
      h.cells = []; h.away.length = 0; let got = 0; h.at = 0; const nodes = all(GenerateDialog({ project: font, apply: (fn) => { fn(font); got++; }, onClose() {} }));
      const go = nodes.find(n => n.props.onClick && /^Make 11 /.test(words(n.props.children))); const done = go.props.onClick(); if (close) h.away.forEach(f => f()); await done; return got;
    };
    expect(await run(false)).toBe(1); expect(await run(true)).toBe(0);
    const clock = vi.spyOn(performance, 'now').mockReturnValue(0); // a machine so fast that all is made in the first piece
    try { expect(await run(false)).toBe(1); expect(await run(true)).toBe(0); } finally { clock.mockRestore(); }
  });
});
