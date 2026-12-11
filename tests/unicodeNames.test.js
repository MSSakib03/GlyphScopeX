import { describe, it, expect } from 'vitest';
import { createNameLookup } from '../src/unicodeNames';

describe('Unicode names', () => {
  const nameOf = createNameLookup();
  it('looks up stored names', () => {
    expect(nameOf('0041')).toBe('Latin Capital Letter A');
    expect(nameOf('0995')).toBe('Bengali Letter Ka');
    expect(nameOf('1F600')).toBe('Grinning Face');
  });
  it('computes CJK and other numbered names', () => {
    expect(nameOf('4E00')).toBe('Cjk Unified Ideograph-4E00');
    expect(nameOf('20000')).toBe('Cjk Unified Ideograph-20000');
  });
  it('computes Hangul syllables', () => {
    expect(nameOf('AC00')).toBe('Hangul Syllable Ga');
    expect(nameOf('D7A3')).toBe('Hangul Syllable Hih');
  });
  it('returns undefined for unnamed code points', () => {
    expect(nameOf('E000')).toBeUndefined();
    expect(nameOf('')).toBeUndefined();
  });
});
