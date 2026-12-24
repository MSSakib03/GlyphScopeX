import { describe, it, expect, beforeAll, afterEach, vi } from 'vitest';
import * as opentype from 'opentype.js';
import { makeTestFontBuffer } from './fixture';
import { openProject, compileProject } from '../src/fontlab/engine/project.js';
import { readSfnt, writeSfnt } from '../src/fontlab/engine/sfnt.js';
import { Writer } from '../src/fontlab/engine/binary.js';
import { kernAsGposFile, kernTableUsed, pairPosSubtables, readLayout, writeLayout } from '../src/fontlab/engine/layoutMerge.js';
import { subsetFont, getHarfBuzz, layoutLine } from '../src/utils/hb.js';
import { extractKerningPairs } from '../src/utils/kerning.js';
import { isRtlParagraph, splitScriptRuns, visualRunOrder } from '../src/utils/scriptRuns.js';
import { readCmap, writeCmap } from '../src/fontlab/engine/tables/cmap.js';
import { glyphIdOf, hasSymbolMap } from '../src/utils/codepoints.js';
import { parseFontBuffer } from '../src/utils/utils.js';
import { parseSubsetCodePoints } from '../src/utils/fontBuild.js';
import { searchGlyphs, typedCodes } from '../src/utils/glyphSearch.js';
import { COLORS_UNSEEN, colorNote } from '../src/utils/typeTester.js';

const [A, V, B] = [2, 3, 4];
let hb;
beforeAll(async () => { hb = await getHarfBuzz(); });
const width = (b, t) => Math.round(layoutLine(hb, b, t, { fontSize: 1000 }).width);
const kernTable = (pairs) => { const w = new Writer(64); w.u16(0).u16(1).u16(0).u16(14 + pairs.length * 6).u16(1).u16(pairs.length).u16(6).u16(0).u16(0); pairs.forEach(([l, r, v]) => w.u16(l).u16(r).i16(v)); return w.toBytes(); };
const pairLookup = (l, r, v) => [{ type: 2, subtables: pairPosSubtables(new Map([[l, [[r, v]]]])) }];
/** The test font with an old 'kern' table (A V -80, A B -30) and GPOS kerning (A V -10) for `scripts` only. */
const kerned = async (scripts) => {
  const { tables, flavor } = readSfnt(compileProject(await openProject(makeTestFontBuffer(), { parseCff: opentype.parse })));
  tables.set('kern', kernTable([[A, V, -80], [A, B, -30]]));
  tables.set('GPOS', writeLayout('GPOS', scripts, [{ tag: 'kern', lookups: [0] }], pairLookup(A, V, -10)));
  return writeSfnt(tables, flavor);
};

describe('kerning in an old table beside GPOS kerning of other scripts', () => {
  it('is kept for the scripts that go by it, in subsets and in the preview', async () => {
    const f = await kerned(['arab']);
    expect(width(f, 'AV')).toBe(1120); expect(width(f, 'AB')).toBe(1170);
    const sub = await subsetFont(f, { unicodes: [65, 66, 86] });
    expect(width(sub, 'AV')).toBe(1120); expect(width(sub, 'AB')).toBe(1170);
    const L = readLayout(readSfnt(kernAsGposFile(f)).tables.get('GPOS'), 'GPOS'); const lookups = (tag) => L.scripts.find(s => s.tag === tag).dflt.features.flatMap(i => L.features[i].lookups);
    expect(lookups('arab')).toEqual([0]); expect(lookups('latn')).toEqual([1]); expect(lookups('DFLT')).toEqual([1]);
  });
  it('is left out where GPOS kerns the script', async () => {
    const f = await kerned(['DFLT', 'latn']);
    expect(kernTableUsed(Object.fromEntries(readSfnt(f).tables))).toBe(false); expect(kernAsGposFile(f)).toBe(f);
    expect(width(f, 'AV')).toBe(1190); expect(width(f, 'AB')).toBe(1200);
  });
  it('is listed in the overview, with where it comes from', async () => {
    const read = (b) => { const { pairs, source } = extractKerningPairs(opentype.parse(b), b); return [source, pairs.map(p => p.value).sort((x, y) => x - y)]; };
    expect(read(await kerned(['arab']))).toEqual(["legacy 'kern' table", [-80, -30]]);
    expect(read(await kerned(['latn']))).toEqual(['GPOS', [-10]]);
  });
});

