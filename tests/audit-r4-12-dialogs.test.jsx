// The tracing windows and a letter with a locked layer: they say what was placed, never that a letter was traced that stayed as it was.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import React from 'react';

const h = vi.hoisted(() => { globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} }; return { jobs: [], cells: [], at: 0, effects: [], said: [], good: [], image: null }; });
vi.mock('react', async (load) => { // a window as a plain function: its hooks keep what they hold in `cells`
  const real = await load(); const cell = (make) => { const i = h.at++; h.cells[i] ??= make(); return h.cells[i]; };
  const same = (a, b) => a && b && a.length === b.length && a.every((x, i) => Object.is(x, b[i]));
  const hooks = {
    useState: (v) => { const c = cell(() => { const s = { v: typeof v === 'function' ? v() : v }; s.set = (n) => { s.v = typeof n === 'function' ? n(s.v) : n; }; return s; }); return [c.v, c.set]; },
    useRef: v => cell(() => ({ current: v })),
    useMemo: (f, deps) => { const c = cell(() => ({})); if (!same(c.deps, deps)) { c.v = f(); c.deps = deps; } return c.v; },
    useEffect: (f, deps) => { const c = cell(() => ({})); if (!same(c.deps, deps)) { c.deps = deps; h.effects.push(() => { c.off?.(); c.off = f() || null; }); } },
  };
  hooks.useCallback = (f, deps) => hooks.useMemo(() => f, deps); hooks.useLayoutEffect = hooks.useEffect;
  return { ...real, ...hooks, default: { ...real.default, ...hooks } };
});
vi.mock('react-hot-toast', () => ({ default: Object.assign((m) => { h.said.push(m); }, { error(m) { h.said.push(m); }, success(m) { h.good.push(m); } }) }));
vi.mock('../src/studio/toolHelpers', async load => ({ ...await load(), useEscape() {} }));
vi.mock('../src/studio/liveStore', async load => ({ ...await load(), nextFrame: async () => {} }));
vi.mock('../src/fontlab/traceClient', async (load) => { const real = await load(); return { ...real, runTrace: (name, ...a) => { h.jobs.push(name); return real.runTrace(name, ...a); } }; });
vi.mock('../src/studio/imageLayer', async load => ({ ...await load(), pixelsOf: async () => h.image, placeForLetter: async () => ({ src: 'x', at: { x: 0, y: 0, w: 100, h: 100 } }), tracePicture: async () => [[{ x: 10, y: 0, on: true }, { x: 10, y: 400, on: true }, { x: 210, y: 400, on: true }, { x: 210, y: 0, on: true }]] }));

import PicturesDialog from '../src/studio/PicturesDialog.jsx';
import TraceSheetDialog from '../src/studio/TraceSheetDialog.jsx';
import { keepLocked } from '../src/fontlab/engine/lockedLayers.js';
import { addLayer, setLayer } from '../src/fontlab/engine/layers.js';

const box = (x, y, w = 100, k = 100) => [{ x, y, on: true }, { x, y: y + k, on: true }, { x: x + w, y: y + k, on: true }, { x: x + w, y, on: true }];
const letter = (ch, lock) => setLayer(addLayer({ name: ch, unicodes: [ch.codePointAt(0)], advance: 600, contours: [box(50, 0)], components: [], meta: {} }, { name: 'Top', contours: [box(300, 200, 120)] }), 'i1', { lock });
const fontOf = (...locks) => ({ upm: 1000, head: { xMin: 0, yMin: -200, xMax: 600, yMax: 800, unitsPerEm: 1000 }, hhea: { ascender: 800, descender: -200, lineGap: 0 }, os2: { sTypoAscender: 800, sTypoDescender: -200, usWinAscent: 800, usWinDescent: 200, sxHeight: 500, sCapHeight: 700 }, info: {}, kerning: [], features: [], design: { axes: [], masters: [], settings: {} }, glyphs: [{ name: '.notdef', unicodes: [], contours: [], components: [], advance: 500, meta: {} }, ...locks.map((l, i) => letter('ab'[i], l))] });

/** The window with what is done in it: `find(text)` the button that says so. */
const open = (Part, props) => {
  h.cells = []; h.effects = []; let tree = null;
  const draw = () => { h.at = 0; tree = Part(props); const due = h.effects; h.effects = []; due.forEach(f => f()); };
  const words = (n) => (n === null || n === undefined || typeof n === 'boolean' ? '' : Array.isArray(n) ? n.map(words).join('') : typeof n === 'object' ? words(n.props?.children) : String(n));
  const all = (n, out = []) => { if (Array.isArray(n)) n.forEach(x => all(x, out)); else if (n && typeof n === 'object' && n.props) { out.push(n); Object.values(n.props).forEach((v) => { if (v && typeof v === 'object') all(v, out); }); } return out; };
  const find = text => all(tree).find(n => n.props.onClick && words(n.props.children).trim().startsWith(text));
  const until = async (ok) => { for (let i = 0; i < 400; i++) { draw(); const got = ok(); if (got) return got; await new Promise((go) => { setTimeout(go, 20); }); } throw new Error(`never came: ${words(tree).slice(0, 300)}`); };
  return { find, until, all: () => all(tree), draw };
};
/** The project's own `apply`, as useProjectDoc.js does it: a letter with a locked layer is given back. */
const applyTo = (project, made) => (fn) => { const { project: next, kept } = keepLocked(project, fn(project)); made.now = next; made.kept = kept.map(k => k.gid); return next !== project; };

beforeEach(() => {
  h.said.length = 0; h.good.length = 0; vi.stubGlobal('window', { addEventListener() {}, removeEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }) });
  const width = 200; const data = new Uint8ClampedArray(width * width * 4).fill(255); for (let y = 40; y < 160; y++) for (let x = 60; x < 140; x++) data.fill(0, (y * width + x) * 4, (y * width + x) * 4 + 3); h.image = { data, width, height: width };
});

