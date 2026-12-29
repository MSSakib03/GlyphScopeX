// What the audit of the panels and the options of the tools found: a mirrored hole that was filled, a point that left its
// handles behind, "Simplify" on TrueType outlines, sliders that stood still under the arrow keys, choices no key could reach.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';

const seen = vi.hoisted(() => { // (nothing is pressed in a page here: what the fields and the buttons are given is caught, and called)
  const store = new Map([['gsx-studio-side', 'edit'], ['gsx-studio-folded', '["+color"]'], ['gsx-layer-shapes', '["i1"]']]);
  globalThis.localStorage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) };
  return { fields: [], buttons: [], toasts: [], store };
});
vi.mock('../src/studio/NumberField', () => ({ default: (props) => { seen.fields.push(props); return null; } }));
vi.mock('../src/studio/ui', async (real) => ({ ...(await real()), IconBtn: (props) => { seen.buttons.push(props); return null; } }));
vi.mock('react-hot-toast', () => { const toast = (m) => { seen.toasts.push(m); }; toast.error = toast; toast.success = toast; toast.dismiss = () => {}; return { default: toast }; });

import Inspector from '../src/studio/Inspector';
import LayersPanel from '../src/studio/LayersPanel';
import { layersOf, setLayer } from '../src/fontlab/engine/layers';
import { ToolSheet } from '../src/studio/StudioToolbar';
import { Choice } from '../src/studio/AidsPanel';
import { SimplifyStrip } from '../src/studio/PenBits';
import { BrushAdvanced } from '../src/studio/BrushExtras';
import { chosenOpacity, pictureShown } from '../src/studio/imageLayer';
import { atWidth, curlByKey, widthByKey, widthRange } from '../src/studio/sliderScale';
import { settled, simplifyOutline, tidyOutline } from '../src/studio/pointEdits';
import { makeMatrix, signedArea } from '../src/fontlab/engine/outline';
import { mirroredKeys, transformShapes } from '../src/fontlab/editorOps';
import { brushById } from '../src/fontlab/engine/brushes';

const q = (x, y, on = true) => ({ x, y, on });
const round = (r, turn = false) => { const c = [q(0, r), q(r, r, false), q(r, 0), q(r, -r, false), q(0, -r), q(-r, -r, false), q(-r, 0), q(-r, r, false)]; return turn ? [c[0], ...c.slice(1).reverse()] : c; };
const none = () => {};
const font = (glyphs, more = {}) => ({ id: 'p', upm: 1000, raw: {}, hhea: { ascender: 800, descender: -200 }, os2: { sCapHeight: 700, sxHeight: 500 }, post: {}, names: {}, anchors: [], rules: [], design: {}, ...more, glyphs: glyphs.map((g, i) => ({ name: `g${i}`, unicodes: [], advance: 600, contours: [], components: [], meta: {}, ...g })) });
beforeEach(() => { seen.fields.length = 0; seen.buttons.length = 0; seen.toasts.length = 0; });

