import { describe, it, expect } from 'vitest';
import { panelsAtStart } from '../src/studio/viewStart';

describe('the panels when the Studio is first opened', () => {
  it('a laptop starts with the font map and the preview folded, and the right panel open', () => {
    expect(panelsAtStart({}, 1366, 768)).toEqual({ preview: false, inspector: true, map: false });
    expect(panelsAtStart({}, 1536, 730)).toEqual({ preview: false, inspector: true, map: true });
  });
  it('a large screen shows all three', () => { expect(panelsAtStart({}, 1920, 950)).toEqual({ preview: true, inspector: true, map: true }); });
  it('a phone and a touch tablet start with the letter alone beside the tools', () => {
    expect(panelsAtStart({}, 390, 740, true)).toEqual({ preview: false, inspector: false, map: false });
    expect(panelsAtStart({}, 1024, 768, true).inspector).toBe(false);
  });
  it('what was set by hand stays', () => {
    expect(panelsAtStart({ map: true, preview: true, inspector: false }, 1366, 768)).toEqual({ preview: true, inspector: false, map: true });
  });
});
