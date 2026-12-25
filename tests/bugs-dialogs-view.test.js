import { describe, it, expect, beforeAll } from 'vitest';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import * as opentype from 'opentype.js';
import { makeTestFontBuffer } from './fixture.js';
import { openProject } from '../src/fontlab/engine/project.js';
import { addGlyph, setGlyphProps } from '../src/fontlab/engine/edits.js';
import ActionsDialog from '../src/studio/ActionsDialog.jsx';
import AddGlyphsDialog from '../src/studio/AddGlyphsDialog.jsx';
import ExportDialog from '../src/studio/ExportDialog.jsx';
import GenerateDialog from '../src/studio/GenerateDialog.jsx';
import PicturesDialog from '../src/studio/PicturesDialog.jsx';
import ScriptDialog from '../src/studio/ScriptDialog.jsx';
import TraceSheetDialog from '../src/studio/TraceSheetDialog.jsx';

let p;
const none = () => {};
const show = (D, props) => renderToStaticMarkup(h(D, { project: p, apply: none, onClose: none, ...props }));
beforeAll(async () => {
  p = await openProject(makeTestFontBuffer(), { parseCff: (b) => opentype.parse(b) });
  p = addGlyph(addGlyph(p, { name: 'ka', unicodes: [0x995] }), { name: 'zwnj', unicodes: [0x200C] });
});

describe('dialogs', () => {
  it('are modal dialogs that can hold the focus', () => {
    [[ActionsDialog, { gids: [1] }], [AddGlyphsDialog, { onAdd: none }], [ExportDialog, { doc: { id: 'x', project: p }, issues: [] }], [GenerateDialog], [PicturesDialog, { files: [] }], [ScriptDialog, { selection: [] }], [TraceSheetDialog]]
      .forEach(([D, props]) => expect(show(D, props)).toMatch(/<div tabindex="-1"[^>]* role="dialog" aria-modal="true"/));
  });
  it('count one glyph as one', () => {
    expect(show(ActionsDialog, { gids: [1] })).toContain('Run on 1 glyph<');
    const html = show(ExportDialog, { doc: { id: 'x', project: setGlyphProps(p, 1, { meta: { noExport: true } }) }, issues: [] });
    expect(html).toContain('1 glyph marked “leave out of downloads” is left out.');
  });
  it('offers one stop for Tab in the export formats, where storage is blocked too', () => {
    const was = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw new Error('blocked'); } });
    try { expect(show(ExportDialog, { doc: { id: 'x', project: p }, issues: [] }).match(/role="radio"[^>]*tabindex="0"/g).length).toBe(1); } finally { if (was) Object.defineProperty(globalThis, 'localStorage', was); else delete globalThis.localStorage; }
  });
  it('starts a sheet with no text: the letters are typed, or taken from a quick text that has no invisible ones', () => {
    const html = show(TraceSheetDialog);
    expect(/<textarea[^>]*>([^<]*)</.exec(html)[1]).toBe('');
    expect(html).toContain('aria-label="Quick texts"');
    expect(html).not.toContain('\u200C');
  });
});
