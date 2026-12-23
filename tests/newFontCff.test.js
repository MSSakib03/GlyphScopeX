import { describe, it, expect } from 'vitest';
import * as opentype from 'opentype.js';
import { createFont, METRIC_PRESETS } from '../src/fontlab/engine/newFont.js';

describe('a new font', () => {
  it('opens with nothing but opentype.js given', async () => {
    const p = await createFont({ family: 'Test', metrics: METRIC_PRESETS.bangla, cps: [0x995], opentype });
    expect(p.glyphs.some(g => g.unicodes.includes(0x995))).toBe(true);
  });
});
