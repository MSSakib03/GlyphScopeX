import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import * as opentype from 'opentype.js';
import { createFont, METRIC_PRESETS } from '../src/fontlab/engine/newFont.js';
import { setSource } from '../src/fontlab/engine/source.js';
import { setOutline, setOS2, transformGlyphs, renameFamily } from '../src/fontlab/engine/edits.js';
import { drawGroups } from '../src/studio/drawingOrder.js';
import { parseCodePoints, parseGlyphList } from '../src/studio/glyphSets.js';
import Inspector from '../src/studio/Inspector.jsx';
import ProgressTab from '../src/studio/ProgressTab.jsx';
import AreaShell from '../src/studio/AreaShell.jsx';
import InfoTab from '../src/studio/InfoTab.jsx';
import MastersPage from '../src/studio/MastersPage.jsx';
import StylesTab from '../src/studio/StylesTab.jsx';
import SetUpColumn from '../src/studio/SetUpColumn.jsx';
import NewFontWizard from '../src/studio/NewFontWizard.jsx';

const h = React.createElement; const none = () => {};
const text = (el) => renderToString(el).replace(/<!-- -->/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const box = [[{ x: 50, y: 0, on: true }, { x: 50, y: 500, on: true }, { x: 350, y: 500, on: true }, { x: 350, y: 0, on: true }]];
const make = () => createFont({ family: 'T', metrics: METRIC_PRESETS.latin, cps: [0x61, 0x62, 0x63], opentype });
const gidOf = (p, ch) => p.glyphs.findIndex(g => g.unicodes.includes(ch.codePointAt(0)));
const draw = (p, chars, advance) => [...chars].reduce((q, ch) => { const r = setOutline(q, gidOf(q, ch), { contours: box }); return advance ? { ...r, glyphs: r.glyphs.map((g, i) => (i === gidOf(q, ch) ? { ...g, advance } : g)) } : r; }, p);
const docOf = (project) => ({ id: 'd', name: 'T', project, past: [], future: [], original: null });

describe('the inspector', () => {
  const show = (p, sel, current = null) => renderToString(h(Inspector, { doc: docOf(p), apply: none, undo: none, redo: none, jump: none, current, pointSel: new Set(), setPointSel: none, gridSel: new Set(sel), onFontTab: true, onOpenGlyph: none }));
  it('leaves out selected glyphs that undo took away', async () => {
    const p = await make(); const n = p.glyphs.length;
    expect(show(p, [1, 2, n + 3, n + 4])).toContain('2 glyphs');
    expect(() => show(p, [n + 3, n + 4])).not.toThrow();
  });
  it('has one tab stop in the origin grid, and says which flag is set', async () => {
    const p = draw(await make(), 'a'); const kept = new Map(); vi.stubGlobal('localStorage', { getItem: k => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) });
    const at = (tab) => { kept.set('gsx-studio-side', tab); return show(p, [gidOf(p, 'a')], gidOf(p, 'a')); }; const html = at('edit'); const glyph = at('glyph'); vi.unstubAllGlobals();
    expect(html.match(/role="radio"[^>]*tabindex="0"/gi)).toHaveLength(1);
    expect(glyph).toMatch(/aria-label="No flag" aria-pressed="true"/); expect(html).not.toContain('No flag');
  });
  it('changes an accented letter once when its letter changes with it', async () => {
    let p = draw(await make(), 'a'); const a = gidOf(p, 'a'); const b = gidOf(p, 'b');
    p = setOutline(p, b, { contours: [], components: [{ glyph: a, a: 1, b: 0, c: 0, d: 1, dx: 5, dy: 20 }] });
    expect(transformGlyphs(p, [a, b], { dy: 10 }).glyphs[b].components[0].dy).toBe(20);
  });
});

describe('typed code points', () => {
  it('reads codes and characters, and refuses the rest', () => {
    const cps = (s, had) => parseCodePoints(s, had).cps;
    expect(cps('0995, U+996 uni0997')).toEqual([0x995, 0x996, 0x997]);
    expect(cps('ক')).toEqual([0x995]); expect(cps('A')).toEqual([0x41]); expect(cps(',')).toEqual([0x2C]); expect(cps('')).toEqual([]);
    expect(cps('0')).toEqual([0x30]); // one character is that character
    for (const s of ['0000', 'D800', '110000', '0A', 'কখ', 'zz']) expect(parseCodePoints(s).bad, s).not.toBeNull();
    expect(cps('000D 0041', [0x0D])).toEqual([0x0D, 0x41]);
  });
  it('makes no glyph name that kerning reads as a pair or a group', () => {
    expect(parseGlyphList('/x|y /@a /a.alt', { glyphs: [] }).map(x => x.name)).toEqual(['a.alt']);
  });
});

describe('progress', () => {
  const show = (p, more = {}) => text(h(ProgressTab, { project: p, apply: none, doc: { ...docOf(p), ...more }, issues: [], groups: drawGroups(p), onGo: none, onAddChars: none }));
  it('words the last letter for one, then goes on past spacing once that is done', async () => {
    const p = await make();
    expect(show(draw(p, 'ab'))).toContain('The last one left to draw.');
    expect(show(draw(p, 'abc'))).toMatch(/Next Space them/);
    expect(show(draw(p, 'abc', 400))).toMatch(/Next Kern the pairs/);
    expect(show(draw(p, 'abc'), { original: new ArrayBuffer(4) })).toMatch(/Next Kern the pairs/);
  });
});

describe('pages', () => {
  it('Font info falls back to the names when the axes page is gone, and shows upright guides', async () => {
    const p = setSource(await make(), { settings: { guides: [{ x: 120, label: 'Stem' }, { y: 500, label: 'Top' }] } });
    const page = (name, q = p) => text(h(InfoTab, { project: q, apply: none, compiled: { family: 'T' }, tab: { page: name }, setTab: none }));
    expect(renderToString(h(AreaShell, { area: 'info', project: p, tab: { type: 'info', page: 'axes' }, onPart: none }))).toMatch(/data-part-link="info:names" aria-current="page"/);
    expect(page('scripts')).toContain('x 120'); expect(page('scripts')).toContain('y 500');
    for (const name of ['class', 'colors', 'notes']) expect(page(name).length).toBeGreaterThan(100);
  });
  it('Styles lists a Thin project', async () => {
    const p = renameFamily(setOS2(draw(await make(), 'abc'), { usWeightClass: 100 }), 'T', 'Thin');
    expect(text(h(StylesTab, { project: p, doc: docOf(p), tab: {}, setTab: none }))).toContain('Thin');
  });
  it('Masters and the new font screens render', async () => {
    expect(text(h(MastersPage, { project: await make(), apply: none }))).toContain('Add a master');
    expect(text(h(NewFontWizard, {}))).toContain('New font');
    const f = { family: '', begin: 'svg', start: null, svgs: [1], fontList: [], cps: [1, 2, 3, 4, 5], lacks: null, busy: false };
    const set = (more) => renderToString(h(SetUpColumn, { f: { ...f, ...more }, at: 'Latn', page: null, lines: [['characters', 'Characters', '5']] }));
    expect(set()).toContain('1 file'); expect(set()).toContain('Create the font'); expect(set({ begin: 'empty' })).toContain('Create and draw');
    expect(set({ lacks: 'Choose the SVG files first.' })).toMatch(/disabled=""[^>]*>Create the font/);
  });
});