describe('pictures of many letters', () => {
  const run = async (project) => {
    const made = {}; const done = []; const outer = PicturesDialog({ project, apply: applyTo(project, made), files: ['a', 'b'].map(n => ({ name: `${n}.png`, type: 'image/png' })), onClose() {}, onDone: (...a) => done.push(a) });
    const w = open(outer.type, outer.props); const go = await w.until(() => { const b = w.find('Trace 2 letters'); return b && !b.props.disabled && b; }); await go.props.onClick(); return { made, done };
  };
  it('counts the letters that were traced, and shows one of them', async () => {
    const { made, done } = await run(fontOf(false, true)); expect(made.kept).toEqual([2]); expect(h.good).toEqual(['1 letter traced.']); expect(done).toEqual([[1, { traced: true, count: 1 }]]);
  });
  it('says nothing was traced where all are locked, and stays open', async () => { const { made, done } = await run(fontOf(true, true)); expect(made.kept).toEqual([1, 2]); expect(h.good).toEqual([]); expect(done).toEqual([]); });
});

describe('a picture of one letter', () => {
  const run = async (project) => {
    const made = {}; const done = []; const outer = PicturesDialog({ project, apply: applyTo(project, made), gid: 1, files: [{ name: 'a.png', type: 'image/png' }], onClose() {}, onDone: (...a) => done.push(a) });
    const w = open(outer.type, outer.props); await w.until(() => { const c = w.all().find(n => n.props.label === 'Put it'); return c; });
    const choice = w.all().find(n => n.props.label === 'Put it'); choice.props.onChange(choice.props.options.find(o => /place of/.test(o.label)).value);
    const go = await w.until(() => { const b = w.find('Trace'); return b && !b.props.disabled && b; }); await go.props.onClick(); return { made, done, w };
  };
  it('in the place of a drawing that is locked: not said to be traced, and the window stays', async () => { const { made, done } = await run(fontOf(true)); expect(made.kept).toEqual([1]); expect(h.good).toEqual([]); expect(done).toEqual([]); });
  it('in the place of one that is not: traced', async () => { const { made, done } = await run(fontOf(false)); expect(made.kept).toEqual([]); expect(h.good).toHaveLength(1); expect(done).toEqual([[1, { traced: true, count: 1 }]]); });
});

describe('a sheet of letters', () => {
  const run = async (project) => {
    const ink = h.image; const width = 420; const data = new Uint8ClampedArray(width * 200 * 4).fill(255); [60, 260].forEach((x0) => { for (let y = 40; y < 160; y++) for (let x = x0; x < x0 + 90; x++) data.fill(0, (y * width + x) * 4, (y * width + x) * 4 + 3); }); h.image = { ...ink, data, width, height: 200 };
    const made = {}; const w = open(TraceSheetDialog, { project, apply: applyTo(project, made), onClose() {} }); w.draw();
    const input = w.all().find(n => n.type === 'input' && n.props.type === 'file'); input.props.onChange({ target: { files: [{ name: 's.png', type: 'image/png' }], value: '' } });
    await w.until(() => w.all().find(n => n.type === 'textarea')); w.all().find(n => n.type === 'textarea').props.onChange({ target: { value: 'ab' } });
    const next = await w.until(() => { const b = w.find('Check the letters'); return b && !b.props.disabled && b; }); next.props.onClick();
    const go = await w.until(() => { const b = w.find('Place'); return b && !b.props.disabled && b; }); await go.props.onClick(); return made;
  };
  it('counts the letters that were placed', async () => { const made = await run(fontOf(false, true)); expect(made.kept).toEqual([2]); expect(h.good).toHaveLength(1); expect(h.good[0]).toMatch(/^1 letter placed\./); });
  it('says nothing was placed where all are locked', async () => { const made = await run(fontOf(true, true)); expect(made.kept).toEqual([1, 2]); expect(h.good).toEqual([]); });
});

describe('a sheet written in columns', () => {
  it('is cut once, away from the page, however much is typed', async () => {
    const width = 200; const data = new Uint8ClampedArray(width * 420 * 4).fill(255); [60, 260].forEach((y0) => { for (let y = y0; y < y0 + 90; y++) for (let x = 50; x < 150; x++) data.fill(0, (y * width + x) * 4, (y * width + x) * 4 + 3); }); h.image = { data, width, height: 420 };
    const p = fontOf(false, false); const made = {}; const w = open(TraceSheetDialog, { project: p, apply: applyTo(p, made), onClose() {} }); w.draw(); h.jobs.length = 0;
    w.all().find(n => n.type === 'input' && n.props.type === 'file').props.onChange({ target: { files: [{ name: 's.png', type: 'image/png' }], value: '' } });
    const area = () => w.all().find(n => n.type === 'textarea'); await w.until(area); w.all().find(n => n.props.ariaLabel === 'Columns').props.onChange('ttb');
    const ready = () => { const b = w.find('Check the letters'); return b && !b.props.disabled && b; };
    area().props.onChange({ target: { value: 'a' } }); await w.until(ready); await w.until(() => h.jobs.includes('columns')); area().props.onChange({ target: { value: 'ab' } }); w.draw(); w.draw(); const next = await w.until(ready); expect(h.jobs.filter(j => j === 'columns')).toHaveLength(1);
    next.props.onClick(); const go = await w.until(() => { const b = w.find('Place'); return b && !b.props.disabled && b; }); await go.props.onClick(); expect(h.good[0]).toMatch(/^2 letters placed/); expect(h.jobs.filter(j => j === 'columns')).toHaveLength(1);
  });
});
