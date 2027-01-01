import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import * as opentype from 'opentype.js';
import { describe, expect, it, vi } from 'vitest';
import { makeTestFontBuffer } from './fixture.js';
import { compileProject, openProject } from '../src/fontlab/engine/project';
import { setOS2, transformGlyphs } from '../src/fontlab/engine/edits';
import { buildVariable, guessDesignSpace } from '../src/fontlab/engine/variable';
import { readSfnt, writeSfnt } from '../src/fontlab/engine/sfnt';
import * as utils from '../src/utils/utils';
import { glyphMeasures, widthDifferences } from '../src/utils/compare';
import { searchGlyphs } from '../src/utils/glyphSearch';
import * as specimen from '../src/utils/specimen';
import { TESTER_DEFAULTS } from '../src/utils/typeTester';

const drawn = vi.hoisted(() => ({ outlines: 0 }));
vi.mock('../src/utils/glyfOutlines', async (load) => {
  const own = await load();
  return { ...own, glyfVariator: (...a) => { const vary = own.glyfVariator(...a); return vary && ((...b) => { drawn.outlines++; return vary(...b); }); } };
});

const root = path.resolve(__dirname, '..');

describe('the desktop window', () => {
  /** main.js run as if installed in `dir`; gives what the window does when the page wants to go to `url`. */
  const windowIn = async (dir) => {
    const on = {}; const require = createRequire(import.meta.url);
    class BrowserWindow {
      static getAllWindows() { return []; }
      constructor() { this.webContents = { setWindowOpenHandler() {}, on: (name, fn) => { on[name] = fn; } }; }
      loadFile(p) { on.page = p; }
      loadURL() {}
      on() {}
    }
    const app = { isPackaged: true, requestSingleInstanceLock: () => true, whenReady: () => Promise.resolve(), on() {} };
    const session = { defaultSession: { setPermissionRequestHandler() {}, setPermissionCheckHandler() {} } };
    const electron = { app, BrowserWindow, shell: { openExternal() {} }, session };
    new Function('require', '__dirname', 'process', fs.readFileSync(path.join(root, 'main.js'), 'utf8'))((id) => (id === 'electron' ? electron : id === './desktop/bridge' ? { startBridge: () => ({ open() {}, pageGone() {} }) } : require(id)), dir, process);
    await new Promise((ok) => { setTimeout(ok); });
    return { page: on.page, allows: (url) => { let stopped = false; on['will-navigate']({ preventDefault: () => { stopped = true; } }, url); return !stopped; } };
  };

  it('lets the page load itself again, also from a folder with a short Windows name', async () => {
    const drive = process.platform === 'win32' ? 'C:' : '';
    for (const folder of ['/tmp/MYNAME~1/app [x]', '/opt/glyph scope']) {
      const dir = `${drive}${folder}`; const at = drive ? `file:///${dir}` : `file://${dir}`;
      const win = await windowIn(dir); const own = new URL(`${at}/dist/index.html`).href; // (as the browser writes it)
      expect(win.page).toBe(path.join(dir, 'dist', 'index.html'));
      expect(win.allows(own)).toBe(true); expect(win.allows(`${own}#studio`)).toBe(true);
      expect(win.allows(new URL(`${at}/dist/other.html`).href)).toBe(false);
      expect(win.allows('file:///etc/passwd')).toBe(false); expect(win.allows('https://example.com/dist/index.html')).toBe(false);
    }
  });
});

