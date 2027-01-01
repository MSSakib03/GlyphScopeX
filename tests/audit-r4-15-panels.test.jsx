// Panels and dialogs of the Studio, fourth look.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';

const seen = vi.hoisted(() => { globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} }; return { buttons: [], fields: [] }; });
vi.mock('react-dom', async (real) => ({ ...await real(), createPortal: (what) => what }));
vi.mock('../src/studio/ui', async (real) => ({ ...await real(), IconBtn: (props) => { seen.buttons.push(props); return <button type="button">{props.label}</button>; } }));
vi.mock('../src/studio/NumberField', () => ({ default: (props) => { seen.fields.push(props); return null; } }));

import ControlBar from '../src/studio/ControlBar';
import { boundsOfContours } from '../src/fontlab/engine/outline';

const P = (x, y) => ({ x, y, on: true }); const L = [[P(100, 0), P(100, 700), P(200, 700), P(200, 100), P(400, 100), P(400, 0)]];
const g = { name: 'L', unicodes: [76], advance: 500, contours: L, components: [], meta: {} }; const project = { upm: 1000, glyphs: [{ name: '.notdef', unicodes: [], contours: [], components: [], advance: 500 }, g], design: { settings: {} } };
const chosen = new Set(L[0].map((_, i) => `0:${i}`));
const WAYS = { 'the docked strip': { docked: true, rowWide: 1400, rowSlot: {} }, 'the Tool tab, where the strip is narrow': { docked: true, rowWide: 700, toolSlot: {} }, 'the row and the sheet of a phone': { docked: false, phone: true, rowSlot: {} } };
/** Presses a flip and gives what the drawing became. */
const flipped = (way, label, tab = {}, tool = 'select') => {
  let now = null; seen.buttons.length = 0; seen.fields.length = 0;
  renderToString(<ControlBar tool={tool} tab={tab} setTab={() => {}} project={project} g={g} contours={L} pointSel={chosen} setPointSel={() => {}} onEdit={(fn) => { now = fn(L); }} display={{}} onDisplay={() => {}} onTool={() => {}} strokes={{}} shape={{}} rapid={{}} pen={{}} pencil={{}} {...WAYS[way]} />);
  const all = seen.buttons.filter(b => b.label === label); expect(all).toHaveLength(1); all[0].onClick(); return now;
};
describe('a flip in the options of the tool', () => {
  beforeEach(() => { seen.buttons.length = 0; });
  Object.keys(WAYS).forEach((way) => {
    it(`${way}: the shape stays where it is`, () => {
      const box = boundsOfContours(L); const across = flipped(way, 'Flip across'); expect(boundsOfContours(across)).toEqual(box); expect(across.flat().map(p => [p.x, p.y])).toEqual(expect.arrayContaining([[400, 700], [300, 700], [100, 100]]));
      const up = flipped(way, 'Flip up and down'); expect(boundsOfContours(up)).toEqual(box); expect(up.flat().map(p => [p.x, p.y])).toEqual(expect.arrayContaining([[200, 600], [400, 600]]));
    });
    it(`${way}: about the point that was marked, the usual one too`, () => {
      expect(boundsOfContours(flipped(way, 'Flip across', { origin: 'bl' }))).toMatchObject({ xMin: -200, xMax: 100 }); expect(boundsOfContours(flipped(way, 'Flip across', { origin: 'tr' }))).toMatchObject({ xMin: 400, xMax: 700 }); expect(boundsOfContours(flipped(way, 'Flip up and down', { origin: 'tr' }))).toMatchObject({ yMin: 700, yMax: 1400 });
    });
    it(`${way}: the Rotate tool goes about its own point`, () => {
      expect(boundsOfContours(flipped(way, 'Flip across', { origin: 'bl' }, 'rotate'))).toEqual(boundsOfContours(L)); expect(boundsOfContours(flipped(way, 'Flip across', { turnAt: 'bl' }, 'rotate'))).toMatchObject({ xMin: -200, xMax: 100 });
    });
  });
  it('place and size keep their own point, the bottom left corner', () => {
    flipped('the docked strip', 'Flip across'); expect(seen.fields.filter(f => f.label === 'X' || f.label === 'Y').map(f => f.value)).toEqual([100, 0]);
    let now = null; renderToString(<ControlBar tool="select" tab={{}} setTab={() => {}} project={project} g={g} contours={L} pointSel={chosen} setPointSel={() => {}} onEdit={(fn) => { now = fn(L); }} display={{}} onDisplay={() => {}} strokes={{}} docked rowWide={1400} rowSlot={{}} />); seen.fields.filter(f => f.label === 'W').at(-1).onChange(600); expect(boundsOfContours(now)).toMatchObject({ xMin: 100, xMax: 700, yMin: 0 });
  });
});
describe('a turn typed in the options of the tool', () => {
  const turned = (way, deg, tab = {}, tool = 'select') => {
    let now = null; seen.fields.length = 0;
    renderToString(<ControlBar tool={tool} tab={tab} setTab={() => {}} project={project} g={g} contours={L} pointSel={chosen} setPointSel={() => {}} onEdit={(fn) => { now = fn(L); }} display={{}} onDisplay={() => {}} onTool={() => {}} strokes={{}} shape={{}} rapid={{}} pen={{}} pencil={{}} {...WAYS[way]} />);
    const all = seen.fields.filter(f => f.label === '↻'); expect(all.length).toBeGreaterThan(0); all[0].onChange(deg); const b = boundsOfContours(now); return Object.fromEntries(Object.entries(b).map(([k, v]) => [k, Math.round(v)]));
  };
  ['the docked strip', 'the row and the sheet of a phone'].forEach((way) => {
    it(`${way}: the shape turns where it stands`, () => {
      expect(turned(way, 90)).toMatchObject({ xMin: -100, xMax: 600, yMin: 200, yMax: 500 }); expect(turned(way, 180)).toMatchObject({ xMin: 100, xMax: 400, yMin: 0, yMax: 700 });
    });
    it(`${way}: about the point that was marked`, () => { expect(turned(way, 90, { origin: 'bl' })).toMatchObject({ xMin: -600, xMax: 100, yMin: 0, yMax: 300 }); });
  });
});
