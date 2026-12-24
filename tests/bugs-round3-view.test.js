import { describe, expect, it } from 'vitest';
import { mergeFontEdits } from '../src/utils/fontEdits';
import { ownSample } from '../src/utils/specimen';

describe('glyph changes with the same font open in two tabs', () => {
  const move = (x) => ({ translateX: x });
  it('a tab where nothing changed keeps what the other one stored', () => {
    const stored = { overrides: { 36: move(1), 37: move(2) }, history: [5], removed: [9], variations: { wght: 700 }, positioning: 'glyph' };
    const own = { key: 'a', overrides: {}, history: [], removed: [], variations: undefined, positioning: 'glyph' };
    expect(mergeFontEdits(own, {}, stored)).toMatchObject(stored);
  });
  it('changes of both tabs are kept, glyph by glyph', () => {
    const base = { overrides: { 1: move(1), 2: move(2) }, history: [1, 2], removed: [3] };
    const own = { overrides: { 1: move(9), 4: move(4) }, history: [2, 7], removed: [] }; // 1 moved again, 2 reset, 4 moved, 3 put back
    const stored = { overrides: { 1: move(1), 2: move(2), 5: move(5) }, history: [1, 2, 8], removed: [3, 6] };
    expect(mergeFontEdits(own, base, stored)).toMatchObject({ overrides: { 1: move(9), 4: move(4), 5: move(5) }, history: [2, 8, 7], removed: [6] });
  });
  it('a font just opened has nothing to compare with: its edits are taken whole', () => {
    const own = { overrides: { 1: move(1) } };
    expect(mergeFontEdits(own, undefined, { overrides: {} })).toBe(own);
  });
  it('edits another tab reset or closed do not come back', () => {
    const base = { overrides: { 1: move(1), 2: move(2) }, history: [1], removed: [3], variations: { wght: 700 } };
    expect(mergeFontEdits(base, base, undefined)).toMatchObject({ overrides: {}, history: [], removed: [], variations: undefined });
    const own = { ...base, overrides: { ...base.overrides, 2: move(5) }, history: [1, 4] }; // what was done here since does stay
    expect(mergeFontEdits(own, base, undefined)).toMatchObject({ overrides: { 2: move(5) }, history: [4], removed: [] });
    expect(Object.keys(mergeFontEdits(own, base, undefined).overrides)).toEqual(['2']);
  });
  it('nor when the shared positioning differs between the tabs', () => {
    const base = { overrides: { 1: { translateY: 10 }, 2: { translateY: 20 } }, positioning: 'baseline' };
    const own = { overrides: { 1: { translateY: 10 }, 2: { translateY: 25 } }, positioning: 'baseline' };
    const out = mergeFontEdits(own, base, { overrides: { 3: { translateY: 0 } }, positioning: 'center' });
    expect(Object.keys(out.overrides)).toEqual(['2', '3']); expect(out.positioning).toBe('baseline'); expect(out.overrides[2]).toEqual({ translateY: 25 });
  });
});

describe('a font that can’t write English', () => {
  const font = (text) => ({ tables: { cmap: { glyphIndexMap: Object.fromEntries([...text].map((c, i) => [c.codePointAt(0), i + 1])) } } });
  const usual = 'The quick brown fox jumps over the lazy dog.';
  it('starts with its own letters, a font that can with the usual text', () => {
    expect(ownSample(font('কখগ'), usual)).toBe('ক খ গ');
    expect(ownSample(font(usual), usual)).toBeNull();
  });
});
