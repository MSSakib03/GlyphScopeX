// Designs go with the font: into another master, and into the styles made from it (a Bold, an Italic).
import { describe, it, expect, beforeAll } from 'vitest';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { boundsOfContours } from '../src/fontlab/engine/outline.js';
import { useDesign, dropDesign, dropAllDesigns, designedBase, designedCount, drawnBefore, designNow, styleWithDesigns, withDesigns } from '../src/fontlab/engine/designs.js';
import { addMaster, masterAsProject, masterGlyph, removeMaster, setMasterGlyph } from '../src/fontlab/engine/masters.js';
import { makeStyle } from '../src/fontlab/engine/family.js';
import { styleFrom } from '../src/fontlab/engine/headStyle.js';
import { renameMaster } from '../src/studio/masterTools.js';
import * as opentype from 'opentype.js';
import { makeTestFontBuffer } from './fixture.js';
import { openProject } from '../src/fontlab/engine/project.js';
import { addGlyph } from '../src/fontlab/engine/edits.js';
import { FONTS } from './designs-hand.js';

beforeAll(async () => { await loadPathOps(); });

let START = null;
/** A real font file's project with the hand-written letters n o H p in it (its own A V B f i stay). */
const font = () => START;
beforeAll(async () => { let p = await openProject(makeTestFontBuffer(), { parseCff: b => opentype.parse(b) }); FONTS.Latn().glyphs.slice(1).filter(g => g.name !== 'uni0069').forEach((g) => { p = addGlyph(p, g); }); START = { ...p, design: { ...p.design, settings: { scripts: ['Latn'] } } }; });
const box = (cs) => boundsOfContours(cs);
const lean = (cs) => { const b = box(cs); const at = (y) => { let lo = Infinity; cs.forEach(c => c.forEach((q) => { if (Math.abs(q.y - y) < 40 && q.x < lo) lo = q.x; })); return lo; }; return at(b.yMax - 20) - at(b.yMin + 20); };
const outlines = (p) => p.glyphs.map(g => g.contours);
const bold = (p) => addMaster(p, { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', default: 400 } }).project;
const shifted = (cs, dx) => cs.map(c => c.map(q => ({ ...q, x: q.x + dx })));

describe('a design in another master', () => {
  it('a master added to a font with a design on shows the design and knows its drawing', () => {
    const drawn = font(); const on = useDesign(drawn, 'slant', { angle: 12 }).project; const p = bold(on);
    const H = p.glyphs.findIndex(g => g.name === 'uni0048'); const there = masterGlyph(p, H, 'Bold');
    expect(there.own).toBe(true); expect(there.contours).toEqual(on.glyphs[H].contours);
    expect(designedBase(p.glyphs[H], 'Bold').contours).toEqual(drawn.glyphs[H].contours);
    // taking the design back gives the drawing in both masters
    const off = dropDesign(p, 'slant').project; expect(off.glyphs[H].contours).toEqual(drawn.glyphs[H].contours); expect(masterGlyph(off, H, 'Bold').contours).toEqual(drawn.glyphs[H].contours); expect(off.glyphs[H].meta?.designed).toBeUndefined();
  });
  it('a design put on a font with two masters redraws both, each from its own drawing', () => {
    let p = bold(font()); const H = p.glyphs.findIndex(g => g.name === 'uni0048'); const own = shifted(p.glyphs[H].contours, 40);
    p = setMasterGlyph(p, H, 'Bold', { contours: own, advance: 780 });
    const on = useDesign(p, 'slant', { angle: 12 }).project; const main = on.glyphs[H]; const there = masterGlyph(on, H, 'Bold');
    expect(lean(main.contours)).toBeGreaterThan(60); expect(lean(there.contours)).toBeGreaterThan(60);
    expect(box(there.contours).xMin - box(main.contours).xMin).toBeGreaterThan(30); expect(there.advance).toBe(780); // its own drawing, its own width
    expect(designedBase(on.glyphs[H], 'Bold').contours).toEqual(own); expect(designedCount(on).stale).toBe(0); expect(designedCount(on).shown).toBeGreaterThan(4);
    // the font as drawn has both masters as drawn
    expect(masterGlyph(drawnBefore(on), H, 'Bold').contours).toEqual(own);
    // a second pass changes nothing
    expect(withDesigns(on).changed).toBe(0);
    // changing the strength redraws the master from its drawing, not from what it showed
    const more = useDesign(on, 'slant', { angle: 20 }).project; expect(lean(masterGlyph(more, H, 'Bold').contours)).toBeGreaterThan(lean(there.contours)); expect(designedBase(more.glyphs[H], 'Bold').contours).toEqual(own);
    const off = dropAllDesigns(more).project; expect(masterGlyph(off, H, 'Bold').contours).toEqual(own); expect(off.glyphs[H].contours).toEqual(p.glyphs[H].contours);
  });
  it('the master seen as a font of its own has the design and its drawing', () => {
    const on = useDesign(bold(font()), 'slant', { angle: 12 }).project; const there = masterAsProject(on, 'Bold'); const H = there.glyphs.findIndex(g => g.name === 'uni0048');
    expect(designedBase(there.glyphs[H])).not.toBe(null); expect(designedCount(there).stale).toBe(0);
  });
  it('a master drawn on since keeps what was drawn, and gets the design again from it', () => {
    const on = useDesign(bold(font()), 'slant', { angle: 12 }).project; const H = on.glyphs.findIndex(g => g.name === 'uni0048'); const moved = shifted(on.glyphs[H].contours, 15);
    // moved as a whole it still shows its design, and its drawing has moved with it
    const slid = setMasterGlyph(on, H, 'Bold', { contours: moved, advance: 700 }); expect(designedBase(slid.glyphs[H], 'Bold').contours).toEqual(shifted(designedBase(on.glyphs[H], 'Bold').contours, 15));
    const mine = moved.map((c, i) => c.map((q, k) => (i === 0 && k === 2 ? { ...q, x: q.x + 33 } : q)));
    const drawnOn = setMasterGlyph(on, H, 'Bold', { contours: mine, advance: 700 }); expect(designedBase(drawnOn.glyphs[H], 'Bold')).toBe(null);
    expect(masterGlyph(drawnBefore(drawnOn), H, 'Bold').contours).toEqual(mine); expect(designedBase(drawnOn.glyphs[H])).not.toBe(null); // the main master is as it was
    const again = withDesigns(drawnOn).project; expect(designedBase(again.glyphs[H], 'Bold').contours).toEqual(mine);
  });
  it('the notes follow a master that gets another name, and go with one that is removed', () => {
    const on = useDesign(bold(font()), 'slant', { angle: 12 }).project; const H = on.glyphs.findIndex(g => g.name === 'uni0048');
    const named = renameMaster(on, 'Bold', 'Black'); expect(designedBase(named.glyphs[H], 'Black')).not.toBe(null); expect(withDesigns(named).changed).toBe(0);
    const gone = removeMaster(on, 'Bold'); expect(gone.glyphs[H].meta.designed.masters).toBeUndefined(); expect(designedBase(gone.glyphs[H])).not.toBe(null);
  });
});

describe('a design in the styles made from the font', () => {
  it('a Bold of a font with a design on is made from the drawings and gets the design put on', async () => {
    const drawn = font(); const on = useDesign(drawn, 'slant', { angle: 12 }).project; const H = on.glyphs.findIndex(g => g.name === 'uni0048');
    const plain = (await makeStyle(drawn, { weight: 700 })).project;
    const res = await styleFrom(on, p => styleWithDesigns(p, d => makeStyle(d, { weight: 700 }))); const made = res.project;
    expect(designNow(made, 'slant')).toEqual({ angle: 12 }); expect(designedCount(made)).toEqual(designedCount(on));
    expect(designedBase(made.glyphs[H]).contours).toEqual(plain.glyphs[H].contours); // the drawing in the Bold is the Bold of the drawing
    expect(lean(made.glyphs[H].contours)).toBeGreaterThan(60);
    // and it comes off there as it does in the Regular
    const off = dropDesign(made, 'slant').project; expect(outlines(off)).toEqual(outlines(plain));
  });
  it('a hollow letter stays hollow in the Bold: the counter is not filled by the weight', async () => {
    const drawn = font(); const on = useDesign(drawn, 'hollow', {}).project; const l = on.glyphs.findIndex(g => g.name === 'uni0048'); expect(on.glyphs[l].contours.length).toBeGreaterThan(drawn.glyphs[l].contours.length - 3);
    const made = (await styleFrom(on, p => styleWithDesigns(p, d => makeStyle(d, { weight: 900 })))).project;
    const again = useDesign((await makeStyle(drawn, { weight: 900 })).project, 'hollow', {}).project;
    expect(made.glyphs[l].contours).toEqual(again.glyphs[l].contours);
  });
  it('a preview of a few glyphs leaves the others as they are shown', async () => {
    const on = useDesign(font(), 'slant', { angle: 12 }).project; const H = on.glyphs.findIndex(g => g.name === 'uni0048'); const o = on.glyphs.findIndex(g => g.name === 'uni006F');
    const made = (await styleWithDesigns(on, d => makeStyle(d, { weight: 700 }, { gids: [H] }))).project;
    expect(designedBase(made.glyphs[H])).not.toBe(null); expect(made.glyphs[o].contours).toEqual(on.glyphs[o].contours);
  });
  it('a font without designs is made as before', async () => {
    const drawn = font(); const a = (await styleWithDesigns(drawn, d => makeStyle(d, { weight: 700 }))).project; const b = (await makeStyle(drawn, { weight: 700 })).project; expect(outlines(a)).toEqual(outlines(b));
  });
});
