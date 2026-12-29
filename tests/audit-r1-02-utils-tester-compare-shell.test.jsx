import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import React from 'react';
import { renderToString } from 'react-dom/server';
import * as opentype from 'opentype.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { makeTestFontBuffer } from './fixture.js';
import { mergeLayout, pairPosSubtables, singleSubtable, writeLayout } from '../src/fontlab/engine/layoutMerge';
import { readSfnt, writeSfnt } from '../src/fontlab/engine/sfnt';
import { writeCmap } from '../src/fontlab/engine/tables/cmap';
import { extractKerningPairs } from '../src/utils/kerning';
import { parseFontBuffer } from '../src/utils/utils';
import { getHarfBuzz, layoutLine, subsetFont } from '../src/utils/hb';
import * as tester from '../src/utils/typeTester';
import { fontEditsKey, takeStoredEdits } from '../src/utils/fontEdits';
import { fontKey } from '../src/utils/fontStore';
import { COMPARE_PREFS_KEY } from '../src/utils/compare';
import CompareStudio from '../src/components/CompareStudio';

const require = createRequire(import.meta.url);

/** The test font with A, V on other characters too, and other GPOS or GSUB tables. */
const fontWith = (codes, more = {}) => {
  const { tables, flavor } = readSfnt(makeTestFontBuffer({ kerning: false }));
  tables.set('cmap', writeCmap(new Map(codes))); Object.entries(more).forEach(([t, d]) => tables.set(t, d));
  return writeSfnt(tables, flavor);
};
const kernOf = (script, l, r, v) => writeLayout('GPOS', [script], [{ tag: 'kern', lookups: [0] }], [{ type: 2, flag: 0, subtables: pairPosSubtables(new Map([[l, [[r, v]]]])) }]);

describe('the kerning list', () => {
  it('has the pairs a font keeps under the script of its letters, whatever script that is', () => {
    // [script tag, two of its letters]: Cherokee, Tifinagh, and Bangla for the newest shapers
    [['cher', 0x13A0, 0x13A1], ['tfng', 0x2D30, 0x2D31], ['bng3', 0x0995, 0x0996]].forEach(([tag, a, b]) => {
      const GPOS = mergeLayout('GPOS', kernOf('DFLT', 2, 3, -80), kernOf(tag, 4, 5, -120), { glyphOffset: 0 });
      const buffer = fontWith([[65, 2], [86, 3], [a, 4], [b, 5]], { GPOS });
      expect(extractKerningPairs(parseFontBuffer(buffer), buffer).pairs, tag).toEqual([{ left: 2, right: 3, value: -80 }, { left: 4, right: 5, value: -120 }]);
    });
  });
});

describe('Type Tester files', () => {
  it('a variable font at its own default says so in CSS, which would else ask for weight 400', () => {
    const font = { tables: { fvar: { axes: [{ tag: 'wght', minValue: 100, defaultValue: 100, maxValue: 900 }] } }, variation: {} };
    expect(tester.cssCoords(font, null)).toEqual({ wght: 100 });
    expect(tester.cssCoords(font, { wght: 650 })).toEqual({ wght: 650 });
    expect(tester.cssCoords({ tables: {} }, null)).toBe(null);
  });
  it('the font inside an SVG draws a sign on its own as the preview does, with its dotted circle', async () => {
    const buffer = fontWith([[0x09BE, 4], [0x25CC, 2]], { GSUB: writeLayout('GSUB', ['bng2'], [{ tag: 'pres', lookups: [0] }], [{ type: 1, subtables: [singleSubtable(new Map([[2, 3]]))] }]) }); const hb = await getHarfBuzz(); const at = { fontSize: 100 };
    const shown = layoutLine(hb, buffer, '\u09BE', at);
    expect(shown.glyphs).toHaveLength(2);
    const cut = await subsetFont(buffer, { unicodes: tester.charactersSet(['\u09BE']) });
    expect(layoutLine(hb, cut, '\u09BE', at)).toMatchObject({ width: shown.width, glyphs: [{ x: shown.glyphs[0].x }, { x: shown.glyphs[1].x }] });
  });
  it('spaced text stands where the preview has it, in either direction (seen in Chrome 142)', () => {
    expect(['left', 'center', 'right'].map(a => tester.spacedTextX(a, 20, 960, 24))).toEqual([20, 502, 984]);
  });
  it('spaced text keeps its contextual alternates, as the preview does', () => {
    const has = new Set(['calt', 'ss01']);
    expect(tester.featureCss({ ss01: 1 }, has, true)).toBe("'calt' 1, 'ss01' 1"); expect(tester.featureCss({}, has)).toBe('');
    expect(tester.featureCss({ calt: 0 }, has, true)).toBe("'calt' 0"); expect(tester.featureCss({}, new Set(['ss01']), true)).toBe('');
  });
  it('knows that Syriac stretching marks are on by themselves', () => {
    expect(tester.featureOn('stch', {})).toBe(true); expect(tester.isShapingFeature('stch')).toBe(true);
    expect(tester.featureString({ stch: 0 })).toBe('stch=0');
  });
});

