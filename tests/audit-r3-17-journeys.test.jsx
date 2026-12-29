// Third round of the deep audit: faults met while the built app was used as a person uses it.
import { describe, expect, it, vi } from 'vitest';
import { rowOfTabs } from '../src/studio/tabsRow';

describe('the line of words on a phone', () => {
  it('lies over the row of tabs as high as that row is, not over the options under it', () => {
    const row = { getBoundingClientRect: () => ({ top: 92.4, height: 36.2 }) }; const list = { parentElement: row, getBoundingClientRect: () => ({ top: 127, height: 0 }) };
    vi.stubGlobal('document', { querySelector: (q) => (q === '[aria-label="Open views"]' ? list : null) });
    try { expect(rowOfTabs()).toEqual({ top: 92, height: 36 }); } finally { vi.unstubAllGlobals(); }
  });
});