describe('Compare', () => {
  it('takes the widths of a variable font set to a style without drawing every glyph', async () => {
    const open = (b) => openProject(b, { parseCff: (x) => opentype.parse(x) });
    const light = setOS2(await open(makeTestFontBuffer()), { usWeightClass: 400 });
    const ids = light.glyphs.map((_, i) => i).filter(i => light.glyphs[i].contours.length);
    const bold = setOS2(transformGlyphs(light, ids, { sx: 1.2 }, { scaleAdvance: true }), { usWeightClass: 700 });
    const font = utils.parseFontBuffer(compileProject(buildVariable([light, bold], { ...guessDesignSpace([light, bold]), instances: [] }).project));
    const cps = [0x41, 0x42, 0x66]; const at = { wght: 550 };
    drawn.outlines = 0;
    const rows = widthDifferences(font, font, cps, [null, at]);
    expect(drawn.outlines).toBe(0);
    expect(rows.map(r => r.a)).toEqual([600, 600, 350]);
    expect(rows.map(r => r.b)).toEqual(cps.map(cp => utils.getVariedGlyph(font, font.charToGlyph(String.fromCodePoint(cp)), at).advanceWidth));
    expect(rows[0].b).toBe(660);
  });

  it('shows the letters of a colour font that are drawn by their layers only', () => {
    const font = utils.parseFontBuffer(makeTestFontBuffer());
    const [A, V, B, f] = [...'AVBf'].map(ch => font.charToGlyphIndex(ch));
    font.tables.colr = { baseGlyphRecords: [{ glyphID: A, firstLayerIndex: 0, numLayers: 2 }, { glyphID: B, firstLayerIndex: 0, numLayers: 1 }], layerRecords: [{ glyphID: f, paletteIndex: 0 }, { glyphID: V, paletteIndex: 1 }] };
    font.tables.cpal = { version: 0, numPaletteEntries: 2, colorRecords: [0xff, 0xff00ff], colorRecordIndices: [0] };
    font.glyphs.get(A).path = new opentype.Path();
    expect(utils.drawnBy(font, A)).toEqual([f, V]);
    expect(utils.drawnBy(font, B)).toEqual([B]); // it has an outline of its own
    const whole = utils.wholeGlyph(font, font.glyphs.get(A), null);
    expect(whole.path.commands).toHaveLength(font.glyphs.get(f).path.commands.length + font.glyphs.get(V).path.commands.length);
    expect(glyphMeasures(font, whole)).toMatchObject({ advance: 600, lsb: 50, width: 500, contours: 2 });
    expect(utils.wholeGlyph(font, font.glyphs.get(B), null)).toBe(font.glyphs.get(B));
  });
});

describe('the Type Tester', () => {
  it('starts, and begins again after Reset, with a text the font can write', () => {
    const font = (chars) => ({ tables: { cmap: { glyphIndexMap: Object.fromEntries(Array.from(chars, (c, i) => [c.codePointAt(0), i + 1])) } }, glyphs: { length: chars.length + 1, get: () => null } });
    const bangla = { fontObj: font('কখগ') }; const latin = { fontObj: font([...new Set(TESTER_DEFAULTS.text)].join('')) };
    expect(specimen.startWith(TESTER_DEFAULTS, bangla)).toMatchObject({ text: 'ক খ গ', pangramKey: 'font', fontSize: TESTER_DEFAULTS.fontSize });
    expect(specimen.startWith(TESTER_DEFAULTS, latin)).toBe(TESTER_DEFAULTS);
    const typed = { ...TESTER_DEFAULTS, text: 'Mine', pangramKey: 'custom' }; expect(specimen.startWith(typed, bangla)).toBe(typed);
  });
});

describe('searching the glyphs', () => {
  it('finds the letters of a font with a symbol map (Wingdings, old Bijoy fonts) by what is typed for them', () => {
    const glyphs = [0xF020, 0xF041, 0xF042, 0xF061, 0xE001].map((unicode, index) => ({ index, unicode, name: `s${index}`, unicodeName: 'Private Use' }));
    const by = { unicode: true, character: true, name: true };
    const found = (term, symbol) => searchGlyphs(glyphs, term, by, false, symbol).glyphs.map(g => g.unicode);
    expect(found('B', true)).toEqual([0xF042]); expect(found('BA!', true)).toEqual([0xF041, 0xF042]);
    expect(found('\uF042', true)).toEqual([0xF042]); expect(found('U+F042', true)).toEqual([0xF042]);
    expect(found('U+0042', true)).toEqual([]); // its code is another
    expect(found('B', false)).toEqual([]); // an icon font: U+F042 is an icon there, no B
  });
});

describe('opening a damaged font', () => {
  it('leaves out a layout table whose lists claim more than any font has, which would fill the memory', () => {
    const scripts = 400; const languages = 1000; const { tables, flavor } = readSfnt(makeTestFontBuffer());
    // every script is the same one, every language in it as well: a few bytes that stand for 400,000 entries
    const script = 10 + 2 + scripts * 6; const language = script + 4 + languages * 6; const v = new DataView(new ArrayBuffer(language + 12));
    v.setUint16(0, 1); v.setUint16(4, 10); v.setUint16(6, language + 8); v.setUint16(8, language + 10);
    v.setUint16(10, scripts); for (let i = 0; i < scripts; i++) v.setUint16(12 + i * 6 + 4, script - 10);
    v.setUint16(script + 2, languages); for (let i = 0; i < languages; i++) v.setUint16(script + 4 + i * 6 + 4, language - script);
    const log = vi.spyOn(console, 'warn').mockImplementation(() => {});
    tables.set('GSUB', new Uint8Array(v.buffer));
    const font = utils.parseFontBuffer(writeSfnt(tables, flavor)); log.mockRestore();
    expect(font.tables.gsub).toBeUndefined(); expect(font.charToGlyphIndex('A')).toBe(2);
    expect(utils.parseFontBuffer(makeTestFontBuffer()).tables.gsub.lookups.length).toBeGreaterThan(0); // a sound one stays
  });
});