describe('the Edit tab of the right panel', () => {
  const ring = [round(300), round(200, true)];
  const show = (contours, pointSel, side = 'edit', glyphs = [{}, { contours }]) => {
    seen.store.set('gsx-studio-side', side); let project = font(glyphs); let sel = pointSel; const doc = () => ({ project, past: [], future: [] });
    const html = renderToString(<Inspector doc={doc()} apply={(fn) => { project = fn(project); return true; }} undo={none} redo={none} jump={none} current={1} pointSel={pointSel} setPointSel={(s) => { sel = s; }} gridSel={new Set()} onFontTab={false} onOpenGlyph={none} />);
    return { html, now: () => project.glyphs[1].contours, sel: () => sel };
  };
  it('a hole that is mirrored by itself stays a hole, and the same points stay chosen', () => {
    const picked = new Set(ring[1].map((_, i) => `1:${i}`)); const at = show(ring, picked);
    seen.buttons.find(b => b.label === 'Flip left–right').onClick();
    expect(Math.sign(signedArea(at.now()[1]))).toBe(Math.sign(signedArea(ring[1]))); expect(Math.sign(signedArea(at.now()[1]))).not.toBe(Math.sign(signedArea(at.now()[0]))); expect(at.sel().size).toBe(8);
  });
  it('only the points on the curve chosen: after the mirror it is they that are chosen still', () => {
    const c = [q(0, 0), q(100, 0), q(160, 50, false), q(90, 120), q(20, 90), q(0, 60)]; const at = show([c], new Set(['0:0', '0:1', '0:3'].concat('0:4', '0:5')));
    seen.buttons.find(b => b.label === 'Flip left–right').onClick();
    const mirrored = [...at.sel()].map(k => at.now()[0][Number(k.split(':')[1])]); expect(mirrored).toEqual([q(100, 0), q(0, 0), q(10, 120), q(80, 90), q(100, 60)]); expect(Math.sign(signedArea(at.now()[0]))).toBe(Math.sign(signedArea(c)));
  });
  it('a point given another place takes its handles along, as on the canvas', () => {
    const at = show([round(300)], new Set(['0:2'])); seen.fields.find(f => f.label === 'X').onChange(350);
    expect(at.now()[0].slice(1, 4)).toEqual([{ x: 350, y: 300, on: false }, { x: 350, y: 0, on: true }, { x: 350, y: -300, on: false }]); expect(at.now()[0][0]).toEqual(q(0, 300));
  });
  it('a glyph that was taken out of the font is no colour letter any more, and no layer', () => {
    const layers = [{ glyph: 'g1', color: 0 }];
    expect(show(ring, new Set(), 'glyph', [{}, { contours: ring }, { meta: { colorLayers: layers } }]).html).toContain('is a colour layer of another glyph');
    expect(show(ring, new Set(), 'glyph', [{}, { contours: ring }, { removed: true, meta: { colorLayers: layers } }]).html).not.toContain('is a colour layer of another glyph');
    expect(show(ring, new Set(), 'glyph', [{}, { contours: ring, meta: { colorLayers: [{ glyph: 'gone', color: 0 }] } }, { name: 'gone', removed: true }]).html).toContain('This glyph is missing');
  });
});

it('mirrored shapes keep their way round, a mirrored stretch of one does not turn it', () => {
  const m = makeMatrix({ sx: -1, ox: 0, oy: 0 }); const c = round(100); const all = new Set(c.map((_, i) => `0:${i}`));
  expect(Math.sign(signedArea(transformShapes([c], all, m)[0]))).toBe(Math.sign(signedArea(c)));
  const part = transformShapes([c], new Set(['0:0']), m)[0]; expect(part.map(p => p.on)).toEqual(c.map(p => p.on)); expect(part[2]).toBe(c[2]);
  expect([...mirroredKeys([c], new Set(['0:0', '0:2']), m)]).toEqual(['0:0', '0:2']); // (its other points stay: the shape was not turned)
  expect(transformShapes([c], all, makeMatrix({ dx: 5 }))[0].map(p => p.x)).toEqual(c.map(p => p.x + 5));
});

it('Simplify, Tidy and "Keep the outline tidy" work on the curves of a TrueType font', () => {
  const c = [q(0, 0), q(50, 0), q(100, 0), q(100, 100), q(60, 160, false), q(0, 100)];
  const res = simplifyOutline([c, round(300)], null, 30); expect(res.before).toBe(9); expect(res.after).toBeGreaterThan(3); expect(res.contours[0].some(p => p.x === 50 && p.y === 0)).toBe(false);
  expect(tidyOutline([round(300)]).contours).toHaveLength(1);
  const moved = [c.map((p, i) => (i === 3 ? { ...p, x: 105 } : p))]; expect(settled([c], moved, { neat: true })[0].every(p => Number.isFinite(p.x))).toBe(true);
});

