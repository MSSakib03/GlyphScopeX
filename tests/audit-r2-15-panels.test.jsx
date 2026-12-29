// What the second audit of the panels found: a number typed for one point went to the next one pressed on the canvas, a side typed
// at the foot of the canvas lost to its old link, places of marks shown of another master, a locked picture that could be moved.
import { describe, expect, it, vi } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import * as opentype from 'opentype.js';

const seen = vi.hoisted(() => {
  const store = new Map([['gsx-studio-side', 'glyph'], ['gsx-studio-folded', '["+anchors"]']]);
  globalThis.localStorage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) };
  return { fields: [] };
});
vi.mock('../src/studio/NumberField', () => ({ default: (props) => { seen.fields.push(props); return null; } }));

import { keyboardFor } from '../src/editor/numberMath';
import { AnchorsPanel } from '../src/studio/GlyphPanels';
import LayersPanel from '../src/studio/LayersPanel';
import { BrushAdvanced } from '../src/studio/BrushExtras';
import { leaveField } from '../src/studio/tools';
import { setTypedSides, sidesOf } from '../src/studio/sideLinks';
import { moveDepth, withDepth } from '../src/studio/brushMore';
import { spacingPatch } from '../src/studio/glyphStatus';
import { editMaster } from '../src/studio/commands';
import { addLayer, layersOf } from '../src/fontlab/engine/layers';
import { addMaster, masterAsProject, setMasterGlyph } from '../src/fontlab/engine/masters';
import { followMetrics } from '../src/fontlab/engine/metricsExpr';
import { setMeta } from '../src/fontlab/engine/source';
import { setOutline, setSpacing } from '../src/fontlab/engine/edits';
import { placeMarks } from '../src/fontlab/engine/anchors';
import { brushById, cleanBrush } from '../src/fontlab/engine/brushes';
import { createFont, METRIC_PRESETS } from '../src/fontlab/engine/newFont';

const q = (x, y, on = true) => ({ x, y, on });
const box = (x0, x1, y1 = 500) => [[q(x0, 0), q(x0, y1), q(x1, y1), q(x1, 0)]];
const none = () => {};
const font = async (chars) => { let p = await createFont({ family: 'T', metrics: METRIC_PRESETS.latin, cps: [...chars].map(c => c.codePointAt(0)), opentype }); [...chars].forEach((c) => { p = setOutline(p, p.glyphs.findIndex(g => g.unicodes.includes(c.codePointAt(0))), { contours: box(60, 300) }); }); return p; };
const of = (p, c) => p.glyphs.findIndex(g => g.unicodes.includes(c.codePointAt(0)));

describe('a press on the drawing', () => {
  const el = (tag, up = {}, more = {}) => ({ tagName: tag, blur: vi.fn(), closest: (s) => s.split(/,\s*/).map(k => up[k]).find(Boolean) || null, ...more });
  const canvas = el('svg'); const on = el('path', { '[data-stage]': canvas, svg: canvas });
  it('leaves the field where a number is typed before anything is taken hold of', () => {
    const field = el('INPUT', {}, { type: 'text' }); expect(leaveField(on, field)).toBe(true); expect(field.blur).toHaveBeenCalledTimes(1);
    const note = el('TEXTAREA'); expect(leaveField(on, note)).toBe(true);
  });
  it('leaves alone a slider, a field pressed itself, and what has the keys while a button is pressed', () => {
    const slider = el('INPUT', {}, { type: 'range' }); expect(leaveField(on, slider)).toBe(false); expect(slider.blur).not.toHaveBeenCalled();
    const field = el('INPUT', {}, { type: 'text' }); const icon = el('svg', { button: {} });
    expect(leaveField(field, field)).toBe(false); expect(leaveField(el('path', { svg: icon }), field)).toBe(false); expect(leaveField(el('DIV'), field)).toBe(false); expect(leaveField(on, null)).toBe(false); expect(field.blur).not.toHaveBeenCalled();
  });
});

