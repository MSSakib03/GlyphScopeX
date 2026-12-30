// Handing a font, a project or a picture to another app: offered only where the browser can, and the person has the file whatever the browser says.
import React from 'react';
import { renderToString } from 'react-dom/server';
import * as opentype from 'opentype.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const saved = vi.hoisted(() => []); const said = vi.hoisted(() => []);
vi.mock('file-saver', () => ({ saveAs: (blob, name) => saved.push(name) }));
vi.mock('react-hot-toast', () => { const toast = (words) => { said.push(words); }; toast.dismiss = () => {}; toast.error = (w) => { said.push(w); }; toast.success = () => {}; return { default: toast }; });
import { canShareFile, shareFile } from '../src/utils/shareFile.js';
import { shareOut } from '../src/components/shareOut.jsx';
import ExportDialog from '../src/studio/ExportDialog.jsx';
import { gsxOf, readGsxFile } from '../src/studio/gsxFile.js';
import { openProject } from '../src/fontlab/engine/project.js';
import { makeTestFontBuffer } from './fixture.js';

const parseCff = (b) => opentype.parse(b); const file = { blob: new Blob(['font'], { type: 'font/ttf' }), fileName: 'A.ttf' };
const fail = (name) => () => Promise.reject(Object.assign(new Error(name), { name }));
const browser = (o = {}) => vi.stubGlobal('navigator', { userAgent: 'Mobile', canShare: () => true, share: vi.fn(async () => {}), ...o });
beforeEach(() => { saved.length = 0; said.length = 0; const kept = {}; vi.stubGlobal('localStorage', { getItem: k => kept[k] ?? null, setItem: (k, v) => { kept[k] = v; } }); vi.spyOn(console, 'error').mockImplementation(() => {}); });
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('Sharing a file', () => {
  it('is offered only where the browser shares files, and not in the desktop app', () => {
    browser(); expect(canShareFile('a.ttf', 'font/ttf')).toBe(true); browser({ canShare: undefined }); expect(canShareFile('a.ttf')).toBe(false); browser({ canShare: ({ files }) => files[0].type === 'image/png' }); expect([canShareFile('a.ttf', 'font/ttf'), canShareFile('a.png', 'image/png')]).toEqual([false, true]);
    browser({ canShare: () => { throw new TypeError('x'); } }); expect(canShareFile('a.ttf')).toBe(false); browser({ userAgent: 'GlyphScopeX Electron/39' }); expect(canShareFile('a.ttf')).toBe(false);
  });
  it('hands on the very file, with its name and type', async () => {
    browser(); const onDone = vi.fn(); expect(await shareOut(file, { onDone })).toBe('shared'); const [{ files }] = navigator.share.mock.calls[0]; expect([files[0].name, files[0].type, await files[0].text()]).toEqual(['A.ttf', 'font/ttf', 'font']); expect(onDone).toHaveBeenCalledOnce(); expect(saved).toEqual([]);
  });
  it('asks for one more press when building took too long, and shares then', async () => {
    browser({ userActivation: { isActive: false } }); const onDone = vi.fn(); expect(await shareOut(file, { onDone })).toBe('press'); expect(navigator.share).not.toHaveBeenCalled(); expect(onDone).not.toHaveBeenCalled();
    const words = said[0]({ id: 1 }); expect(renderToString(words).replace(/<!-- -->/g, '')).toContain('A.ttf is ready.'); await words.props.children[1].props.onClick(); await Promise.resolve(); expect(navigator.share).toHaveBeenCalledOnce(); await vi.waitFor(() => expect(onDone).toHaveBeenCalledOnce());
    browser({ share: fail('NotAllowedError') }); expect(await shareFile(file.blob, 'A.ttf')).toBe('press');
  });
  it('downloads what the browser refuses, and does not offer that kind again', async () => {
    browser({ share: fail('NotAllowedError') }); expect(await shareOut(file, { again: true })).toBe('refused'); expect(saved).toEqual(['A.ttf']); expect(canShareFile('b.ttf')).toBe(false); expect(canShareFile('b.png')).toBe(true);
  });
  it('says nothing and saves nothing when the person closes the sheet', async () => {
    browser({ share: fail('AbortError') }); const onDone = vi.fn(); expect(await shareOut(file, { onDone })).toBe('closed'); expect([saved, said, onDone.mock.calls]).toEqual([[], [], []]); expect(canShareFile('b.ttf')).toBe(true);
  });
  it('has its button in the Export window only there', async () => {
    const project = await openProject(makeTestFontBuffer(), { parseCff }); const draw = () => renderToString(<ExportDialog doc={{ id: 'x', project }} issues={[]} onClose={() => {}} onShowProblems={() => {}} />).replace(/<!-- -->/g, '');
    browser(); expect(draw()).toMatch(/> Share<\/button>/); browser({ canShare: undefined }); expect(draw()).not.toMatch(/> Share<\/button>/);
  });
  it('makes the same project file as the download', async () => {
    const project = await openProject(makeTestFontBuffer(), { parseCff }); const { blob, fileName } = await gsxOf({ name: 'My: font', sourceName: 'a.ttf', project, original: makeTestFontBuffer() }); expect(fileName).toBe('My- font.gsx');
    const back = await readGsxFile(new File([blob], fileName), { parseCff }); expect(back.name).toBe('My: font'); expect(back.sourceName).toBe('a.ttf'); expect(back.project.glyphs.map(g => [g.name, g.contours, g.advance])).toEqual(project.glyphs.map(g => [g.name, g.contours, g.advance])); expect(back.original.byteLength).toBe(makeTestFontBuffer().byteLength);
  });
});
