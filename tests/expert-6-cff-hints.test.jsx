// PostScript hints in an .otf: zones, stroke widths and level strokes are told, and not a point of the drawing moves.
import { describe, expect, it } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import * as opentype from 'opentype.js';
import { blueZones, stemHints, strokesOf } from '../src/fontlab/engine/cffHints.js';
import { buildOtf } from '../src/fontlab/engine/otf.js';
import { openProject } from '../src/fontlab/engine/project.js';
import { readSfnt } from '../src/fontlab/engine/sfnt.js';
import HintingField from '../src/studio/HintingField.jsx';
import { makeTestFontBuffer } from './fixture.js';

const open = (buf) => openProject(buf, { parseCff: (b) => opentype.parse(b) });
const box = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y], i, l) => { const [a, b] = l[(i + 1) % 4]; return [{ x, y }, { x: a, y: b }]; });
const turned = (c) => c.map(s => s.slice().reverse()).reverse();

describe('the strokes of a letter', () => {
  it('an H has its bar, and the flat ends of its uprights on the zones', () => {
    const blues = blueZones([{ flat: 0, round: -12, kind: 'bottom' }, { flat: 700, round: 712, kind: 'top' }], 1000);
    expect(blues).toMatchObject({ blueValues: [-12, 0, 700, 712], otherBlues: [] });
    const H = [box(50, 0, 130, 700), box(400, 0, 480, 700), box(100, 320, 420, 390)];
    expect(stemHints(H, 1000, blues)).toEqual([[21, -21], [320, 70], [700, -20]]);
    expect(stemHints(H.map(turned), 1000, blues)).toEqual(stemHints(H, 1000, blues)); // whichever way it is drawn
  });
  it('a gap between two strokes is no stroke, and strokes over each other are not told together', () => {
    const E = [box(0, 0, 60, 700), box(0, 0, 400, 70), box(0, 320, 380, 390), box(0, 630, 400, 700)];
    expect(strokesOf(E, 1000).strokes.map(s => [s.lo, s.hi]).sort((a, b) => a[0] - b[0])).toEqual([[0, 70], [320, 390], [630, 700]]);
    const steps = stemHints([box(0, 100, 200, 170), box(300, 140, 700, 210)], 1000, null); expect(steps).toEqual([[140, 70]]); // the longer one
  });
  it('a slope and a dot too thick for a stroke say nothing', () => {
    const tilt = [[{ x: 0, y: 100 }, { x: 400, y: 200 }], [{ x: 400, y: 200 }, { x: 400, y: 270 }], [{ x: 400, y: 270 }, { x: 0, y: 170 }], [{ x: 0, y: 170 }, { x: 0, y: 100 }]];
    expect(stemHints([tilt, box(500, 100, 800, 400)], 1000, null)).toEqual([]);
  });
});

describe('zones', () => {
  it('stand from low to high, apart, and never a pixel tall where overshoots are kept away', () => {
    const z = blueZones([{ flat: 0, round: -40, kind: 'bottom' }, { flat: -210, round: -222, kind: 'bottom' }, { flat: 480, round: 492, kind: 'top' }, { flat: 494, round: 494, kind: 'top' }, { flat: 700, round: 690, kind: 'top' }], 1000);
    expect(z.blueValues).toEqual([-40, 0, 480, 492, 700, 700]); expect(z.otherBlues).toEqual([-222, -210]); expect(z.blueScale * 40).toBeLessThan(1);
  });
  it('without a baseline there are none', () => { expect(blueZones([{ flat: 500, round: 510, kind: 'top' }], 1000)).toBeNull(); });
});

describe('the file', () => {
  it('has the same drawing, widths and names with hints and without', async () => {
    const p = await open(makeTestFontBuffer()); const [plain, hinted] = [false, true].map(hints => buildOtf(p, opentype, { hints }));
    expect(buildOtf(p, opentype)).toEqual(plain); const [a, b] = [plain, hinted].map(x => opentype.parse(x));
    expect(readSfnt(hinted).tables.get('CFF ').length).toBeGreaterThan(readSfnt(plain).tables.get('CFF ').length);
    for (let i = 0; i < p.glyphs.length; i++) { const [x, y] = [a, b].map(f => f.glyphs.get(i)); expect(y.path.commands).toEqual(x.path.commands); expect([y.name, y.advanceWidth]).toEqual([x.name, x.advanceWidth]); }
    const q = await open(hinted); expect(q.glyphs.map(g => g.contours)).toEqual((await open(plain)).glyphs.map(g => g.contours));
  });
});

describe('the choice', () => {
  it('an .otf can have hints of its own kind; a font that is only smoothed in TrueType shows none', async () => {
    const project = await open(makeTestFontBuffer()); const html = (value, format) => renderToStaticMarkup(<HintingField project={project} value={value} onChange={() => {}} format={format} />);
    expect([...html('smooth', 'otf').matchAll(/<option value="(\w+)"( selected="")?/g)].map(m => m[1] + (m[2] ? '*' : ''))).toEqual(['auto', 'none*']);
    expect(html('auto', 'otf')).toContain('PostScript hints'); expect(html('auto', 'otf')).not.toContain('disabled=""');
    expect([...html('smooth', 'ttf').matchAll(/<option value="(\w+)"( selected="")?/g)].map(m => m[1] + (m[2] ? '*' : ''))).toEqual(['auto', 'smooth*', 'none']);
  });
});