describe('variable fonts with CFF2 outlines', () => {
  // one triangle for A, with a weight axis
  const FONT = 'T1RUTwAIAIAAAwAAQ0ZGMrlgLYYAAAEgAAAAgUhWQVIAJcjAAAABpAAAAEBjbWFwAA8AtwAAAPgAAAAoZnZhcnzxaJQAAAHkAAAAJGhlYWT7gbgbAAAAjAAAADZoaGVhEjMIygAAAMQAAAAkaG10eAKKADIAAADwAAAABm1heHAAAlAAAAAA6AAAAAYAAQAAAAcR7NilcU1fDzz1CBsD6AAAAACi4ycqAAAAAOa7OGb6r/1nEAAIUQAAAAkAAQABAAAAAAABAAAHPv5OAEMQAPqv+noQAAABAAAAAAAAAAAAAAAAAAAAAQAAUAAAAgAAAlgAMgAyAAAAAAABAAMACgAAAAwADAAAAAAAHAAAAAAAAAABAAAAQQAAAEEAAAABAgAFABMdAAAAYBEdAAAAHBgdAAAAUAwkAAAAAAAyAAEAAAAQAAIAAAAgAAAAKgABAAIAAEAAQADAAMAAAAAAAAACAAIAAAABAAAAAQABAAAAAAABAQEKHAAAHQAAAAASAAAAAgEBBBqLixW9ixX4JPdcJ4wQBvlQB/wk+1zvjBAGAAAAAAEAAAAAABQAAAAAAAAAAAAAAAAAAQAAABwAAQAAAAwAAgABAAIAAAABAAAAAMicAAEAAgAAQABAAMAAwAAAAAABAAAAEAACAAEAFAAAAAh3Z2h0AGQAAAGQAAADhAAAAAAAAg==';
  it('get a true bounding box when an axis is fixed or narrowed (browsers refuse one that is inside out)', async () => {
    const buffer = Uint8Array.from(atob(FONT), c => c.charCodeAt(0)).buffer;
    const box = async (o) => { const head = readSfnt(await subsetFont(buffer, o)).tables.get('head'); const v = new DataView(head.buffer, head.byteOffset); return [36, 38, 40, 42].map(p => v.getInt16(p)); };
    for (const o of [{ all: true, pin: { wght: 900 } }, { unicodes: [65], pin: { wght: 900 } }, { unicodes: [65], ranges: { wght: [100, 400] } }]) {
      const [x1, y1, x2, y2] = await box(o); expect(x2 - x1).toBeGreaterThan(200); expect([y1, y2]).toEqual([0, 700]);
    }
  });
});

describe('text in two directions', () => {
  // the order Chrome draws the characters in, from left to right
  it.each([
    ['world (עברית) 12:30', 'world (תירבע) 12:30'], ['Arial (عربي) 2024', 'Arial (يبرع) 2024'], ['Price (ريال) 50', 'Price (لاير) 50'],
    ['عربي (Arial) 2024', '2024 )Arial( يبرع'], ['עברית Office 50%', 'Office 50% תירבע'], ['A – עברית – B', 'A – תירבע – B'], ['A [עברית 5] B', 'A [5 תירבע] B'],
    ['עברית (world) 12:30 שלום', 'םולש 12:30 )world( תירבע'], ['A עברית 12, 13 B', 'A 13 ,12 תירבע B'], ['A عربي 12 - 13 B', 'A 13 - 12 يبرع B'], ['عربي 50% B', 'B %50 يبرع'], ['A עברית (12) B', 'A )12( תירבע B'],
  ])('%s', (text, drawn) => {
    const rtl = isRtlParagraph(text);
    expect(visualRunOrder(splitScriptRuns(text, rtl)).map(r => (r.rtl ? Array.from(r.text).reverse().join('') : r.text)).join('')).toBe(drawn);
  });
  it('goes by letters for the paragraph, not by digits or signs', () => {
    expect(isRtlParagraph('۱۲ abc')).toBe(false); expect(isRtlParagraph('(1) عربي')).toBe(true); expect(isRtlParagraph('؟ abc')).toBe(true);
  });
});

