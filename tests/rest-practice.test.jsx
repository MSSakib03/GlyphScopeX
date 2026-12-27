// Practice sheets from the font's own letters, warm-up strokes, and strokes written again.
import { describe, it, expect, beforeAll } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import * as opentype from 'opentype.js';
import { createFont, METRIC_PRESETS } from '../src/fontlab/engine/newFont.js';
import { setOutline, setSpacing } from '../src/fontlab/engine/edits.js';
import { addPiece, strokePiece } from '../src/fontlab/engine/live.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { drillsFor, howNear, sheetFile, sheetPages, strokesOf } from '../src/studio/practice.js';
import { verticalFrame } from '../src/fontlab/labUtils.js';
import StrokeReplay from '../src/studio/StrokeReplay.jsx';
import PracticePage from '../src/studio/PracticePage.jsx';

const box = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => ({ x, y, on: true }));
const at = (p, ch) => p.glyphs.findIndex(g => g.unicodes.includes(ch.codePointAt(0)));
const font = async () => {
  let p = await createFont({ family: 'P', upm: 1000, metrics: METRIC_PRESETS.latin, cps: [...'no'].map(c => c.codePointAt(0)), opentype, parseCff: (b) => opentype.parse(b) });
  p = setSpacing(setOutline(p, at(p, 'n'), { contours: [box(60, 0, 140, 500)] }), at(p, 'n'), { advance: 500 });
  [[[200, 500], [200, 0]], [[400, 500], [400, 0]]].forEach(([a, b]) => { const it = strokePiece({ line: [{ x: a[0], y: a[1], t: 0 }, { x: b[0], y: b[1], t: 200 }], size: 70, brush: { id: 'round' } }); p = addPiece(p, at(p, 'o'), it); }); return setSpacing(p, at(p, 'o'), { advance: 600 });
};
const word = (p, ch) => ({ text: ch, advance: p.glyphs[at(p, ch)].advance, glyphs: [{ gid: at(p, ch), x: 0, y: 0 }] });

describe('practice', () => {
  beforeAll(() => loadPathOps());
  it('fills a row with the letter, the first one dark, and leaves a ruled row; strokes are dotted with numbers', async () => {
    const p = await font(); const [page, ...more] = sheetPages(p, [word(p, 'n'), word(p, 'o')], { kind: 'pale', body: 12, title: 'P & Q' }); expect(more).toEqual([]);
    expect(page.match(/fill="#111"/g)).toHaveLength(2); expect(page.match(/fill="#cfcfcf"/g).length).toBeGreaterThan(12); expect(page).toContain('P &amp; Q'); expect((page.match(/stroke="#4a648c"/g) || []).length).toBe(4); // four baselines: two rows and an empty one after each
    const dots = sheetPages(p, [word(p, 'o')], { kind: 'dots', body: 12, empty: false })[0]; expect(dots).toMatch(/>1<\/text>.*>2<\/text>/s); expect(sheetPages(p, [word(p, 'n')], { kind: 'dots', body: 12 })[0]).toContain('stroke-dasharray'); expect(strokesOf(p.glyphs[at(p, 'o')])).toHaveLength(2);
    const many = sheetPages(p, Array.from({ length: 30 }, () => word(p, 'n')), { body: 20 }); expect(many.length).toBeGreaterThan(3); expect(sheetFile(many, 'x').match(/<img/g)).toHaveLength(many.length); expect(sheetPages(p, [], { kind: 'lines', body: 10 })[0]).not.toContain('<use');
  });
  it('knows the strokes of a script and how near one came', () => {
    expect(drillsFor('Beng')[0].id).toBe('level'); expect(drillsFor('Arab').some(d => d.id === 'bowls')).toBe(true); expect(drillsFor('Latn').some(d => d.id === 'level')).toBe(false); expect(drillsFor('Beng').every(d => d.lines.every(l => l.every(q => q.every(Number.isFinite))))).toBe(true);
    const lines = [[[1, 1], [1, 0]], [[2, 1], [2, 0]]]; const near = howNear([[2.01, 1], [2.0, 0.5], [2.01, 0]], lines); expect(near.line).toBe(1); expect(near.off).toBeLessThan(0.02); expect(near.said).toBe('Right on the line'); expect(howNear([[1, 1], [1, 0.8]], lines).said).toBe('Follow the whole line'); expect(howNear([[1.15, 1], [1.1, 0.5], [1.11, 0]], lines).said).not.toMatch(/Right/); expect(howNear([[1, 1]], lines)).toBeNull();
  });
  it('writes the strokes again, and says when there are none', async () => {
    const p = await font(); const frame = verticalFrame(p); expect(renderToString(<StrokeReplay g={p.glyphs[at(p, 'o')]} frame={frame} upm={1000} />)).toContain('The letter in 2 strokes'); expect(renderToString(<StrokeReplay g={p.glyphs[at(p, 'n')]} frame={frame} upm={1000} />)).toContain('not drawn with strokes');
    const html = renderToString(<PracticePage project={p} buffer={null} ready />); expect(html).toContain('Warm-up'); expect(html).toContain('Practice sheets');
  });
});
