import { describe, it, expect } from 'vitest';
import { withMinus } from '../src/utils/utils';

describe('withMinus', () => {
  it('uses a true minus sign for every negative number', () => {
    expect(withMinus(-3)).toBe('\u22123');
    expect(withMinus('-12, -200 → 500, 700')).toBe('\u221212, \u2212200 → 500, 700');
  });
  it('leaves ranges and words alone', () => {
    expect(withMinus('2003-2005')).toBe('2003-2005');
    expect(withMinus('a-1')).toBe('a-1');
    expect(withMinus(42)).toBe('42');
  });
});
