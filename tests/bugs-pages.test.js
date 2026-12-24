import { describe, it, expect } from 'vitest';
import * as opentype from 'opentype.js';
import { createFont, makeMonospaced, METRIC_PRESETS } from '../src/fontlab/engine/newFont.js';
import { getName } from '../src/fontlab/engine/tables/name.js';
import { parseGlyphList, targetSet, languageCoverage, needsDrawing, targetProgress } from '../src/studio/glyphSets.js';
import { drawGroups, nextToDraw } from '../src/studio/drawingOrder.js';
import LANGUAGES from '../src/data/languages.json';

const box = (x1 = 50, x2 = 350) => [[{ x: x1, y: 0, on: true }, { x: x1, y: 500, on: true }, { x: x2, y: 500, on: true }, { x: x2, y: 0, on: true }]];
const glyph = (cp, contours = [], more = {}) => ({ name: `g${cp ?? 'x'}`, unicodes: cp === null ? [] : [cp], advance: 600, contours, components: [], ...more });
const project = (glyphs) => ({ glyphs: [glyph(null, [], { name: '.notdef' }), ...glyphs], upm: 1000, os2: {}, hhea: {} });
const make = (o = {}) => createFont({ family: 'T', metrics: METRIC_PRESETS.latin, cps: [0x61], opentype, ...o });

describe('typed lists of glyphs', () => {
  const list = (text) => parseGlyphList(text, project([])).map(x => x.unicodes[0] ?? x.name);
  it('leaves out code points that are no characters', () => {
    expect(list('U+110000 U+FFFFFF U+D800 U+0995')).toEqual([0x995]);
    expect(list('U+10FFFD-U+FFFFFF')).toEqual([0x10FFFD]);
  });
  it('takes a comma as a character, except between codes and names', () => {
    expect(list(',')).toEqual([0x2C]);
    expect(list('+,-')).toEqual([0x2B, 0x2C, 0x2D]);
    expect(list('U+0995, U+0996,a.sc')).toEqual([0x995, 0x996, 'a.sc']);
  });
  it('reads ranges with spaces and reversed ones, and names like uni0995', () => {
    expect(list('U+0995 - U+0997')).toEqual([0x995, 0x996, 0x997]);
    expect(list('U+0997–U+0995')).toEqual([0x995, 0x996, 0x997]);
    expect(list('uni0995')).toEqual([0x995]);
    expect(list('uniface')).toEqual([...'uniface'].map(c => c.codePointAt(0)));
  });
  it('takes a whole CJK block, and says so when a range is more than a font holds', () => {
    expect(list('U+4E00-U+9FFF')).toHaveLength(0x9FFF - 0x4E00 + 1);
    expect(parseGlyphList('U+4E00-U+9FFF', project([])).cut).toBeUndefined();
    const all = parseGlyphList('U+0000-U+10FFFF', project([]));
    expect(all.cut).toBe(true); expect(all.length).toBeLessThan(65536);
  });
});

describe('what languages need', () => {
  it('asks a Georgian font for no Mtavruli capitals', () => {
    expect(targetSet('lang:ka').cps.some(cp => cp >= 0x1C90 && cp <= 0x1CBF)).toBe(false);
    const letters = [...LANGUAGES.ka[0]].map(ch => glyph(ch.codePointAt(0), box()));
    expect(languageCoverage(project(letters)).supported.map(l => l.code)).toContain('ka');
    expect(targetSet('lang:en').cps).toContain(0x41);
  });
  it('has the letters, digits and dandas the CLDR main lists leave out', () => {
    const has = (code, chars) => [...chars].every(ch => targetSet(`lang:${code}`).cps.includes(ch.codePointAt(0)));
    expect(has('ur', 'ں') && has('ug', 'ئ') && has('hy', 'և')).toBe(true);
    expect(has('sd', '٠٩') && has('lrc', '۰۹') && has('mzn', '۰۹') && has('pa-Arab', '۰۹') && has('ccp', '𑄶𑄿')).toBe(true);
    for (const code of ['bho', 'brx', 'mai', 'pa', 'raj', 'sa', 'xnr']) expect(has(code, '।॥'), code).toBe(true);
  });
  it('knows which signs need a drawing', () => {
    expect([0x6DD, 0x600, 0x8E2].every(cp => needsDrawing(glyph(cp)))).toBe(true);
    expect([0x200D, 0x20, 0x25CC].some(cp => needsDrawing(glyph(cp)))).toBe(false);
  });
  it('counts the dotted circle as done, and a copy of an empty letter as empty', () => {
    const p = project([glyph(0x61), glyph(0xE1, [], { components: [{ glyph: 1, m: [1, 0, 0, 1, 0, 0] }] }), glyph(0x25CC)]);
    expect(targetProgress(p, { sets: ['latin-core'] })[0].empty).toEqual([1, 2]);
    const bn = targetProgress(p, { sets: ['lang:bn'] })[0];
    expect(bn.empty).toEqual([]); expect(bn.missing).not.toContain(0x25CC);
  });
});

