// Fifth round of the audit, area 16: names to search by.
import { describe, expect, it } from 'vitest';
import { charName } from '../src/editor/charNames';

describe('names of characters to search by', () => {
  it('has the Vedic tones that Bangla and Devanagari write', () => { expect(charName(0x1CD5)).toMatch(/yajurvedic aggravated independent svarita/); expect(charName(0x1CD6)).toMatch(/yajurvedic/); expect(charName(0x1CD8)).toBe('vedic tone candra below'); });
});
