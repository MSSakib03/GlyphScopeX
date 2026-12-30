// A font measured from its drawings, heights beside another script, and the room a line needs for real words.
import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import * as opentype from 'opentype.js';
import { createFont, METRIC_PRESETS } from '../src/fontlab/engine/newFont.js';
import { setOutline, setSpacing } from '../src/fontlab/engine/edits.js';
import { setSource } from '../src/fontlab/engine/source.js';
import { besideLatin, inUnits, measureFont, penFrom } from '../src/fontlab/engine/measureFont.js';
import { lineOf, reachOf, roomSaid, withRoom, withoutCuts } from '../src/fontlab/engine/lineRoom.js';
import MeasurePage from '../src/studio/MeasurePage.jsx';
import LineRoom from '../src/studio/LineRoom.jsx';

const box = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => ({ x, y, on: true }));
const at = (p, ch) => p.glyphs.findIndex(g => g.unicodes.includes(ch.codePointAt(0)));
const make = (chars) => createFont({ family: 'M', upm: 1000, metrics: METRIC_PRESETS.latin, cps: [...chars].map(c => c.codePointAt(0)), opentype, parseCff: (b) => opentype.parse(b) });
const draw = (p, ch, cs, adv = 600) => { const i = at(p, ch); return setSpacing(setOutline(p, i, { contours: cs, components: [] }), i, { advance: adv }); };

describe('measuring a font', () => {
  it('reads the pen back from strokes of a nib held at 30°, and none from even strokes', () => {
    const nib = (deg, wide, thin, dir) => thin + (wide - thin) * Math.abs(Math.sin(((dir - deg) * Math.PI) / 180)); const all = (f) => Array.from({ length: 720 }, (_, i) => ({ dir: i / 2, w: f(i / 2) }));
    const pen = penFrom(all(d => nib(30, 90, 20, d))); expect(pen.angle).toBeGreaterThanOrEqual(27); expect(pen.angle).toBeLessThanOrEqual(33); expect(pen.wide).toBeGreaterThan(82); expect(pen.thin).toBeLessThan(28); expect(penFrom(all(d => nib(120, 90, 20, d))).angle).toBeGreaterThan(115); expect(penFrom(all(() => 70))).toBeNull();
  });
  it('gives the heights of the ink, the strokes and the headline, in another font’s units', async () => {
    let p = await make('xzHTbpকবতগন'); p = draw(p, 'x', [box(50, 0, 130, 488)]); p = draw(p, 'z', [box(50, 0, 130, 488)]); p = draw(p, 'H', [box(50, 0, 130, 712)]); p = draw(p, 'b', [box(50, 0, 130, 760)]); p = draw(p, 'p', [box(50, -210, 130, 488)]);
    'কবতগন'.split('').forEach((c) => { p = draw(p, c, [box(0, 560, 600, 620), box(260, 0, 340, 560)]); });
    const m = measureFont(p); expect(m).toMatchObject({ xHeight: 488, capHeight: 712, ascender: 760, descender: -210, headline: 620, headThick: 60, stem: 80, body: 620 }); expect(inUnits(m, 2000)).toMatchObject({ xHeight: 976, headThick: 120, stem: 160 });
    const side = besideLatin(setSource(p, { settings: { scripts: ['Beng', 'Latn'] } }), m); expect(side).toMatchObject({ script: 'Beng', from: 'drawn', body: 620, xHeight: 533, capHeight: 707 }); expect(side.fits).toBe(false); expect(besideLatin(await make('abcd'))).toBeNull();
    expect(renderToString(<MeasurePage project={p} apply={() => {}} />)).toContain('Latin letters beside Bengali');
  });
});

describe('the room of a line', () => {
  it('counts where the marks are set, not where they were drawn, and makes a line that holds them', async () => {
    let p = await make('nm'); p = draw(p, 'n', [box(50, 0, 130, 600)]); p = draw(p, 'm', [box(50, 0, 130, 100)]); const n = at(p, 'n'); const m = at(p, 'm');
    const word = { text: 'nm', advance: 600, glyphs: [{ gid: n, x: 0, y: 0 }, { gid: m, x: 0, y: 900 }, { gid: m, x: 0, y: -400 }] }; const far = reachOf(p, [{ text: 'n', advance: 600, glyphs: [{ gid: n, x: 0, y: 0 }] }, word]);
    expect(far.top).toMatchObject({ y: 1000, word }); expect(far.bottom.y).toBe(-400); const line = lineOf(p); const said = roomSaid(p, far); expect(said.over).toBe(line.top - 1000); expect(said.fits).toBe(false); expect(said.cutTop).toBe(Math.max(0, 1000 - p.os2.usWinAscent));
    const q = withRoom(p, said.want); expect(roomSaid(q, far)).toMatchObject({ fits: true, cutTop: 0, cutBottom: 0 }); const only = withoutCuts(p, far); expect(lineOf(only).top).toBe(line.top); expect(roomSaid(only, far)).toMatchObject({ cutTop: 0, cutBottom: 0 });
    expect(renderToString(<LineRoom project={p} apply={() => {}} />)).toContain('Measure real words');
  });
});
