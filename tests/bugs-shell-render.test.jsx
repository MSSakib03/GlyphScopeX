import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import * as opentype from 'opentype.js';
import { makeTestFontBuffer } from './fixture.js';
import { openProject } from '../src/fontlab/engine/project.js';

const seen = vi.hoisted(() => ({ menus: null }));
vi.mock('../src/studio/ui', async (real) => { const ui = await real(); return { ...ui, MenuBar: (props) => { seen.menus = props.menuItems; return null; } }; });
vi.mock('../src/studio/trail', () => ({ trail: { back() {}, forward() {}, list: () => [], record() {} }, useTrail: () => ({ behind: null, ahead: null }), useBackCloses() {} }));
const { default: StudioEditor } = await import('../src/studio/StudioEditor.jsx');
const { default: StudioHome } = await import('../src/studio/StudioHome.jsx');
const { CommandList } = await vi.importActual('../src/studio/ui');
const { default: CommandPalette } = await import('../src/studio/CommandPalette.jsx');

const api = async (more = {}) => { const project = await openProject(makeTestFontBuffer(), { parseCff: (b) => opentype.parse(b) }); return { doc: { id: 'd', name: 'Test', project, past: [], future: [], original: new ArrayBuffer(1) }, apply() {}, undo() {}, redo() {}, jump() {}, saved: true, saveError: null, retrySave() {}, revert() {}, selectionRef: { current: null }, uiRef: { current: null }, resumedUi: null, projects: [], leaving: null, ...more }; };
const html = (docApi) => renderToString(<StudioEditor docApi={docApi} onHome={() => {}} />);

describe('the Studio window', () => {
  it('draws, with real separators and headings in the menus', async () => {
    expect(html(await api())).toContain('Saved on this device');
    const all = Object.values(seen.menus).flat();
    all.forEach(c => expect(!!c.sep || !!c.heading || (typeof c.run === 'function' && !!c.label)).toBe(true));
    expect(seen.menus.view.some(c => c.sep)).toBe(true); expect(seen.menus.contour[0].label).toBe('Make corner points'); expect(seen.menus.contour.some(c => c.heading === 'Tools')).toBe(true); /* (what the menu is named after comes first) */ expect(seen.menus.glyph.some(c => c.heading)).toBe(false);
    const list = renderToString(<CommandList items={seen.menus.view} ctx={{}} />);
    expect(list).toContain('role="separator"'); expect(list).toContain('role="menuitemcheckbox" aria-checked="true"');
  });
  it('says when the project is not saved', async () => { expect(html(await api({ saved: false, saveError: { message: 'full' } }))).toContain('Not saved'); });
  it('draws each kind of tab', async () => {
    const tabs = [{ id: 'progress', type: 'progress' }, { id: 'font', type: 'font' }, { id: 't', type: 'text', text: '/?', mode: 'draw' }, { id: 'kerning', type: 'kerning' }];
    const ui = (active) => ({ tabs, active, current: 2, tool: 'points', inspector: true, map: true, preview: true, lastTools: {}, display: { fill: true, points: true, metrics: true, kerning: true }, snap: true });
    for (const id of ['font', 't', 'kerning']) expect(html(await api({ resumedUi: ui(id) }))).toContain('role="tabpanel"');
  });
  it('the start page and the palette draw', async () => {
    const page = renderToString(<StudioHome fontList={[]} projects={[{ id: 'a', name: '𞤀dlam', glyphCount: 3 }]} busy="a" />);
    expect(page).toContain('aria-busy="true"');
    expect(renderToString(<StudioHome fontList={[]} projects={[{ id: 'a', name: '😀 font' }]} busy={false} />)).toContain('😀</span>');
    expect(renderToString(<CommandPalette commands={[{ id: 'x', label: 'Do it', run() {} }]} ctx={{}} project={null} />)).toContain('aria-activedescendant="palette-0"');
  });
});