describe('symbol fonts', () => {
  /** The test font with its letters at U+F041 and so on, as Wingdings has them. */
  const symbolFont = () => {
    const { tables, flavor } = readSfnt(makeTestFontBuffer()); const { map } = readCmap(tables.get('cmap'));
    tables.set('cmap', writeCmap(new Map([...map].map(([cp, g]) => [0xF000 + cp, g])), { symbol: true })); return writeSfnt(tables, flavor);
  };
  it('draw plain letters with their pictures', () => {
    const b = symbolFont(); expect(hasSymbolMap(b)).toBe(true); expect(hasSymbolMap(makeTestFontBuffer())).toBe(false);
    expect(layoutLine(hb, b, 'A V\uF042', { fontSize: 1000 }).glyphs.map(g => g.id)).toEqual([A, 1, V, B]);
    const font = parseFontBuffer(b); expect([0x41, 0xF041, 0x43].map(cp => glyphIdOf(font, cp))).toEqual([A, A, 0]);
  });
  it('are subset by the letters typed', async () => {
    const codes = parseSubsetCodePoints('AC', '', new Set([0xF020, 0xF041, 0xF056]), true); expect([...codes]).toEqual([0xF041, 0x43]);
    expect(layoutLine(hb, await subsetFont(symbolFont(), { unicodes: codes }), 'A', { fontSize: 1000 }).glyphs[0].id).toBeGreaterThan(0);
  });
});

describe('searching letters written as a base and a mark', () => {
  const g = (unicode, extra) => ({ unicode, name: `g${unicode}`, ...extra }); const by = { unicode: true, character: true, name: true };
  const glyphs = [g(0x9A1), g(0x9BC), g(0x9DC), g(0x9AC), g(0x9BE), g(0x9BF), g(0x65), g(0x301), g(0xE9), g(undefined, { seq: '\u09A1\u09BC\u09C1' })];
  const find = (text) => searchGlyphs(glyphs, text, by).glyphs.map(x => x.unicode ?? x.seq);
  it('finds the letter itself', () => {
    expect(find('\u09A1\u09BC')).toEqual([0x9DC]); expect(find('e\u0301')).toEqual([0xE9]);
    expect(find('\u09AC\u09BE\u09A1\u09BC\u09BF')).toEqual([0x9DC, 0x9AC, 0x9BE, 0x9BF]); expect(find('\u09DC\u09C1')).toEqual([0x9DC, '\u09A1\u09BC\u09C1']);
    expect([...typedCodes('\u09A1 \u09A1\u09BC', [0x9A1, 0x9BC, 0x9DC])]).toEqual([0x9A1, 0x9DC]);
    expect([...typedCodes('\u09A1\u09BC', [0x9A1, 0x9BC])]).toEqual([0x9A1, 0x9BC]); // a font without the letter shows its parts
  });
});

describe('a font with shaded and flat colours', () => {
  const file = (version, paints) => { const w = new Writer(64); w.u32(0x00010000).u16(1).u16(0).u16(0).u16(0).tag('COLR').u32(0).u32(28).u32(40); w.u16(version).u16(1).u32(0).u32(0).u16(1).u32(34).u32(0).u32(0).u32(0).u32(0).u32(paints).u16(0); return w.toBytes().buffer; };
  const color = { palettes: [], glyphCount: 1 };
  it('says that the glyph pages show the flat ones', () => {
    expect(colorNote({ buffer: file(1, 3), color })).toMatch(/flat/); expect(colorNote({ buffer: file(1, 0), color })).toBe(''); expect(colorNote({ buffer: file(0, 0), color })).toBe('');
    expect(colorNote({ buffer: file(1, 3), color: null })).toBe(COLORS_UNSEEN);
  });
});

