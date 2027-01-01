// The places of the marks are worked out a glyph at a time (engine/pieces.js): the page is not held, and the same comes out as in one go.
import { describe, expect, it } from 'vitest';
import * as opentype from 'opentype.js';
import * as anchors from '../src/fontlab/engine/anchors.js';
import { createFont, METRIC_PRESETS } from '../src/fontlab/engine/newFont.js';
import { setOutline, setSpacing } from '../src/fontlab/engine/edits.js';

const box = (x0, y0, x1, y1) => [[x0, y0], [x0, y1], [x1, y1], [x1, y0]].map(([x, y]) => ({ x, y, on: true }));
const at = (p, ch) => p.glyphs.findIndex(g => g.unicodes.includes(ch.codePointAt(0)));
const make = async (draw) => Object.entries(draw).reduce((p, [ch, cs]) => setSpacing(setOutline(p, at(p, ch), { contours: cs, components: [] }), at(p, ch), { advance: 500 }), await createFont({ family: 'T', upm: 1000, metrics: METRIC_PRESETS.latin, cps: Object.keys(draw).map(c => c.codePointAt(0)), opentype }));
/** What a generator gives, and how often it gave way. */
const steps = (gen) => { let n = 0; for (;;) { const r = gen.next(); if (r.done) return [r.value, n]; n++; } };

describe('the places of the marks', () => {
  it('are worked out a glyph at a time, and are the same as in one go', async () => {
    const p = await make({ ক: [box(60, 0, 400, 520)], খ: [box(60, 0, 420, 520)], র: [box(60, 0, 380, 500)], 'ঁ': [box(100, 640, 300, 760)], '্': [box(100, -120, 300, -40)], 'ু': [box(60, -200, 200, -60)], a: [box(60, 0, 400, 500)], e: [box(60, 0, 390, 500)], '\u0301': [box(100, 560, 200, 700)] });
    const ids = anchors.scriptsWithMarks(p); expect(ids.sort()).toEqual(['Beng', 'Latn']); const [res, n] = steps(anchors.placingMarks(p, ids));
    expect(res).toEqual(anchors.placeMarks(p, ids)); expect(res.marks).toBeGreaterThan(2); expect(n).toBeGreaterThan(res.bases + res.marks); expect(anchors.placeMarks(res.project, ids).project).toBe(res.project);
  });
});
