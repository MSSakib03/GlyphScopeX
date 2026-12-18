import { describe, it, expect } from 'vitest';
import { loadFontEdits, saveFontEdits, clearFontEdits, cleanOverrides, FONT_EDITS_KEY, MAX_FONTS_KEPT } from '../src/utils/fontEdits';

const memoryStorage = () => {
  const m = new Map();
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), raw: m };
};

describe('kept font edits', () => {
  it('saves and loads adjustments and clipping fixes per font', () => {
    const s = memoryStorage();
    saveFontEdits([
      { key: 'A.ttf|100|', overrides: { 5: { scale: 0.7, translateX: 3, dragFrom: { translateX: 0 } } }, history: [5, 9] },
      { key: 'B.ttf|200|', overrides: {}, history: [] },
    ], s);
    const back = loadFontEdits(s);
    expect(back.size).toBe(1);
    expect(back.get('A.ttf|100|')).toEqual({ overrides: { 5: { scale: 0.7, translateX: 3, dragFrom: { translateX: 0 } } }, history: [5, 9], removed: [], variations: {} });
  });

  it('drops damaged or unknown values', () => {
    expect(cleanOverrides({ 1: { scale: 'big', rotate: 15, foo: 1 }, '-2': { scale: 1 }, x: { scale: 1 }, 3: null, 4: { translateX: Infinity } }))
      .toEqual({ 1: { rotate: 15 } });
    const s = memoryStorage();
    s.setItem(FONT_EDITS_KEY, '{not json');
    expect(loadFontEdits(s).size).toBe(0);
    s.setItem(FONT_EDITS_KEY, JSON.stringify({ k: { o: [], h: [1, 1, -1, 'a', 2.5, 4] } }));
    expect(loadFontEdits(s).get('k')).toEqual({ overrides: {}, history: [1, 4], removed: [], variations: {} });
  });

  it('keeps at most a set number of fonts and clears the key when nothing is left', () => {
    const s = memoryStorage();
    saveFontEdits(Array.from({ length: MAX_FONTS_KEPT + 5 }, (_, i) => ({ key: `f${i}`, overrides: {}, history: [i] })), s);
    expect(loadFontEdits(s).size).toBe(MAX_FONTS_KEPT);
    saveFontEdits([], s);
    expect(s.raw.has(FONT_EDITS_KEY)).toBe(false);
    saveFontEdits([{ key: 'a', history: [1] }], s);
    clearFontEdits(s);
    expect(s.raw.has(FONT_EDITS_KEY)).toBe(false);
  });

  it('survives storage that throws', () => {
    const broken = { getItem: () => { throw new Error('no'); }, setItem: () => { throw new Error('full'); }, removeItem: () => { throw new Error('no'); } };
    expect(loadFontEdits(broken).size).toBe(0);
    expect(saveFontEdits([{ key: 'a', history: [1] }], broken)).toBe(false);
    expect(() => clearFontEdits(broken)).not.toThrow();
  });
});

describe('font edits key', () => {
  it('matches the font store key, so edits follow the remembered font', async () => {
    const { fontEditsKey } = await import('../src/utils/fontEdits');
    const { fontKey } = await import('../src/utils/fontStore');
    const f = { fileName: 'Kalpurush.ttf', fileSize: 12345, sourceFormat: 'woff2' };
    expect(fontEditsKey(f)).toBe(fontKey(f));
    expect(fontEditsKey({ fileName: 'a', fileSize: 1 })).toBe(fontKey({ fileName: 'a', fileSize: 1 }));
  });
});

describe('variations in font edits', () => {
  it('keeps axis positions and drops bad ones', async () => {
    const { saveFontEdits, loadFontEdits } = await import('../src/utils/fontEdits.js');
    const mem = new Map();
    const storage = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v), removeItem: k => mem.delete(k) };
    saveFontEdits([{ key: 'a', variations: { wght: 700, wdth: 'x', toolong: 1 } }], storage);
    const back = loadFontEdits(storage).get('a');
    expect(back.variations).toEqual({ wght: 700 });
  });
});