describe('sliders under the arrow keys', () => {
  it('every width of the brush has a next one', () => {
    [1000, 2048].forEach((upm) => {
      const { least, most } = widthRange(upm);
      for (let w = least; w < most; w++) expect(widthByKey('ArrowRight', w, least, most)).toBe(w + 1); expect(widthByKey('ArrowUp', most, least, most)).toBe(most); expect(widthByKey('ArrowLeft', least, least, most)).toBe(least);
    });
    expect(widthByKey('ArrowLeft', 900, 2, 500)).toBe(899); expect(widthByKey('Tab', 40, 2, 500)).toBe(null); expect(atWidth(3, 2, 500)).toBeGreaterThan(atWidth(2, 2, 500));
  });
  it('a curl begins at the first one there is; a strength of 50% reads 50%; bristles begin at two', () => {
    expect([curlByKey('ArrowRight'), curlByKey('ArrowDown'), curlByKey('Tab')]).toEqual([6, -6, 0]);
    expect(Math.round(pictureShown({ opacity: chosenOpacity(0.5) }, true) * 100)).toBe(50); expect(pictureShown({ opacity: chosenOpacity(0.5) }, true)).not.toBe(1);
    const html = renderToString(<BrushAdvanced flat brush={brushById('round')} onChange={none} />); const slide = html.match(/<input[^>]*data-more="hairs"[^>]*>/)[0]; expect(slide).toContain('min="1"'); expect(slide).toContain('aria-valuetext="0"');
  });
});

it('a choice of which none is taken can be reached with Tab', () => {
  const html = (value) => [...renderToString(<Choice label="Ready bends" value={value} options={[['a', 'A'], ['b', 'B']]} onChange={none} />).matchAll(/tabindex="(-?\d)"/gi)].map(m => m[1]);
  expect(html(null)).toEqual(['0', '-1']); expect(html('b')).toEqual(['-1', '0']);
});

it('Enter on the Cancel button of Simplify does not apply it', () => {
  let tree = null; const done = []; const Probe = () => { tree = SimplifyStrip({ amount: 30, before: 9, after: 5, size: { w: 800, h: 600 }, touch: false, onAmount: none, onApply: () => done.push('apply'), onCancel: () => done.push('cancel') }); return null; }; renderToString(<Probe />);
  const press = (button) => tree.props.onKeyDown({ key: 'Enter', stopPropagation: none, target: { closest: () => (button ? {} : null) } });
  press(true); expect(done).toEqual([]); press(false); expect(done).toEqual(['apply']);
});

it('a shape of a hidden layer is not copied without a word: it says why', () => {
  const g0 = font([{}, { contours: [round(100)] }]).glyphs[1]; const id = layersOf(g0).find(l => l.kind === 'ink').id;
  const g = setLayer(g0, id, { hide: true }); const project = font([{}, g]); const calls = [];
  renderToString(<LayersPanel project={project} shown={project} apply={() => { calls.push('a'); return true; }} applyShown={() => { calls.push('s'); return true; }} current={1} pointSel={new Set()} setPointSel={none} onOpenGlyph={none} onPick={none} onTrace={none} onPhoto={none} />);
  const copy = seen.buttons.find(b => b.label === 'Duplicate'); expect(copy).toBeTruthy(); copy.onClick(); expect(calls).toEqual([]); expect(seen.toasts).toEqual(['This layer is hidden.']);
});

it('the sheet of a phone takes the keyboard and keeps it', () => {
  const html = renderToString(<ToolSheet part="pages" tool="points" mode="draw" inText={false} onTool={none} onMode={none} onText={none} onConjuncts={null} display={{}} onDisplay={none} onClose={none} />);
  expect(html).toMatch(/data-dialog-panel[^>]*role="dialog"|role="dialog"[^>]*data-dialog-panel/);
});
