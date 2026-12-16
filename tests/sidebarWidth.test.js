import { describe, it, expect } from 'vitest';
import { clampSidebarWidth, initialSidebarWidth, SIDEBAR_WIDTH_DEFAULT, SIDEBAR_WIDTH_MIN, SIDEBAR_WIDTH_MAX } from '../src/utils/sidebarWidth';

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
  it('makes the default narrower than the old 296px', () => {
    expect(SIDEBAR_WIDTH_DEFAULT).toBeLessThan(296);
    expect(SIDEBAR_WIDTH_DEFAULT).toBeGreaterThanOrEqual(SIDEBAR_WIDTH_MIN);
  });
});

describe('initialSidebarWidth', () => {
  it('uses the default when nothing was saved', () => {
    expect(initialSidebarWidth(undefined)).toBe(SIDEBAR_WIDTH_DEFAULT);
    expect(initialSidebarWidth(null)).toBe(SIDEBAR_WIDTH_DEFAULT);
  });
  it('moves an old saved default to the new one', () => {
    expect(initialSidebarWidth(296)).toBe(SIDEBAR_WIDTH_DEFAULT);
    expect(initialSidebarWidth(320)).toBe(SIDEBAR_WIDTH_DEFAULT);
  });
  it('keeps a width chosen by hand', () => {
    expect(initialSidebarWidth(360)).toBe(360);
    expect(initialSidebarWidth(100)).toBe(SIDEBAR_WIDTH_MIN);
  });
});
