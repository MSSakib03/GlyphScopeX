// One scale of writing and of what is pressed on every page of the Studio (styles.js). The drawing screen has its own, denser one.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { keyGroups, findKeys } from '../src/studio/keyList.js';
import { LINE_TOOLS, TOOLS, EVERYWHERE } from '../src/studio/tools.js';
import { namesKeys, touchRows } from '../src/studio/traceFlow.js';

const CANVAS = /^(TextTab|StudioEditor|ControlBar|StudioToolbar|CanvasWidgets|CanvasAids|AidsPanel|BrushPanel|BrushPicker|Inspector|LayersPanel|Rulers|StrokeHandles|PenBits|PointAids|DraftLayer|NibDial|PreviewPanel|ui)\.jsx$/;
const pages = ['studio', 'fontlab'].flatMap(d => fs.readdirSync(new URL(`../src/${d}`, import.meta.url)).filter(f => f.endsWith('.jsx') && !CANVAS.test(f)).map(f => [f, fs.readFileSync(new URL(`../src/${d}/${f}`, import.meta.url), 'utf8')]));
describe('the pages', () => {
  it('write in 11, 12, 14 px and larger, nothing between and nothing smaller', () => { pages.forEach(([f, s]) => expect([f, ...(s.match(/\btext-\[(?!11px)[\d.]+px\]/g) || [])]).toEqual([f])); });
  it('have buttons of one height', () => { pages.forEach(([f, s]) => expect([f, ...(s.match(/<button\b[^>]*?className="[^"]*\bh-(7|9)\b/g) || []).map(x => x.slice(-30))]).toEqual([f])); });
});
describe('the list of keys', () => {
  it('is made of the commands and the tools as they are', () => { const g = keyGroups([{ id: 'export', label: 'Export font…', menuLabel: 'File', keys: 'Ctrl+E' }, { id: 'undo', label: 'Undo Drew n', menuLabel: 'Edit', keys: 'Ctrl+Z' }, { sep: true }, { id: 'none', label: 'No key', menuLabel: 'File' }]); expect(g[0].name).toBe('Tools'); expect(g[0].rows.map(r => r.id)).toEqual([...TOOLS, ...LINE_TOOLS].filter(t => t.keys).map(t => t.cmd)); expect(g.find(x => x.name === 'Edit').rows).toEqual([{ keys: ['Ctrl+Z'], usual: ['Ctrl+Z'], does: 'Undo', id: 'undo' }]); expect(g.find(x => x.name === 'File').rows).toHaveLength(1); expect(findKeys(g, 'ctrl e').flatMap(x => x.rows).map(r => r.id)).toEqual(['export']); expect(findKeys(g, 'brush')[0].rows[0].keys).toEqual(['B']); });
});
describe('help under a finger', () => { it('names no key', () => { TOOLS.forEach(t => touchRows(t.how).flat().forEach(s => expect([t.id, s, namesKeys(s)]).toEqual([t.id, s, false]))); touchRows(EVERYWHERE).flat().forEach(s => expect(namesKeys(s)).toBe(false)); expect(touchRows([['Click a point', 'select it'], ['Alt-click', 'a corner'], ['Drag a handle', 'resize; Shift keeps proportions']])).toEqual([['Tap a point', 'select it'], ['Drag a handle', 'resize']]); }); });
