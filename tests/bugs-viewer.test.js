import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as opentype from 'opentype.js';
import JSZip from 'jszip';
import {
  DEFAULT_SETTINGS, clippedSides, glyphOverflow, fillScale, fitScale, moveInside, onCanvas, roomyCanvas, matchGlyphs,
  fileNameWithEnd, sanitizeFileName, getGlyphInfo, buildGlyphExport,
} from '../src/utils/utils';
import { buildIconPack } from '../src/utils/iconPack';

const box = (x1, y1, x2, y2) => {
  const p = new opentype.Path();
  p.moveTo(x1, y1); p.lineTo(x2, y1); p.lineTo(x2, y2); p.lineTo(x1, y2); p.close();
  return p;
};
const entry = (path, extra = {}) => ({
  index: 1, unicode: 65, name: 'A', glyph: new opentype.Glyph({ name: 'A', unicode: 65, advanceWidth: 600, path }),
  fontMetrics: { ascender: 800, descender: -200, unitsPerEm: 1000 }, ...extra,
});
const S = { ...DEFAULT_SETTINGS, translateX: 0, translateY: 0, positioning: 'center' };

describe('fitting glyphs to the canvas', () => {
  const square = entry(box(0, 0, 700, 700));
  it('Auto fit keeps turned and stroked glyphs inside', () => {
    [{ rotate: 45 }, { padding: 0, strokeWidth: 8, renderMode: 'outline' }, { padding: 0, strokeWidth: 5, rotate: 30 }].forEach((patch) => {
      const st = { ...S, ...patch };
      expect(clippedSides(square, { ...st, scale: fillScale(square, st) })).toEqual([]);
    });
    expect(fillScale(square, S)).toBe(1.42); // upright, as before
    expect(fillScale(entry(new opentype.Path()), S)).toBeNull();
  });
  it('Max size makes room for the position and the turn, and keeps the glyph size', () => {
    [[entry(box(100, 0, 300, 1300)), { ...S, positioning: 'metrics' }], [entry(box(0, 0, 2500, 300)), { ...S, rotate: 90 }], [entry(box(0, 0, 3000, 3000)), { ...S, positioning: 'baseline' }]].forEach(([g, settings]) => {
      expect(clippedSides(g, settings)).not.toEqual([]);
      const { width, height } = roomyCanvas([{ g, settings }], settings.canvasWidth, settings.canvasHeight);
      const after = onCanvas(settings, width, height);
      expect(clippedSides(g, after)).toEqual([]);
      expect(after.scale * Math.min(width, height)).toBeCloseTo(settings.scale * Math.min(settings.canvasWidth, settings.canvasHeight), 0);
    });
  });
  it('Shrink to fit reaches the smallest scale the field takes', () => {
    const wide = entry(box(0, 0, 14000, 700));
    const scale = fitScale(wide, S);
    expect(scale).toBeGreaterThan(0.01);
    expect(clippedSides(wide, { ...S, scale })).toEqual([]);
  });
  it('Move inside goes the right way when the glyph reaches past both edges', () => {
    const g = entry(box(0, 0, 1027, 500));
    const st = { ...S, scale: 1, padding: 0, translateX: 0.45 };
    const o = glyphOverflow(g, st);
    expect(o.left).toBeGreaterThan(0);
    expect(o.right).toBeGreaterThan(1.5);
    const move = moveInside(g, st);
    expect(move).not.toBeNull();
    expect(clippedSides(g, { ...st, ...move })).toEqual([]);
  });
});

describe('a newer version of a font', () => {
  it('matches glyphs by name, then by character', () => {
    const g = (index, name, unicode) => ({ index, name, unicode });
    const to = matchGlyphs([g(0, '.notdef'), g(1, 'A', 65), g(2, 'B', 66), g(3, 'gone')], [g(0, '.notdef'), g(1, 'new'), g(2, 'A', 65), g(3, 'uni0042', 66)]);
    expect([...to]).toEqual([[0, 0], [1, 2], [2, 3]]);
  });
});

