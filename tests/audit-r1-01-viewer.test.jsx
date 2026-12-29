// The glyph viewer: found in the deep audit, round 1.
import { describe, expect, it } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import * as opentype from 'opentype.js';
import { makeTestFontBuffer } from './fixture.js';
import { parseFontFile } from '../src/utils/fontLoader.js';
import { searchGlyphs } from '../src/utils/glyphSearch.js';
import { DEFAULT_SETTINGS, embeddingLabel, getEmbeddingPermissions } from '../src/utils/utils.js';
import { isStep, overlayMap, overlayOf, shortcutKey, uniqueNames, withoutFont } from '../src/utils/viewer.js';
import { pairsWith } from '../src/components/kernFilter.js';
import FontOverview from '../src/components/FontOverview.jsx';

/** The test font with glyph names that are bare numbers to opentype.js, as in a CID-keyed font whose charset is a list (format 0). */
const numberedNames = () => {
  const buffer = makeTestFontBuffer(); const bytes = new Uint8Array(buffer);
  const list = [0, ...[395, 396, 397, 398, 399, 400, 401].flatMap(sid => [sid >> 8, sid & 255])]; // format 0, then the names of the seven glyphs: the font's own texts 4 to 10
  const at = bytes.findIndex((_, i) => list.every((v, k) => bytes[i + k] === v));
  for (let k = 0; k < 7; k++) bytes.set([78, 32 + k], at + 1 + k * 2); // 20000 and on: numbers the font has no text for
  return buffer;
};
const open = (buffer) => parseFontFile({ buffer, fileName: 'a.otf', fileSize: buffer.byteLength, sourceFormat: 'OTF' }, 1, () => undefined);

describe('a font whose glyphs opentype.js names with bare numbers', () => {
  it('can be searched by name (it took the whole app down)', async () => {
    const buffer = numberedNames(); expect(typeof opentype.parse(buffer).glyphs.get(2).name).toBe('number');
    const { glyphs } = await open(buffer);
    expect(glyphs.slice(1, 4).map(g => g.name)).toEqual(['cid20000', 'cid20001', 'cid20002']);
    const by = { unicode: true, character: true, name: true };
    expect(searchGlyphs(glyphs, 'hyphen', by).glyphs).toEqual([]);
    expect(searchGlyphs(glyphs, 'cid20001', by).glyphs.map(g => g.index)).toEqual([2]);
  });
});

describe('undo', () => {
  const patch = { translateX: 5, translateY: 0 }; const step = { globalSettings: DEFAULT_SETTINGS, overrides: { 4: patch } };
  it('has nothing to undo where a setting was set to what it is', () => {
    expect(isStep(step, { ...DEFAULT_SETTINGS }, { 4: { ...patch } })).toBe(true);
    expect(isStep(step, { ...DEFAULT_SETTINGS, scale: 2 }, step.overrides)).toBe(false);
    expect(isStep(step, DEFAULT_SETTINGS, { 4: { ...patch, translateX: 6 } })).toBe(false);
    expect(isStep(step, DEFAULT_SETTINGS, { 5: patch })).toBe(false);
  });
});

describe('the keys of the viewer', () => {
  it('are found by their place on a Bangla keyboard', () => {
    expect(shortcutKey({ key: 'য', code: 'KeyZ' })).toBe('z'); expect(shortcutKey({ key: '্', code: 'KeyA' })).toBe('a');
    expect(shortcutKey({ key: 'Z', code: 'KeyZ' })).toBe('z'); expect(shortcutKey({ key: 'z', code: 'KeyW' })).toBe('z'); // a French keyboard keeps its letters
    expect(shortcutKey({ key: '৪', code: 'Digit4' })).toBe('৪'); expect(shortcutKey({ key: 'ArrowLeft', code: 'ArrowLeft' })).toBe('arrowleft'); expect(shortcutKey({})).toBe('');
  });
});