describe('a disk that is full', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('keeps the other fonts and their order, tells which one is missing and tries it again', async () => {
    const data = new Map(); let full = 'DataError'; const request = (value) => ({ result: value });
    const db = { transaction: () => {
      const t = {}; const store = { getAllKeys: () => request([...data.keys()]), getAll: () => request([...data.values()]), delete: (k) => { data.delete(k); return request(); }, put: (r) => { if (full && r.fileName === 'big.ttf') t.error = Object.assign(new Error('no'), { name: full }); else data.set(r.key, r); return request(r.key); } };
      setTimeout(() => (t.error ? t.onabort?.() : t.oncomplete?.()), 0); return Object.assign(t, { objectStore: () => store });
    } };
    vi.stubGlobal('indexedDB', { open: () => { const r = { result: db }; setTimeout(() => r.onsuccess(), 0); return r; } });
    const kept = new Map(); vi.stubGlobal('localStorage', { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v), removeItem: (k) => kept.delete(k) });
    vi.resetModules(); const { syncStoredFonts } = await import('../src/utils/fontStore');
    const fonts = ['big.ttf', 'small.ttf'].map(fileName => ({ fileName, fileSize: 4, sourceFormat: 'ttf', buffer: new ArrayBuffer(4) }));
    await expect(syncStoredFonts(fonts, null)).rejects.toMatchObject({ name: 'StoreFullError', fontNames: ['big.ttf'] });
    expect([...data.values()].map(r => r.fileName)).toEqual(['small.ttf']); expect(JSON.parse([...kept.values()][0]).order).toHaveLength(2);
    full = ''; await syncStoredFonts(fonts, null); expect(data.size).toBe(2);
  });
});

describe('packing WOFF2 in a worker', () => {
  afterEach(() => vi.unstubAllGlobals());
  const load = async (Worker) => { vi.stubGlobal('Worker', Worker); vi.resetModules(); return import('../src/utils/woff2'); };
  it('goes on the page where no worker starts', async () => {
    const throws = await load(class { constructor() { throw new Error('file://'); } }); expect(throws.isWoff2(await throws.sfntToWoff2(makeTestFontBuffer()))).toBe(true);
    const fails = await load(class { constructor() { setTimeout(() => this.onerror({}), 5); } postMessage() {} terminate() {} }); const made = await fails.sfntToWoff2(makeTestFontBuffer());
    expect(fails.isWoff2(made)).toBe(true); expect((await fails.woff2ToSfnt(made)).byteLength).toBeGreaterThan(500);
  });
  it('sends the module once, gives back what the worker made, and can be stopped', async () => {
    const sent = []; let ended = 0;
    const m = await load(class { constructor() { setTimeout(() => this.onmessage({ data: { ready: true } }), 1); } postMessage(j) { sent.push(!!j.source); if (j.bytes.length < 100) setTimeout(() => this.onmessage({ data: { id: j.id, buffer: new ArrayBuffer(j.bytes.length) } }), 3); } terminate() { ended++; } });
    expect((await m.sfntToWoff2(new ArrayBuffer(5))).byteLength).toBe(5); expect((await m.sfntToWoff2(new ArrayBuffer(6))).byteLength).toBe(6); expect(sent).toEqual([true, false]);
    const told = []; m.watchPacking((p) => { told.push(p?.seconds ?? null); p?.stop?.(); });
    await expect(m.sfntToWoff2(new ArrayBuffer(200))).rejects.toMatchObject({ name: 'AbortError' }); expect(told).toEqual([1, null]); expect(ended).toBe(1);
  });
});
