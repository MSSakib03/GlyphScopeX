import { describe, it, expect } from 'vitest';
import { translate } from '../src/fontlab/i18n.js';
import BN from '../src/fontlab/i18n.bn.js';

describe('Font Lab words', () => {
  it('gives Bangla where there is some and English otherwise', () => {
    expect(translate('bn', 'Glyphs')).toBe('গ্লিফ');
    expect(translate('en', 'Glyphs')).toBe('Glyphs');
    expect(translate('bn', 'Not in the list')).toBe('Not in the list');
    expect(translate('bn', 'Nothing matches “{q}”.', { q: 'ক' })).toBe('“ক” এর সাথে কিছু মেলেনি।');
  });
  it('has no empty Bangla strings', () => {
    Object.entries(BN).forEach(([k, v]) => { expect(typeof v).toBe('string'); expect(v.trim().length, k).toBeGreaterThan(0); });
  });
});
