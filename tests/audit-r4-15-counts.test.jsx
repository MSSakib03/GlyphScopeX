// What a panel says of many letters is about those that were changed: a letter with a locked layer is given back by `apply`, which says so itself.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import React from 'react';

const h = vi.hoisted(() => { globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} }; return { cells: [], at: 0, said: [] }; });
vi.mock('react', async (load) => { // a panel as a plain function: its hooks keep what they hold in `cells`
  const real = await load(); const cell = (make) => { const i = h.at++; h.cells[i] ??= make(); return h.cells[i]; };
  const hooks = { useState: (v) => { const c = cell(() => { const s = { v: typeof v === 'function' ? v() : v }; s.set = (n) => { s.v = typeof n === 'function' ? n(s.v) : n; }; return s; }); return [c.v, c.set]; }, useRef: v => cell(() => ({ current: v })), useMemo: f => { h.at++; return f(); }, useEffect: () => { h.at++; }, useDeferredValue: v => v };
  hooks.useCallback = f => hooks.useMemo(() => f); hooks.useLayoutEffect = hooks.useEffect; return { ...real, ...hooks, default: { ...real.default, ...hooks } };
});
vi.mock('react-hot-toast', () => ({ default: Object.assign((m) => { h.said.push(m); }, { error(m) { h.said.push(m); }, success(m) { h.said.push(m); } }) }));

import * as opentype from 'opentype.js';
import PartsPanel from '../src/studio/PartsPanel.jsx';
import TidyWord from '../src/studio/TidyWord.jsx';
import { runTool } from '../src/studio/scriptTools.js';
import WallPage from '../src/studio/WallPage.jsx';
import { createFont, METRIC_PRESETS } from '../src/fontlab/engine/newFont.js';
import { setOutline, setSpacing } from '../src/fontlab/engine/edits.js';
import { addLayer, setLayer } from '../src/fontlab/engine/layers.js';
import { keepLocked } from '../src/fontlab/engine/lockedLayers.js';
import { makePart } from '../src/fontlab/engine/sharedParts.js';

const box = (x0, y0, x1, y1) => [[x0, y0], [x0, y1], [x1, y1], [x1, y0]].map(([x, y]) => ({ x, y, on: true }));
const at = (p, ch) => p.glyphs.findIndex(g => g.unicodes.includes(ch.codePointAt(0)));
const make = async (draw) => Object.entries(draw).reduce((p, [ch, cs]) => setSpacing(setOutline(p, at(p, ch), { contours: cs, components: [] }), at(p, ch), { advance: 500 }), await createFont({ family: 'T', upm: 1000, metrics: METRIC_PRESETS.latin, cps: Object.keys(draw).map(c => c.codePointAt(0)), opentype }));
/** The letter with a second layer that is locked. */
const locked = (p, ch) => { const i = at(p, ch); const g = setLayer(addLayer(p.glyphs[i], { name: 'Top', contours: [box(320, 200, 360, 240)] }), 'i1', { lock: true }); return { ...p, glyphs: p.glyphs.map((x, k) => (k === i ? g : x)) }; };
const applyTo = (project, made) => (fn) => { const { project: next, kept } = keepLocked(project, fn(project)); made.now = next; made.kept = kept.map(k => k.gid); return next !== project; };
const all = (n, out = []) => { if (Array.isArray(n)) n.forEach(x => all(x, out)); else if (n && typeof n === 'object' && n.props) { out.push(n); Object.values(n.props).forEach((v) => { if (v && typeof v === 'object') all(v, out); }); } return out; };
const words = (n) => (n === null || n === undefined || typeof n === 'boolean' ? '' : Array.isArray(n) ? n.map(words).join('') : typeof n === 'object' ? words(n.props?.children) : String(n));
const open = (Part, props) => { h.cells = []; const draw = () => { h.at = 0; return all(Part(props)); }; return draw; };
const later = () => new Promise((ok) => { setTimeout(ok, 20); });
beforeEach(() => { h.said.length = 0; });