it('a number typed for a linked side at the foot of the canvas takes the place of the link', async () => {
  let p = await font('no'); const n = of(p, 'n'); const o = of(p, 'o');
  p = setMeta(p, [o], { metrics: { l: 'n', r: 'n' } }); const { lsb, rsb } = sidesOf(p, o);
  const typed = setTypedSides(p, o, spacingPatch('lsb', 25, { lsb, rsb })); expect(sidesOf(typed, o)).toMatchObject({ lsb: 25, rsb, links: { l: '', r: 'n' } });
  const later = followMetrics(typed, setSpacing(typed, n, { lsb: 90, rsb: 90 })); expect(sidesOf(later, o).lsb).toBe(25); // (the letter it was linked to changes: the side stays as typed)
  expect(sidesOf(setTypedSides(p, o, spacingPatch('rsb', 33, { lsb, rsb })), o)).toMatchObject({ lsb, rsb: 33, links: { l: 'n', r: '' } });
  p = setMeta(p, [o], { metrics: { w: 'n' } });
  const wide = setTypedSides(p, o, spacingPatch('advance', 777, { lsb, rsb })); expect(wide.glyphs[o].advance).toBe(777); expect(sidesOf(wide, o).links.w).toBe('');
  expect(sidesOf(setTypedSides(p, o, spacingPatch('rsb', 33, { lsb, rsb })), o)).toMatchObject({ lsb, rsb: 33, links: { w: '' } });
});

it('the Anchors panel shows the places of the master in view and moves them there', async () => {
  let p = await font('n\u0301'); const n = of(p, 'n'); const mark = of(p, '\u0301'); const name = p.glyphs[n].name; p = setOutline(p, mark, { contours: [box(-150, -50, 90)[0].map(o => ({ ...o, y: o.y + 560 }))] }); p = placeMarks(p, ['Latn']).project;
  p = addMaster(p, { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', name: 'Weight', default: 400 } }).project; p = setMasterGlyph(p, n, 'Bold', { contours: box(60, 460), advance: 520 });
  const there = masterAsProject(p, 'Bold'); const k = p.anchors.findIndex(c => c.bases[name]); const main = p.anchors[k].bases[name]; const bold = there.anchors[k].bases[name]; expect(bold[0]).toBe(main[0] + 80); // (the letter is wider there)
  seen.fields.length = 0; let next = null;
  renderToString(<AnchorsPanel project={p} apply={() => { throw new Error('not to the main master'); }} seen={there} applySeen={(fn) => { next = editMaster(p, 'Bold', fn).project; return true; }} current={n} />);
  const x = seen.fields.find(f => f.label === 'X'); expect(x.value).toBe(bold[0]); x.onChange(bold[0] + 10); expect(next.anchors[k].bases[name][0]).toBe(main[0] + 10);
});

it('a locked picture stays where it is: its numbers can’t be typed', () => {
  const picture = (lock) => { const g = addLayer({ name: 'a', unicodes: [97], advance: 600, contours: box(0, 100), components: [], meta: {} }, { kind: 'picture', src: 'data:image/png;base64,AA', x: 0, y: 500, w: 400, h: 500, lock }); const p = { upm: 1000, glyphs: [g], names: {}, os2: {}, hhea: {}, raw: {} }; seen.fields.length = 0;
    renderToString(<LayersPanel project={p} shown={p} apply={none} applyShown={none} current={0} pointSel={new Set()} setPointSel={none} onOpenGlyph={none} picPick={layersOf(g).find(l => l.kind === 'picture').id} onPick={none} onTrace={none} onPhoto={none} />); return seen.fields.map(f => !!f.disabled); };
  expect(picture(true)).toEqual([true, true, true, true]); expect(picture(false)).toEqual([false, false, false, false]);
});

it('“Thin when quick” and “Thick downwards” read the number they were given, so that no arrow key is stuck', () => {
  const b = brushById('broad') || brushById('reed');
  ['pressure', 'speed', 'direction'].forEach((from) => { for (let n = 0; n <= 100; n++) expect(Math.round(moveDepth(cleanBrush(withDepth(b, from, n / 100)), from) * 100), `${from} ${n}`).toBe(n); });
});

it('says where “Put back” is: at the top of the card, under “Your own brush” in the Tool tab', () => {
  const b = brushById('reed'); const tab = renderToString(<BrushAdvanced flat brush={b} onChange={none} />); const card = renderToString(<BrushAdvanced brush={b} onChange={none} />);
  expect(tab).toContain('under Your own brush'); expect(tab).not.toContain('at the top'); expect(card).toContain('Put back, at the top');
});

it('a value that can be below 0 can be typed on an iPhone, whose digits have no minus sign', () => {
  const phone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)';
  expect([keyboardFor(-Infinity, phone), keyboardFor(1, phone), keyboardFor(-Infinity, 'Mozilla/5.0 (Linux; Android 15)')]).toEqual(['text', 'decimal', 'decimal']);
});