describe('what to draw next', () => {
  it('goes on to the last letter of a large font, and to its signs', () => {
    const cps = Array.from({ length: 700 }, (_, i) => 0x4E00 + i);
    const p = project([...cps.map((cp, i) => glyph(cp, i === 699 ? [] : box())), glyph(0x3002)]);
    const groups = drawGroups(p);
    expect(groups.length).toBe(41);
    expect(nextToDraw(groups).gid).toBe(700);
    const q = { ...p, glyphs: p.glyphs.map((g, i) => (i === 700 ? { ...g, contours: box() } : g)) };
    expect(nextToDraw(drawGroups(q)).ch).toBe('。');
  });
  it('lists each letter once', () => {
    for (const chars of ['པཕམལཀ', 'ուրիխ']) {
      const gids = drawGroups(project([...chars].map(ch => glyph(ch.codePointAt(0))))).flatMap(q => q.glyphs.map(x => x.gid));
      expect(new Set(gids).size).toBe(gids.length);
    }
  });
});

describe('a new font', () => {
  it('gives invisible characters no width', async () => {
    const p = await make({ cps: [0x61, 0x200E, 0x200F, 0x180E, 0x200B, 0x06DD] });
    const w = (cp) => p.glyphs.find(g => g.unicodes.includes(cp)).advance;
    expect([0x200E, 0x200F, 0x180E, 0x200B].map(w)).toEqual([0, 0, 0, 0]);
    expect(w(0x06DD)).toBeGreaterThan(0);
  });
  it('reads the weight from the usual spellings of a style', async () => {
    const want = { 'Bold Oblique': 700, 'Semi-Bold': 600, 'Demi Bold': 600, Heavy: 900, 'Extra Light Italic': 200, Italic: 400, Book: 400 };
    for (const [style, w] of Object.entries(want)) expect((await make({ style })).os2.usWeightClass, style).toBe(w);
  });
  it('links a style typed in lower case', async () => {
    const p = await make({ style: 'bold italic' });
    expect([1, 2].map(id => getName(p.names, id))).toEqual(['T', 'Bold Italic']);
  });
  it('keeps the space above the headline inside the Windows lines', async () => {
    const p = await make({ metrics: { ascender: 850, descender: -300, lineGap: 0, xHeight: 520, capHeight: 650, headline: 650 }, cps: [0x995] });
    expect(p.os2.usWinAscent).toBe(1000);
  });
  it('can be monospaced: one width, centred drawings, marked as fixed pitch', async () => {
    const p = await make({ cps: [0x61, 0x62, 0x301, 0x200D] });
    const a = p.glyphs.findIndex(g => g.unicodes.includes(0x61));
    const q = makeMonospaced({ ...p, glyphs: p.glyphs.map((g, i) => (i === a ? { ...g, contours: box(0, 200), advance: 250 } : g)) }, 600);
    const w = (cp) => q.glyphs.find(g => g.unicodes.includes(cp)).advance;
    expect([0x61, 0x62, 0x20, 0x301, 0x200D].map(w)).toEqual([600, 600, 600, 0, 0]);
    expect(q.glyphs[a].contours[0].map(pt => pt.x)).toEqual([200, 200, 400, 400]);
    expect(q.post.isFixedPitch).toBe(1); expect(q.os2.panose[3]).toBe(9);
  });
});