describe('a shared part put into letters', () => {
  const run = async (lock) => {
    let p = await make({ n: [box(60, 0, 140, 500), box(300, 0, 380, 500)], h: [box(60, 0, 140, 700)], m: [box(60, 0, 140, 500)] }); p = makePart(p, at(p, 'n'), [1], 'leg').project; p = [...lock].reduce(locked, p);
    const made = {}; const draw = open(PartsPanel, { project: p, apply: applyTo(p, made), current: at(p, 'n'), pointSel: new Set() });
    draw().find(n => n.type === 'input' && n.props.onKeyDown && /letters/i.test(`${n.props['aria-label']} ${n.props.placeholder}`)).props.onChange({ target: { value: 'hm' } });
    const field = draw().find(n => n.type === 'input' && n.props.value === 'hm'); field.props.onKeyDown({ key: 'Enter', preventDefault() {}, stopPropagation() {} }); await later(); return { p, made };
  };
  it('names those that have it now', async () => { const { p, made } = await run('m'); expect(made.kept).toEqual([at(p, 'm')]); expect(h.said).toHaveLength(1); expect(h.said[0]).toMatch(/stands in h now/); });
  it('names all of them where none is locked, and none where all are', async () => { await run(''); expect(h.said[0]).toMatch(/stands in h m now/); h.said.length = 0; await run('hm'); expect(h.said).toEqual([]); });
});

describe('letters put on the line', () => {
  const run = async (lock) => {
    let p = await make({ a: [box(60, 0, 440, 500)], c: [box(60, 0, 440, 500)], e: [box(60, 0, 440, 500)], n: [box(60, 0, 440, 500)], o: [box(60, 0, 440, 500)], s: [box(60, 0, 440, 500)], u: [box(60, 30, 440, 530)], x: [box(60, 30, 440, 530)] }); p = [...lock].reduce(locked, p);
    const made = {}; const draw = open(WallPage, { project: p, apply: applyTo(p, made) }); const go = draw().find(n => n.props.onClick && /^Put (all|. on)/.test(words(n.props.children).trim()) && !n.props.disabled); go.props.onClick(); await later(); return { p, made };
  };
  it('are counted when they were moved', async () => { await run(''); expect(h.said[0]).toMatch(/^2 letters put on the line/); });
  it('and not when a locked layer kept them', async () => { const { p, made } = await run('x'); expect(made.kept).toEqual([at(p, 'x')]); expect(h.said[0]).toMatch(/^1 letter put on the line/); h.said.length = 0; await run('ux'); expect(h.said).toEqual([]); });
});

describe('a written word made tidy', () => {
  const run = async (lock) => {
    let p = await make({ n: [box(60, 0, 440, 500)], o: [box(60, 40, 440, 560)], u: [box(60, 0, 440, 500)], m: [box(60, 45, 440, 590)] }); p = [...lock].reduce(locked, p);
    const made = {}; const draw = open(TidyWord, { project: p, apply: applyTo(p, made) }); draw().find(n => n.props['aria-label'] === 'Word to tidy').props.onChange({ target: { value: 'nomu' } });
    draw().find(n => n.props.onClick && words(n.props.children).trim() === 'Tidy these letters').props.onClick(); await later(); return { p, made };
  };
  it('counts the letters that moved, not one whose layer is locked', async () => {
    const { p } = await run(''); const all = Number(/^\d+/.exec(h.said[0])[0]); expect(all).toBeGreaterThan(1); expect(h.said[0]).toMatch(/of “nomu” moved/); h.said.length = 0;
    const { made } = await run('m'); expect(made.kept).toEqual([at(p, 'm')]); expect(Number(/^\d+/.exec(h.said[0])[0])).toBe(all - 1);
  });
});

describe('a tool that says how many it changed', () => {
  it('says it without those a locked layer kept', async () => {
    const p = ['b'].reduce(locked, await make({ a: [box(60, 0, 440, 500)], b: [box(60, 0, 440, 500)] })); const up = q => ({ project: ['a', 'b'].reduce((r, ch) => setOutline(r, at(r, ch), { contours: [box(60, 0, 440, 600)], components: [] }), q), changed: 2 });
    const got = []; runTool(applyTo(p, {}), up, 'Taller', r => got.push(r.changed)); await later(); expect(got).toEqual([1]);
  });
});
