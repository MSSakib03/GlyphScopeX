// "Smooth" for variable fonts: a note for Windows, and not a point of any style moves. Snapping is never offered for them.
import { beforeAll, describe, expect, it } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import * as opentype from 'opentype.js';
import { buildFontFile } from '../src/fontlab/labExport.js';
import { METRIC_PRESETS, createFont } from '../src/fontlab/engine/newFont.js';
import { openProject } from '../src/fontlab/engine/project.js';
import { addMaster, buildFromMasters, setMasterGlyph } from '../src/fontlab/engine/masters.js';
import { readSfnt } from '../src/fontlab/engine/sfnt.js';
import { hintedFont } from '../src/fontlab/engine/ttInterp.js';
import { defaultHinting, hintingChoices } from '../src/studio/hinting.js';
import HintingField from '../src/studio/HintingField.jsx';

const parseCff = (b) => opentype.parse(b); const box = (w) => [[[100, 0], [100 + w, 0], [100 + w, 700], [100, 700]].map(([x, y]) => ({ x, y, on: true }))];
let p; let variable;
beforeAll(async () => {
  p = await createFont({ family: 'V', upm: 1000, metrics: METRIC_PRESETS.latin, cps: [72, 73], opentype, parseCff }); p = { ...p, glyphs: p.glyphs.map(g => (g.unicodes.length ? { ...g, advance: 600, contours: box(200) } : g)) };
  p = addMaster(p, { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', name: 'Weight', default: 400 } }).project; const gid = p.glyphs.findIndex(g => g.unicodes.includes(72)); p = setMasterGlyph(p, 'Bold', gid, { contours: box(330), advance: 700 });
  variable = buildFromMasters(p).project;
});

describe('a variable font', () => {
  it('that is smoothed has the outlines and what varies byte for byte as without hints', async () => {
    const [plain, smooth] = await Promise.all(['none', 'smooth'].map(async hinting => readSfnt(await buildFontFile(variable, { hinting })).tables));
    expect(plain.has('gvar')).toBe(true); ['glyf', 'loca', 'gvar', 'hmtx', 'fvar'].forEach(t => expect(smooth.get(t)).toEqual(plain.get(t)));
    expect([...smooth.get('gasp')]).toEqual([0, 1, 0, 1, 0xFF, 0xFF, 0, 0x0A]); expect(smooth.has('prep')).toBe(true); ['cvt ', 'fpgm', 'cvar'].forEach(t => expect(smooth.has(t)).toBe(false));
    const at = hintedFont(smooth).at(12); expect(at.failed).toBeFalsy(); // (the program at its start runs without fault)
  });
  it('is offered smoothing and none, never snapping', () => {
    [hintingChoices(variable), hintingChoices(p, { joined: true })].forEach(l => expect(l).toEqual(['smooth', 'none'])); expect(hintingChoices(p)).toEqual(['auto', 'smooth', 'none']); expect([defaultHinting(variable), defaultHinting(p, { joined: true })]).toEqual(['smooth', 'smooth']);
    const html = renderToStaticMarkup(<HintingField project={p} joined value="auto" onChange={() => {}} format="ttf" />); expect(html).not.toContain('snap to pixels'); expect(html).toContain('value="smooth"');
  });
  it('that came with hints of its own may keep them', async () => {
    const opened = await openProject(await buildFontFile(variable, { hinting: 'smooth' }), { parseCff }); expect(hintingChoices(opened)).toEqual(['keep', 'smooth', 'none']); expect(defaultHinting(opened)).toBe('keep'); expect(defaultHinting(opened, { joined: true })).toBe('smooth');
  });
});