describe('names and exports', () => {
  it('never cuts the end of a file name', () => {
    const long = `${'A'.repeat(130)}-SemiBold`;
    expect(fileNameWithEnd(long, '.ttf')).toMatch(/\.ttf$/);
    expect(fileNameWithEnd(long, ' (2).ttf')).toMatch(/ \(2\)\.ttf$/);
    expect(fileNameWithEnd(long, ' (2).ttf').length).toBeLessThanOrEqual(120);
    expect(fileNameWithEnd('Font-Bold', '.otf')).toBe(sanitizeFileName('Font-Bold.otf'));
  });
  const colour = entry(new opentype.Path(), {
    colorLayers: [{ glyph: entry(box(0, 0, 500, 500)).glyph, paletteIndex: 0 }, { glyph: entry(box(100, 100, 200, 200)).glyph, paletteIndex: 0xFFFF }],
    palettes: [['#000000ff']],
  });
  it('measures a colour glyph by its layers', () => {
    const metrics = Object.fromEntries(getGlyphInfo(colour).metrics);
    expect(metrics['Bounding box']).toBe('0, 0 → 500, 500');
    expect(metrics.Contours).toBe(2);
  });
  it('keeps a black layer black in icons; only the text-colour layer follows the text', () => {
    const { svg } = buildGlyphExport(colour, S, { currentColor: true });
    expect(svg).toContain('fill="#000000"');
    expect(svg.match(/currentColor/g)).toHaveLength(1);
  });
  it('names a class that exists in the icon pack README', async () => {
    const none = entry(box(0, 0, 500, 500), { index: 0, unicode: undefined, name: '.notdef' });
    const blob = await buildIconPack({ glyphs: [none, entry(box(0, 0, 500, 500), { name: 'home' })], getSettings: () => S, fontName: 'T', family: 'T', woff2: new ArrayBuffer(4) });
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    expect(await zip.file('T icons/README.txt').async('string')).toContain('class="icon-home"');
  });
});

describe('fonts kept on this device', () => {
  let data;
  beforeEach(() => {
    data = new Map();
    // The little of IndexedDB that the font store uses
    const request = (value) => ({ result: value });
    const store = {
      put: (r) => { data.set(r.key, r); return request(r.key); }, delete: (k) => { data.delete(k); return request(); }, clear: () => { data.clear(); return request(); },
      getAll: () => request([...data.values()]), getAllKeys: () => request([...data.keys()]),
    };
    const db = { transaction: () => { const t = { objectStore: () => store }; setTimeout(() => t.oncomplete?.(), 0); return t; } };
    vi.stubGlobal('indexedDB', { open: () => { const r = { result: db }; setTimeout(() => r.onsuccess(), 0); return r; } });
    const kept = new Map();
    vi.stubGlobal('localStorage', { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v), removeItem: (k) => kept.delete(k) });
    vi.resetModules();
  });
  afterEach(() => vi.unstubAllGlobals());
  const font = (byte, extra = {}) => ({ fileName: 'a.ttf', fileSize: 4, sourceFormat: 'ttf', buffer: new Uint8Array([byte, 0, 0, 0]).buffer, ...extra });
  const bytes = () => [...data.values()].map(r => new Uint8Array(r.buffer)[0]);

  it('writes a new version of a font with the same name and size', async () => {
    const { syncStoredFonts, saveStoredFontsNow } = await import('../src/utils/fontStore');
    await syncStoredFonts([font(1)], null);
    await syncStoredFonts([font(2)], null);
    expect(bytes()).toEqual([2]);
    saveStoredFontsNow([font(3)], null); // the page closes right after
    expect(bytes()).toEqual([3]);
    await syncStoredFonts([], null);
    expect(data.size).toBe(0);
  });
  it('does not write a font again that has not changed, also after a restore', async () => {
    data.set('a.ttf|4|ttf', { key: 'a.ttf|4|ttf', ...font(1) });
    const { loadStoredFonts, syncStoredFonts } = await import('../src/utils/fontStore');
    const { fonts } = await loadStoredFonts();
    const before = data.get('a.ttf|4|ttf');
    await syncStoredFonts([{ ...font(1), buffer: fonts[0].buffer }], null);
    expect(data.get('a.ttf|4|ttf')).toBe(before);
  });
  it('keeps the project a Studio font belongs to, and two projects apart', async () => {
    const { syncStoredFonts, loadStoredFonts } = await import('../src/utils/fontStore');
    await syncStoredFonts([font(1, { projectId: 'p1' }), font(2, { projectId: 'p2' })], null);
    const { fonts } = await loadStoredFonts();
    expect(fonts.map(f => f.projectId)).toEqual(['p1', 'p2']);
    expect(bytes()).toEqual([1, 2]);
  });
});
