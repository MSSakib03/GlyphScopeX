import { describe, it, expect } from 'vitest';
import { loadFontEdits, saveFontEdits, takeStoredEdits } from '../src/utils/fontEdits';

const memoryStorage = () => {
  const m = new Map();
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) };
};

describe('stored moves follow a positioning change', () => {
  it('keeps the positioning with the saved moves and converts them when the font comes back', () => {
    const s = memoryStorage();
    saveFontEdits([{ key: 'A.ttf|1|', overrides: { 3: { translateY: 5 } }, positioning: 'metrics' }], s);
    const edits = loadFontEdits(s);
    expect(edits.get('A.ttf|1|').positioning).toBe('metrics');
    const font = { id: 7, fileName: 'A.ttf', fileSize: 1, glyphs: [], fontObj: null };
    const same = takeStoredEdits([font], edits, 'metrics').overrides;
    expect(same[0][1][3].translateY).toBe(5);
    const moved = takeStoredEdits([font], edits, 'baseline').overrides;
    expect(moved[0][1][3].translateY).toBe(15);
  });
  it('leaves glyphs with a positioning of their own and old entries alone', () => {
    const s = memoryStorage();
    saveFontEdits([{ key: 'B.ttf|1|', overrides: { 1: { translateY: 2, positioning: 'center' } }, positioning: 'metrics' }], s);
    saveFontEdits([{ key: 'C.ttf|1|', overrides: { 1: { translateY: 2 } } }], s);
    const fontC = { id: 1, fileName: 'C.ttf', fileSize: 1, glyphs: [], fontObj: null };
    expect(takeStoredEdits([fontC], loadFontEdits(s), 'baseline').overrides[0][1][1].translateY).toBe(2);
  });
});
