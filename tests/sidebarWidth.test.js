import { describe, it, expect } from 'vitest';
import { clampSidebarWidth, SIDEBAR_WIDTH_DEFAULT, SIDEBAR_WIDTH_MIN, SIDEBAR_WIDTH_MAX } from '../src/utils/sidebarWidth';

describe('clampSidebarWidth', () => {
  it('keeps a width inside the range', () => {
    expect(clampSidebarWidth(300)).toBe(300);
    expect(clampSidebarWidth(310.6)).toBe(311);
  });
  it('limits a width to the minimum and maximum', () => {
    expect(clampSidebarWidth(10)).toBe(SIDEBAR_WIDTH_MIN);
    expect(clampSidebarWidth(5000)).toBe(SIDEBAR_WIDTH_MAX);
  });
  it('falls back to the default for anything that is not a number', () => {
    expect(clampSidebarWidth(NaN)).toBe(SIDEBAR_WIDTH_DEFAULT);
    expect(clampSidebarWidth('wide')).toBe(SIDEBAR_WIDTH_DEFAULT);
    expect(clampSidebarWidth(undefined)).toBe(SIDEBAR_WIDTH_DEFAULT);
  });
  it('makes the default a little narrower than the old 320px', () => {
    expect(SIDEBAR_WIDTH_DEFAULT).toBeLessThan(320);
    expect(SIDEBAR_WIDTH_DEFAULT).toBeGreaterThanOrEqual(SIDEBAR_WIDTH_MIN);
  });
});