describe('closing a font', () => {
  const [a, b, c] = ['a', 'b', 'c'].map(id => ({ id }));
  it('leaves a font that was opened while the question stood', () => {
    // asked about `a` with [a, b] open; `c` came meanwhile and is shown
    expect(withoutFont([a, b, c], 2, 'a')).toMatchObject({ fonts: [b, c], index: 0, active: 1 });
  });
  it('keeps the font shown, and the overlay unless that is now the font itself', () => {
    expect(withoutFont([a, b, c], 0, 'c')).toMatchObject({ fonts: [a, b], active: 0 });
    const left = withoutFont([a, b, c], 1, 'b'); expect(left.active).toBe(1); expect([null, 0, 1, 2].map(left.moved)).toEqual([null, 0, null, null]);
    expect(withoutFont([a], 0, 'a')).toMatchObject({ fonts: [], active: 0 }); expect(withoutFont([a], 0, 'x')).toBeNull();
  });
});

describe('the overlay of another font', () => {
  it('goes by the character, then by a name that means something, never by a glyph number', () => {
    const other = [{ index: 1, unicode: 0x42, name: 'glyph36' }, { index: 2, unicode: 0xFB01, name: 'fi' }, { index: 3, name: 'cid00012' }, { index: 4, unicode: 0x41, alts: [0x391], name: 'A' }];
    const map = overlayMap(other); const over = (g) => overlayOf(map, g)?.index ?? null;
    expect(over({ unicode: 0x43, name: 'glyph36' })).toBeNull(); expect(over({ name: 'cid00012' })).toBeNull();
    expect(over({ unicode: 0xF001, name: 'fi' })).toBe(2); expect(over({ unicode: 0x391, name: 'Alpha' })).toBe(4); expect(overlayOf(null, { name: 'A' })).toBeNull();
  });
});

describe('names of the files in a ZIP', () => {
  it('stay apart, and thousands of one name do not take ever longer', () => {
    let asked = 0; const names = uniqueNames((n) => { asked++; return n.toLowerCase(); });
    expect([names.take('a'), names.take('A'), names.take('a_3'), names.take('a')]).toEqual(['a', 'A_2', 'a_3', 'a_4']); expect(names.has('A_4')).toBe(true);
    asked = 0; for (let i = 0; i < 5000; i++) names.take('Bengali'); expect(asked).toBeLessThan(20000);
  });
});

describe('the kerning filter', () => {
  const pairs = [['র', '্'], ['fi', 'x'], ['র্', 'ি'], ['A', 'V'], ['V', 'A']].map(([a, b]) => ({ a, b }));
  it('finds a ligature or half form of two characters', () => {
    expect(pairsWith(pairs, 'fi')).toEqual([pairs[1]]); expect(pairsWith(pairs.slice(1), 'র্')).toEqual([pairs[2]]);
    expect(pairsWith(pairs, 'AV')).toEqual([pairs[3]]); expect(pairsWith(pairs, 'AT')).toEqual([]); expect(pairsWith(pairs, ' ')).toBe(pairs);
    expect(pairsWith(pairs, 'V')).toEqual(pairs.slice(3)); expect(pairsWith(pairs, 'A, x')).toEqual([pairs[1], pairs[3], pairs[4]]);
  });
});

describe('the embedding right in the Overview', () => {
  it('is the most liberal one where an older font sets several, as the licence check takes it', async () => {
    const font = (fsType) => ({ tables: { os2: { fsType } } });
    expect([0, 2, 4, 8, 6, 12, 14].map(n => embeddingLabel(font(n)))).toEqual(['Installable', 'Restricted', 'Preview & print', 'Editable', 'Preview & print', 'Editable', 'Editable']);
    [0, 2, 4, 6, 8, 10, 12, 14].forEach(n => expect(embeddingLabel(font(n)) === 'Restricted').toBe(getEmbeddingPermissions(font(n)).restricted));
    const entry = await open(makeTestFontBuffer()); entry.fontObj.tables.os2.fsType = 6;
    expect(renderToString(<FontOverview fontEntry={entry} unicodeBlocks={[]} onViewBlock={() => {}} />)).toContain('Preview &amp; print');
  });
});
