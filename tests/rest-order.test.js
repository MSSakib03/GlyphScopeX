// Signs every script uses are not listed as letters of the main script.
import { describe, it, expect } from 'vitest';
import * as opentype from 'opentype.js';
import { createFont, METRIC_PRESETS } from '../src/fontlab/engine/newFont.js';
import { drawGroups } from '../src/studio/drawingOrder.js';

describe('the groups to draw', () => {
  it('punctuation is of every script, the taka sign of Bangla', async () => {
    const p = await createFont({ family: 'O', upm: 1000, metrics: METRIC_PRESETS.bangla, cps: [...'কবn.“”৳ঀ'].map(c => c.codePointAt(0)), opentype, parseCff: (b) => opentype.parse(b) }); const groups = drawGroups({ ...p, design: { ...(p.design || {}), settings: { scripts: ['Beng', 'Latn'] } } });
    const signs = groups.find(q => q.title === 'Signs and punctuation'); expect(signs.shared).toBe(true); expect(signs.glyphs.map(x => x.ch).join('')).toContain('“”'); expect(groups.filter(q => q.script === 'Beng' && !q.shared).flatMap(q => q.glyphs.map(x => x.ch)).some(c => /[.“”]/.test(c))).toBe(false);
    expect(groups.some(q => !q.shared && q.glyphs.some(x => x.ch === '৳'))).toBe(true);
  });
});