describe('the glyph changes kept for a font', () => {
  it('stay apart for two Studio projects whose fonts have one name and size; those kept before are still found', () => {
    const f = (projectId, id) => ({ id, fileName: 'Mine-Regular.ttf', fileSize: 900, sourceFormat: 'ttf', projectId, glyphs: [{ index: 1 }, { index: 2 }] });
    const a = f('p1', 1); const b = f('p2', 2); expect(fontEditsKey(a)).toBe(fontKey(a));
    const entry = (i) => ({ overrides: {}, history: [], removed: [i], variations: {} });
    takeStoredEdits([a, b], new Map([[fontEditsKey(a), entry(1)]]), 'metrics');
    expect([a, b].map(x => x.glyphs.length)).toEqual([1, 2]);
    const old = f('p1', 3); takeStoredEdits([old], new Map([['Mine-Regular.ttf|900|ttf', entry(2)]]), 'metrics'); expect(old.glyphs).toEqual([{ index: 1 }]);
  });
});

describe('Compare', () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  const entry = (id, wide) => {
    const box = new opentype.Path(); box.moveTo(50, 0); box.lineTo(300, 0); box.lineTo(300, 500); box.close();
    const glyphs = [new opentype.Glyph({ name: '.notdef', advanceWidth: 500, path: new opentype.Path() }), new opentype.Glyph({ name: 'A', unicode: 65, advanceWidth: wide, path: box })];
    const buffer = new opentype.Font({ familyName: id, styleName: 'Regular', unitsPerEm: 1000, ascender: 800, descender: -200, glyphs }).toArrayBuffer();
    return { id, name: id, fileName: `${id}.otf`, buffer, fontObj: parseFontBuffer(buffer) };
  };
  it('picks the instance a font is set to when two of them have one name', () => {
    vi.stubGlobal('localStorage', { getItem: () => JSON.stringify({ mode: 'coverage' }), setItem() {} });
    const a = entry('A', 600); a.fontObj.variation = {};
    a.fontObj.tables.fvar = { axes: [{ tag: 'wght', minValue: 400, defaultValue: 400, maxValue: 900 }], instances: [700, 800].map(wght => ({ name: { en: 'Bold' }, coordinates: { wght } })) };
    const html = renderToString(<CompareStudio fontList={[a, entry('B', 500)]} variations={{ A: { wght: 800 } }} />);
    expect(html).toContain('<option value="0">Bold</option><option value="1" selected="">Bold</option>');
  });
  it('shows a smaller width with a true minus sign', () => {
    vi.stubGlobal('localStorage', { getItem: (k) => (k === COMPARE_PREFS_KEY ? JSON.stringify({ mode: 'glyphs', glyphFilter: 'different' }) : null), setItem() {} });
    const html = renderToString(<CompareStudio fontList={[entry('Wide', 600), entry('Narrow', 480)]} unicodeBlocks={[{ start: 0, end: 127, name: 'Basic Latin' }]} />);
    expect(html).toContain('>−120</span>');
  });
});

describe('the service worker', () => {
  it('fetches afresh the files that keep their names, not from the browser’s own cache', async () => {
    const on = {}; const asked = [];
    class Request { constructor(url, o) { Object.assign(this, { url }, o); } }
    const cache = { addAll: async (list) => { asked.push(...list); }, add: async (r) => { asked.push(r); } };
    const code = fs.readFileSync('src/sw-template.js', 'utf8').replace('[/* __FILES__ */]', '["./","assets/a-1.js","theme-init.js"]').replace('[/* __GUIDES__ */]', '["guide-img/style.css"]');
    vm.runInNewContext(code, { self: { addEventListener: (name, fn) => { on[name] = fn; } }, caches: { open: async () => cache }, Request, AbortSignal, URL });
    await new Promise((done) => { on.install({ waitUntil: (p) => p.then(done) }); });
    expect(asked.map(r => [r.url || r, r.cache])).toEqual([['./', 'no-cache'], ['assets/a-1.js', undefined], ['theme-init.js', 'no-cache'], ['guide-img/style.css', 'no-cache']]);
  });
  it('gets a new name when only the head of the app’s page changes', () => {
    const { pages } = require('../site/build.js');
    const plugin = require('../vite.config.js').plugins.flat().find(p => p?.name === 'service-worker');
    const made = () => { let source; plugin.generateBundle.call({ emitFile: (f) => { source = f.source; } }, {}, { 'assets/a-1.js': { code: '1' } }); return /glyphscopex-([0-9a-f]{12})/.exec(source)[1]; };
    const was = pages.app.home.description; const before = made();
    expect(made()).toBe(before);
    try { pages.app.home.description = 'Another'; expect(made()).not.toBe(before); } finally { pages.app.home.description = was; }
  });
});
