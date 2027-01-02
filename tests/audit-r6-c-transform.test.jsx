// Sixth round of the deep audit: Transform (letters chosen in the grid, the letter on the canvas, another master) and the scripts'
// `font.transform` and `font.action`, in a font with a design on: they were done to what the letters show, so the design stayed in them for good.
import { it, expect, beforeAll, vi } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';

const seen = vi.hoisted(() => { const store = new Map(); globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => { store.set(k, String(v)); }, removeItem: (k) => { store.delete(k); } }; return { buttons: [], store }; });
vi.mock('../src/studio/ui', async (orig) => { const real = await orig(); const { createElement } = await import('react'); return { ...real, IconBtn: (p) => { seen.buttons.push(p); return createElement(real.IconBtn, p); } }; });

import Inspector from '../src/studio/Inspector';
import { FONTS } from './designs-hand.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { followAll } from '../src/fontlab/engine/follow.js';
import { inkOff } from '../src/fontlab/engine/conjunctBuilder.js';
import { runScript } from '../src/fontlab/engine/scriptApi.js';
import { designedCount, dropDesign, useDesign as putDesign } from '../src/fontlab/engine/designs.js';
import { masterAsProject } from '../src/fontlab/engine/masters.js';
import { addPenMaster, runInMasters } from '../src/studio/masterTools.js';
import * as commands from '../src/studio/commands.js';

beforeAll(async () => { await loadPathOps(); });
const step = (p, fn) => followAll(p, fn(p)); const put = (p, id) => step(p, x => putDesign(x, id, {}).project); const drop = (p, id) => step(p, x => dropDesign(x, id).project);
const plain = () => ({ names: [], raw: {}, ...FONTS.Beng() }); const wide = () => step(plain(), x => addPenMaster(x, { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', name: 'Weight', default: 400 } }, 700).project);
const all = [1, 2, 3, 4, 5]; const bold = (g) => g.meta?.masters?.Bold?.contours; const nil = () => {};
/** The same letters, main and Bold. (`much`: where points were tidied between two changes, the pen of the Bold goes along a line with other points: a little more of its ink differs.) */
const near = (a, b, much = 0.006) => all.forEach((i) => { const [g, h] = [a.glyphs[i], b.glyphs[i]]; expect([g.name, Math.abs(g.advance - h.advance) <= 1, inkOff(g.contours, h.contours) < 0.003, !bold(h) || inkOff(bold(g), bold(h)) < much]).toEqual([g.name, true, true, true]); });
// (what the editor does with a change: `beneath` asks for the drawings under the designs)
const change = (p, master, fn, o) => step(p, x => (commands.editShown ? commands.editShown(x, master, fn, o?.beneath).project : master ? commands.editMaster(x, master, fn).project : fn(x)));
/** The project after a button of Transform is pressed: in the grid (`master` null), or on the canvas with that master shown. */
const pressed = (p, label, { grid = true, master = null, gid = 1 } = {}) => {
  seen.store.set('gsx-studio-side', 'edit'); seen.buttons.length = 0; let q = p; const shown = master ? masterAsProject(p, master) : p; const way = (m) => (fn, _, o) => { q = change(p, m, fn, o); return true; };
  renderToString(<Inspector doc={{ project: p, past: [], future: [] }} apply={way(null)} shown={shown} applyShown={way(master)} undo={nil} redo={nil} jump={nil} current={gid} pointSel={new Set()} setPointSel={nil} gridSel={new Set(grid ? all : [])} onFontTab={grid} onOpenGlyph={nil} />);
  seen.buttons.find(b => b.label === label).onClick(); return q;
};
const script = (p, code) => step(p, (x) => { const r = runScript(x, code); expect(r.error).toBe(null); return r.project; });
const WAYS = {
  'turned in the grid': p => pressed(p, 'Rotate left'), 'flipped in the grid': p => pressed(p, 'Flip up–down'), 'turned on the canvas': p => pressed(p, 'Rotate left', { grid: false }),
  'font.transform': p => script(p, "for (const g of font.glyphs()) if (g.contours.length) font.transform(g.name, { skewX: 12, sy: 0.9 });"), 'font.transform, leaned': p => script(p, "for (const g of font.glyphs()) if (g.contours.length) font.transform(g.name, { skewX: 12 });"),
  'font.action': p => script(p, "font.action('slant', { angle: 10 });"), 'font.action, then tidied, then larger': p => script(p, "font.action('slant', { angle: 10 }); font.action('extrema'); font.transform(1, { sx: 1.1, sy: 1.1 });"),
};
for (const [name, way] of Object.entries(WAYS)) for (const [kind, font] of [['one master', plain], ['a Bold', wide]]) it(`${name}, ${kind}: the design is on what was made, and comes off again`, () => {
  for (const id of ['hollow', 'shadow']) { const p0 = font(); const q = way(put(p0, id)); const want = way(p0); expect(want.glyphs[1].contours).not.toEqual(p0.glyphs[1].contours); expect(designedCount(q)).toEqual({ shown: 5, stale: 0 }); near(drop(q, id), want, /tidied/.test(name) ? 0.01 : undefined); }
});
it('with the Bold shown: the letter turned there only, and the design comes off there as well', () => {
  const p0 = wide(); const turn = p => pressed(p, 'Rotate left', { grid: false, master: 'Bold' }); const q = turn(put(p0, 'hollow')); const want = turn(p0); expect(bold(want.glyphs[1])).not.toEqual(bold(p0.glyphs[1])); near(drop(q, 'hollow'), want);
});
it('an action with the Bold shown', () => {
  const p0 = wide(); const act = p => change(p, 'Bold', q => runInMasters(q, [{ id: 'slant', settings: { angle: 10 } }], all, p).project, { beneath: true }); near(drop(act(put(p0, 'hollow')), 'hollow'), act(p0));
});
