// What a panel says of many letters is about those that were changed: a letter with a locked layer is given back by `apply`, which says so itself.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import React from 'react';

const h = vi.hoisted(() => { globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} }; return { cells: [], at: 0, said: [] }; });
vi.mock('react', async (load) => { // a panel as a plain function: its hooks keep what they hold in `cells`
  const real = await load(); const cell = (make) => { const i = h.at++; h.cells[i] ??= make(); return h.cells[i]; };
  const hooks = { useState: (v) => { const c = cell(() => { const s = { v: typeof v === 'function' ? v() : v }; s.set = (n) => { s.v = typeof n === 'function' ? n(s.v) : n; }; return s; }); return [c.v, c.set]; }, useRef: v => cell(() => ({ current: v })), useMemo: f => { h.at++; return f(); }, useEffect: () => { h.at++; }, useDeferredValue: v => v, useId: () => 'i' };
  hooks.useCallback = f => hooks.useMemo(() => f); hooks.useLayoutEffect = hooks.useEffect; return { ...real, ...hooks, default: { ...real.default, ...hooks } };
});
vi.mock('react-hot-toast', () => ({ default: Object.assign((m) => { h.said.push(m); }, { error(m) { h.said.push(m); }, success(m) { h.said.push(m); }, loading() {}, dismiss() {} }) }));

import * as opentype from 'opentype.js';
import PartsPanel from '../src/studio/PartsPanel.jsx';
import TidyWord from '../src/studio/TidyWord.jsx';
import MastersPage from '../src/studio/MastersPage.jsx';
import NastaliqForms from '../src/studio/NastaliqForms.jsx';
import StrokeReplay from '../src/studio/StrokeReplay.jsx';
import { runTool, strokesOfMany } from '../src/studio/scriptTools.js';
import WallPage from '../src/studio/WallPage.jsx';
import { createFont, METRIC_PRESETS } from '../src/fontlab/engine/newFont.js';
import { setOutline, setSpacing } from '../src/fontlab/engine/edits.js';
import { addLayer, setLayer } from '../src/fontlab/engine/layers.js';
import { keepLocked } from '../src/fontlab/engine/lockedLayers.js';
import { addMaster, setMasterGlyph } from '../src/fontlab/engine/masters.js';
import { addPiece, strokePiece } from '../src/fontlab/engine/live.js';
import { openTips } from '../src/fontlab/engine/nastaliq.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { nastaliqFont } from './nastaliq-hand.js';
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

describe('strokes changed in many letters', () => {
  it('are counted where they stay changed', async () => {
    await loadPathOps(); const line = [{ x: 60, y: 0 }, { x: 200, y: 300 }, { x: 300, y: 600 }]; let p = await make({ a: [], b: [], c: [box(0, 0, 90, 90)] });
    ['a', 'b'].forEach((ch) => { p = addPiece(p, at(p, ch), strokePiece({ line, size: 60, brush: { kind: 'round' } })); }); const gids = ['a', 'b', 'c'].map(ch => at(p, ch)); const thick = it => ({ ...it, size: 90 });
    expect(strokesOfMany(p, gids, thick).n).toBe(2); const held = ['b'].reduce((q, ch) => ({ ...q, glyphs: q.glyphs.map((g, i) => (i === at(q, ch) ? setLayer(addLayer(g, { name: 'Top', contours: [box(320, 200, 360, 240)] }), 'i1', { lock: true }) : g)) }), p);
    const r = strokesOfMany(held, gids, thick); expect(r.n).toBe(1); expect(keepLocked(held, r.project).kept.map(k => k.gid)).toEqual([at(p, 'b')]);
  });
});

describe('points matched in a master', () => {
  const run = async (lock) => {
    const five = [[60, 0], [60, 500], [250, 600], [440, 500], [440, 0]].map(([x, y], k) => ({ x, y, on: k !== 2 })); let p = await make({ a: [five], b: [five] }); p = [...lock].reduce(locked, p);
    p = addMaster(p, { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', name: 'Weight', default: 400 } }).project;
    ['a', 'b'].forEach((ch) => { const own = p.glyphs[at(p, ch)].meta.masters.Bold; p = setMasterGlyph(p, at(p, ch), 'Bold', { contours: own.contours.map((c, i) => (i ? c : [...c.slice(1), c[0]])), advance: own.advance }); });
    const made = {}; const draw = open(MastersPage, { project: p, apply: applyTo(p, made), onOpenProject() {}, onShowGlyphs() {} }); draw().find(n => n.props.onClick && /Match points/.test(words(n.props.children))).props.onClick();
    for (let i = 0; i < 100 && !h.said.length; i++) await later(); return { p, made };
  };
  it('are counted where the letter kept them', async () => { await run(''); expect(h.said[0]).toMatch(/^2 glyphs of 2 now match/); h.said.length = 0; const { p, made } = await run('b'); expect(made.kept).toEqual([at(p, 'b')]); expect(h.said[0]).toMatch(/^1 glyph of 2 now match/); });
});

describe('strokes of Nastaliq made to run on', () => {
  it('are counted without those of a locked layer', async () => {
    const p = await nastaliqFont(); const { project: after } = openTips(p); const tips = p.glyphs.flatMap((g, i) => (after.glyphs[i] !== g ? [i] : [])); expect(tips.length).toBeGreaterThan(1); const button = (q, made) => open(NastaliqForms, { project: q, apply: applyTo(q, made), onOpen() {}, ready: true })().find(n => n.props.onClick && words(n.props.children).trim() === 'Let the strokes run on').props.onClick();
    button(p, {}); await later(); const all = Number(/^\d+/.exec(h.said[0])[0]); expect(all).toBeGreaterThan(1); h.said.length = 0;
    const [gid] = tips; const q = { ...p, glyphs: p.glyphs.map((g, i) => (i === gid ? setLayer(addLayer(g, { name: 'Top', contours: [box(320, 200, 360, 240)] }), 'i1', { lock: true }) : g)) };
    const made = {}; button(q, made); await later(); expect(made.kept).toEqual([gid]); expect(h.said[0]).toMatch(new RegExp(`^${all - 1} form`));
  }, 60000);
});

describe('a letter written again stroke by stroke', () => {
  it('begins anew from the first stroke when the last one is as good as written', async () => {
    await loadPathOps(); let p = await make({ a: [] }); const i = at(p, 'a'); p = addPiece(p, i, strokePiece({ line: [{ x: 60, y: 0 }, { x: 60, y: 700 }], size: 60, brush: { kind: 'round' } })); const g = p.glyphs[i];
    const props = { g, upm: 1000, frame: { top: 900, bottom: -300 } }; const draw = open(StrokeReplay, props); draw(); props.upm = 999.8; const now = draw(); expect(now.find(n => 'data-replay' in n.props).props['data-at']).toBe(1); // (the stroke was made a hair longer meanwhile)
    now.find(n => n.props.label === 'Next stroke').props.onClick(); expect(draw().find(n => 'data-replay' in n.props).props['data-at']).toBe(1);
  });
});
