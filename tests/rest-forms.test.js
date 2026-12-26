// The joining forms of a letter, offered once it is drawn.
import { describe, it, expect, beforeAll } from 'vitest';
import * as opentype from 'opentype.js';
import { createFont, METRIC_PRESETS } from '../src/fontlab/engine/newFont.js';
import { setOutline, setSpacing } from '../src/fontlab/engine/edits.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { beginForms, formsText, lettersWithoutForms } from '../src/studio/formsOffer.js';

const box = (x0, y0, x1, y1) => [[x0, y0], [x0, y1], [x1, y1], [x1, y0]].map(([x, y]) => ({ x, y, on: true })); const at = (p, ch) => p.glyphs.findIndex(g => g.unicodes.includes(ch.codePointAt(0)));
describe('joining forms offered', () => {
  beforeAll(() => loadPathOps());
  it('for a drawn letter that joins, not for one that does not, and only once', async () => {
    let p = await createFont({ family: 'A', upm: 1000, metrics: METRIC_PRESETS.latin, cps: [...'باn'].map(c => c.codePointAt(0)), opentype, parseCff: (b) => opentype.parse(b) }); const all = ['ب', 'ا', 'n'].map(c => at(p, c)); expect(lettersWithoutForms(p, all)).toEqual([]);
    ['ب', 'ا', 'n'].forEach((c) => { p = setSpacing(setOutline(p, at(p, c), { contours: [box(60, 0, 500, 80), box(60, 80, 130, 260)] }), at(p, c), { advance: 560 }); }); const bare = lettersWithoutForms(p, all); expect(bare.map(x => [x.ch, x.forms])).toEqual([['ب', ['first', 'middle', 'last']], ['ا', ['last']]]); expect(formsText(bare[0].forms)).toBe('first, middle and last forms'); expect(formsText(bare[1].forms)).toBe('last form');
    const got = beginForms(p, bare); expect(got.made).toBe(4); expect(lettersWithoutForms(got.project, all)).toEqual([]); expect(got.project.glyphs.find(g => g.name.endsWith('.init')).contours.length).toBeGreaterThan(0);
  });
});
