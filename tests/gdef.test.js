import { describe, it, expect } from 'vitest';
import * as opentype from 'opentype.js';
import { createFont, METRIC_PRESETS } from '../src/fontlab/engine/newFont.js';
import { compileProject, openProject } from '../src/fontlab/engine/project.js';
import { setMeta } from '../src/fontlab/engine/source.js';
import { readCarets, gdefWithDesign } from '../src/fontlab/engine/gdef.js';
import { readGdef } from '../src/fontlab/engine/layoutMerge.js';

const parseCff = (b) => opentype.parse(b);

describe('glyph classes and ligature carets', () => {
  it('writes carets and classes into GDEF and reads them back', async () => {
    let p = await createFont({ family: 'Carets', upm: 1000, metrics: METRIC_PRESETS.latin, cps: [0x66, 0x69, 0x301], opentype, parseCff });
    const f = p.glyphs.findIndex(g => g.unicodes.includes(0x66));
    const acute = p.glyphs.findIndex(g => g.unicodes.includes(0x301));
    p = setMeta(p, [f], { carets: [300], gdef: 'ligature' });
    p = setMeta(p, [acute], { gdef: 'mark' });
    const gdef = gdefWithDesign(p, null);
    expect(readCarets(gdef).get(f)).toEqual([300]);
    const back = await openProject(compileProject(p), { parseCff });
    const classes = readGdef(back.raw.GDEF).glyphClasses;
    expect(classes.get(f)).toBe(2);
    expect(classes.get(acute)).toBe(3);
    expect(readCarets(back.raw.GDEF).get(f)).toEqual([300]);
  });
});

describe('kerning groups for accented letters', () => {
  it('puts À and Á with A on both sides', async () => {
    const { groupAccented } = await import('../src/fontlab/engine/kernGroups.js');
    const { kernGroupOf } = await import('../src/fontlab/engine/source.js');
    const p = await createFont({ family: 'K', upm: 1000, metrics: METRIC_PRESETS.latin, cps: [0x41, 0xC0, 0xC1, 0x42], opentype, parseCff });
    const res = groupAccented(p);
    const name = (cp) => p.glyphs.find(g => g.unicodes.includes(cp)).name;
    expect(res.groups).toBe(1);
    expect(kernGroupOf(res.project, name(0xC1), 'left')).toBe('A');
    expect(kernGroupOf(res.project, name(0xC0), 'right')).toBe('A');
    expect(kernGroupOf(res.project, name(0x42), 'left')).toBe('');
  });
});

describe('PANOSE from the font', () => {
  it('reads the weight and a monospaced font', async () => {
    const { guessPanose } = await import('../src/fontlab/engine/panose.js');
    const p = await createFont({ family: 'P', upm: 1000, metrics: METRIC_PRESETS.latin, cps: [0x41, 0x42, 0x49, 0x69], opentype, parseCff });
    const drawn = [[{ x: 100, y: 0, on: true }, { x: 100, y: 500, on: true }, { x: 300, y: 500, on: true }]];
    const bold = { ...p, os2: { ...p.os2, usWeightClass: 700 }, glyphs: p.glyphs.map(g => ({ ...g, advance: 600, contours: drawn })) };
    const pan = guessPanose(bold);
    expect(pan[0]).toBe(2);
    expect(pan[2]).toBe(8);
    expect(pan[3]).toBe(9);
  });
});

describe('drawing helpers', () => {
  it('rapid contour: corners make lines, smooth points make curves', async () => {
    const { rapidContour } = await import('../src/fontlab/engine/drawTools.js');
    const square = rapidContour([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }]);
    expect(square.every(p => p.on)).toBe(true);
    const round = rapidContour([{ x: 0, y: 0, smooth: true }, { x: 100, y: 0, smooth: true }, { x: 100, y: 100, smooth: true }]);
    expect(round.some(p => !p.on)).toBe(true);
  });
  it('mesh warp moves points with their nodes and leaves an unbent mesh alone', async () => {
    const { meshWarp, meshNodes } = await import('../src/fontlab/engine/drawTools.js');
    const box = { x0: 0, y0: 0, x1: 100, y1: 100 };
    const cs = [[{ x: 0, y: 0, on: true }, { x: 100, y: 100, on: true }, { x: 50, y: 50, on: true }]];
    expect(meshWarp(cs, null, box, meshNodes(box))).toEqual(cs);
    const nodes = meshNodes(box); nodes[8] = { x: 120, y: 100 };
    const out = meshWarp(cs, null, box, nodes);
    const pts = out[0].filter(p => p.on); expect(pts[1].x).toBe(120);
    expect(pts[0].x).toBe(0);
    expect(pts[2].x).toBe(50);
  });
  it('mesh warp bends a straight edge between its points, and the chosen points stay the same ones', async () => {
    const { keysAfterWarp, meshWarp, meshNodes } = await import('../src/fontlab/engine/drawTools.js');
    const box = { x0: 0, y0: 0, x1: 300, y1: 60 }; const bar = [[{ x: 0, y: 0, on: true }, { x: 300, y: 0, on: true }, { x: 300, y: 60, on: true }, { x: 0, y: 60, on: true }]];
    const nodes = meshNodes(box); nodes[1] = { x: 150, y: -50 }; const [c] = meshWarp(bar, null, box, nodes);
    expect(c.map(p => (p.on ? 'o' : 'h')).join('')).toBe('ohhooo'); expect(c.slice(1, 3).every(p => p.cubic && p.y < -30)).toBe(true); expect(c[3]).toMatchObject({ x: 300, y: 0 });
    expect([...keysAfterWarp(bar, [c], new Set(['0:1', '0:3']))]).toEqual(['0:3', '0:5']);
    expect(meshWarp(bar, new Set(['0:2', '0:3']), box, nodes)[0]).toHaveLength(4); // the lower edge is not among the chosen
    nodes[1] = { x: 180, y: 0 }; expect(meshWarp(bar, null, box, nodes)[0]).toHaveLength(4); // drawn along itself an edge stays straight
  });
});
