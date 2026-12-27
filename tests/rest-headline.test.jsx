// A headline laid on letters that have none: which letters, how, and that it follows the width of its letter.
import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import * as opentype from 'opentype.js';
import { createFont, METRIC_PRESETS } from '../src/fontlab/engine/newFont.js';
import { setOutline, setSpacing } from '../src/fontlab/engine/edits.js';
import { inkBounds } from '../src/fontlab/engine/project.js';
import { followAll } from '../src/fontlab/engine/follow.js';
import { setSource } from '../src/fontlab/engine/source.js';
import { barLine, barelessLetters, layBars, liftBars, openBar, opensLeft } from '../src/fontlab/engine/matraBar.js';
import { headlineIn } from '../src/fontlab/engine/headline.js';
import HeadlineBars from '../src/studio/HeadlineBars.jsx';

const box = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => ({ x, y, on: true }));
const at = (p, ch) => p.glyphs.findIndex(g => g.unicodes.includes(ch.codePointAt(0)));
const font = async () => {
  let p = await createFont({ family: 'M', upm: 1000, metrics: METRIC_PRESETS.latin, cps: [...'কগএবn'].map(c => c.codePointAt(0)), opentype, parseCff: (b) => opentype.parse(b) }); p = setSource(p, { settings: { ...(p.design?.settings || {}), headline: 620 } });
  const d = (ch, cs, adv) => { const i = at(p, ch); p = setSpacing(setOutline(p, i, { contours: cs, components: [] }), i, { advance: adv }); };
  d('ক', [box(250, 0, 310, 600)], 560); d('গ', [box(60, 100, 120, 400), box(400, 0, 460, 600)], 520); d('এ', [box(100, 0, 160, 500)], 400); d('ব', [box(300, 0, 360, 400)], 420); d('n', [box(50, 0, 110, 500)], 300); return p;
};
const bars = (p, ch) => p.glyphs[at(p, ch)].contours.filter(c => Math.max(...c.map(q => q.y)) === 620).map(c => [Math.min(...c.map(q => q.x)), Math.max(...c.map(q => q.x))]);

describe('a headline for letters without one', () => {
  it('finds them: not letters that never have one, nor letters of another script', async () => {
    const p = await font(); expect(barelessLetters(p).map(i => String.fromCodePoint(p.glyphs[i].unicodes[0]))).toEqual(['ক', 'গ', 'ব']); expect(barLine(p)).toMatchObject({ hi: 620, from: 'line' }); expect(opensLeft(p.glyphs[at(p, 'গ')])).toBe(true);
  });
  it('runs from edge to edge, begins at the stem where the top stays open, and says which letters end below it', async () => {
    const p = await font(); const { project: q, short } = layBars(p, barelessLetters(p), {}); expect(bars(q, 'ক')).toEqual([[0, 560]]); const [[x0, x1]] = bars(q, 'গ'); expect(x1).toBe(520); expect(x0).toBeGreaterThan(300); expect(x0).toBeLessThan(400);
    expect(short).toEqual([at(p, 'ব')]); expect(barelessLetters(q)).toEqual([]); expect(headlineIn(q.glyphs[at(q, 'ক')].contours, barLine(q))).toBeTruthy();
    expect(bars(layBars(p, [at(p, 'গ')], { open: false }).project, 'গ')).toEqual([[0, 520]]); expect(bars(openBar(q, at(q, 'গ'), false), 'গ')).toEqual([[0, 520]]);
    expect(layBars(q, [at(q, 'ক')], { thick: 90 }).project.glyphs[at(q, 'ক')].contours).toHaveLength(2); expect(liftBars(q, [at(q, 'ক')]).glyphs[at(q, 'ক')].contours).toEqual(p.glyphs[at(p, 'ক')].contours);
  });
  it('goes on reaching from edge to edge when the width or a side is changed, and lets go of a bar redrawn by hand', async () => {
    const p = await font(); const q = layBars(p, barelessLetters(p), {}).project; const k = at(p, 'ক');
    const wide = followAll(q, setSpacing(q, k, { advance: 640 })); expect(bars(wide, 'ক')).toEqual([[0, 640]]);
    const moved = followAll(q, setSpacing(q, k, { lsb: 40, rsb: 40 })); const g = moved.glyphs[k]; expect(bars(moved, 'ক')).toEqual([[0, g.advance]]); expect(inkBounds(moved, k).xMin).toBe(0); expect(g.contours[0][0].x).toBe(290); // the letter itself moved by 40, the line closes the room
    const own = q.glyphs[k].contours; const bent = followAll(q, setOutline(q, k, { contours: [own[0], own[1].map((pt, i) => (i ? pt : { ...pt, y: pt.y + 25 }))] })); expect(bent.glyphs[k].meta?.matra).toBeUndefined(); expect(bent.glyphs[k].contours[1][0].y).toBe(own[1][0].y + 25);
  });
  it('the card names the letters', async () => { const html = renderToString(<HeadlineBars project={await font()} apply={() => {}} />); expect(html).toContain('A headline for 3 letters without one'); expect(html).toContain('ক গ ব'); });
});
