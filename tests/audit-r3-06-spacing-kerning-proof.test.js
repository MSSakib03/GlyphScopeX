// Spacing and kerning, third look: links that would put a typed value back, tools for the whole font with a design on, letters made larger with their marks and kerning, old kerning tables in Collisions.
import { describe, it, expect, beforeAll } from 'vitest';
import * as opentype from 'opentype.js';
import { FONTS } from './designs-hand.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { createFont, METRIC_PRESETS } from '../src/fontlab/engine/newFont.js';
import { setOutline, setSpacing } from '../src/fontlab/engine/edits.js';
import { exactBounds } from '../src/fontlab/engine/outline.js';
import { compileProject } from '../src/fontlab/engine/project.js';
import { followAll } from '../src/fontlab/engine/follow.js';
import { resolveMetrics } from '../src/fontlab/engine/metricsExpr.js';
import { setMeta, setSource } from '../src/fontlab/engine/source.js';
import { addMaster, masterAsProject, placesResized } from '../src/fontlab/engine/masters.js';
import { designedCount, dropDesign, useDesign as putDesign } from '../src/fontlab/engine/designs.js';
import { fitLetters, nudgeLetters, resizeAll } from '../src/fontlab/engine/lineUp.js';
import { tidyHand } from '../src/fontlab/engine/tidyHand.js';
import { staleSides, withProposedSides } from '../src/fontlab/engine/sidesAfterStroke.js';
import { shapeWords } from '../src/fontlab/engine/collisions.js';
import { setKern, kernFor } from '../src/fontlab/engine/kerning.js';
import { getHarfBuzz } from '../src/utils/hb.js';
import { brokenLinks, setSideLink, setSideValue, sidesOf, typedSides } from '../src/studio/sideLinks.js';
import { drawnInMasters, proposedAsDrawn, staleAsDrawn } from '../src/studio/beneathDesigns.js';

beforeAll(async () => { await loadPathOps(); });
const box = (x0, y0, x1, y1) => [[x0, y0], [x0, y1], [x1, y1], [x1, y0]].map(([x, y]) => ({ x, y, on: true }));
const at = (p, ch) => p.glyphs.findIndex(g => g.unicodes.includes(ch.codePointAt(0)));
const nm = (p, ch) => p.glyphs[at(p, ch)].name;
const make = async (chars) => { let p = await createFont({ family: 'Audit', upm: 1000, metrics: METRIC_PRESETS.latin, cps: [...chars].map(c => c.codePointAt(0)), opentype, parseCff: b => opentype.parse(b) }); [...chars].forEach((c, i) => { p = setSpacing(setOutline(p, at(p, c), { contours: [box(0, 0, 300 + i * 20, 500)], components: [] }), at(p, c), { lsb: 50 + i, rsb: 60 + i }); }); return p; };

describe('a side or a width given by hand', () => {
  it('stands though the width follows another letter, wherever the right side is given', async () => {
    const p = await make('no'); const [n, o] = ['n', 'o'].map(c => at(p, c)); const q = setSideLink(p, o, 'w', 'n');
    const set = setSideValue(q, o, 'r', 7); expect(sidesOf(set, o)).toMatchObject({ rsb: 7, links: { w: '' } });
    const later = followAll(set, setSpacing(set, n, { lsb: 90, rsb: 90 })); expect(sidesOf(later, o).rsb).toBe(7);
    expect(sidesOf(setSideValue(q, o, 'l', 20), o)).toMatchObject({ lsb: 20, links: { w: 'n' } }); // (the width goes on following)
  });
  it('a width takes the place of the right side’s link, and a mirrored left side goes with it', async () => {
    const p = await make('no'); const [n, o] = ['n', 'o'].map(c => at(p, c)); const typed = typedSides(setSideLink(p, o, 'r', 'n'), o, { advance: 700 });
    expect(sidesOf(typed, o)).toMatchObject({ advance: 700, links: { r: '' } }); expect(sidesOf(followAll(typed, setSpacing(typed, n, { lsb: 9, rsb: 9 })), o).advance).toBe(700);
    expect(sidesOf(typedSides(setSideLink(p, o, 'l', '|'), o, { advance: 720 }), o)).toMatchObject({ lsb: 200, rsb: 200, advance: 720, links: { l: '|' } });
  });
});

describe('spacing links', () => {
  it('a side that follows the right side of a letter with a linked width takes the new one', async () => {
    let p = await make('nohm'); const [n, o, h] = ['n', 'o', 'h'].map(c => at(p, c)); p = setSideLink(setSideLink(p, o, 'w', 'n'), h, 'r', 'o'); p = resolveMetrics(p).project;
    const q = followAll(p, setSpacing(p, n, { lsb: 10, rsb: 300 })); expect(q.glyphs[o].advance).toBe(q.glyphs[n].advance); expect(sidesOf(q, h).rsb).toBe(sidesOf(q, o).rsb);
  });
  it('a width that follows a letter whose right side follows it back is a circle', async () => {
    let p = await make('no'); const [n, o] = ['n', 'o'].map(c => at(p, c)); p = setMeta(setMeta(p, [o], { metrics: { w: 'n' } }), [n], { metrics: { r: 'o' } });
    expect([...brokenLinks(p).keys()].sort()).toEqual([n, o].sort()); expect(resolveMetrics(p).changed).toEqual([]);
  });
  it('a broken link is told alone: not the side that mirrors it, nor a letter that follows the other side', async () => {
    let p = await make('noh'); const [o, h] = ['o', 'h'].map(c => at(p, c)); p = setMeta(setMeta(p, [o], { metrics: { l: 'gone', r: '|', w: 'gone' } }), [h], { metrics: { r: 'n' } });
    const bad = brokenLinks(p); expect([...bad.keys()]).toEqual([o]); expect(Object.keys(bad.get(o)).sort()).toEqual(['l', 'w']);
  });
});

describe('tools for the whole font with a design on', () => {
  const font = () => ({ names: [], raw: {}, ...FONTS.Latn() }); const bold = (p) => addMaster(p, { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', name: 'Weight', default: 400 } }).project;
  const looks = (p) => p.glyphs.map(g => [g.advance, g.contours.length ? Object.values(exactBounds(g.contours)).map(Math.round) : null]);
  it('letters made larger, moved or put on the line keep their drawing beneath the design, in every master', () => {
    const p = bold(font()); const on = followAll(p, putDesign(p, 'slant', { angle: 12 }).project); expect(designedCount(on)).toEqual({ shown: 5, stale: 0 });
    [(_, q) => resizeAll(q, 1.1), (_, q) => nudgeLetters(q, [1, 2], { size: 1.1, up: 20 }), (seen, q) => fitLetters(seen, null, { into: q }).project, (seen, q) => tidyHand(seen, [1, 2, 3], { into: q }).project].forEach((tool) => {
      const q = followAll(on, drawnInMasters(on, tool)); expect(designedCount(q)).toEqual({ shown: 5, stale: 0 }); expect(looks(q)).not.toEqual(looks(on));
      const back = followAll(q, dropDesign(q, 'slant').project); const want = followAll(p, drawnInMasters(p, tool)); expect(looks(back)).toEqual(looks(want)); expect(looks(masterAsProject(back, 'Bold'))).toEqual(looks(masterAsProject(want, 'Bold')));
    });
  });
  it('a design does not make letters ask for other sides; those that want them get them as they were drawn', () => {
    let p = font(); const all = p.glyphs.map((_, i) => i).slice(1); for (let i = 0; i < 2; i++) p = withProposedSides(p, all).project; const want = looks(p); expect(staleSides(p)).toEqual([]);
    const on = followAll(p, putDesign(p, 'slant', { angle: 12 }).project); expect(staleSides(on).length).toBeGreaterThan(0); expect(staleAsDrawn(on)).toEqual([]);
    const off = setMeta(setSpacing(p, 2, { lsb: 5, rsb: 200 }), [2], { sidesBy: 'proposal' }); const leaning = followAll(off, putDesign(off, 'slant', { angle: 12 }).project); expect(staleAsDrawn(leaning).map(x => x.gid)).toEqual([2]);
    const q = followAll(leaning, proposedAsDrawn(leaning, [2]).project); expect(looks(followAll(q, dropDesign(q, 'slant').project))).toEqual(want);
  });
});

describe('every letter larger', () => {
  it('takes kerning, mark places, joins and what a master brought along', async () => {
    let p = await make('AVq'); p = setKern(p, nm(p, 'A'), nm(p, 'V'), -80); p = { ...p, rules: [{ kind: 'kern', feature: 'kern', input: ['x', 'y'], value: 50 }], anchors: [{ id: 'top', kind: 'base', marks: { acute: [100, 500] }, bases: { q: [150, 510] } }, { id: 'auto', auto: { scripts: ['Latn'] }, marks: { dot: [10, 20] }, bases: { q: [30, 40] } }] };
    p = setMeta(p, [at(p, 'q')], { curs: { entry: [0, 100] } }); p = setSource(p, { masters: [{ name: 'Bold', location: {}, layout: { glyphs: [], since: { kerning: { 'A|V': -80 } } } }], settings: { heightKern: { step: 100, rows: [{ left: 'a', by: [10, -20, 0] }] } } });
    const q = placesResized(p, 1.5); expect(kernFor(q, nm(p, 'A'), nm(p, 'V')).value).toBe(-120); expect(q.rules[0].value).toBe(75); expect(q.anchors[0]).toMatchObject({ marks: { acute: [150, 750] }, bases: { q: [225, 765] } }); expect(q.anchors[1]).toBe(p.anchors[1]);
    expect(q.glyphs[at(p, 'q')].meta.curs).toEqual({ entry: [0, 150] }); expect(q.design.masters[0].layout.since.kerning).toEqual({ 'A|V': -120 }); expect(q.design.settings.heightKern).toEqual({ step: 150, rows: [{ left: 'a', by: [15, -30, 0] }] });
  });
});

/** An old 'kern' table with one pair. */
const kernTable = (l, r, v) => { const b = new DataView(new ArrayBuffer(4 + 14 + 6)); [0, 1, 0, 20, 1, 1, 6, 0, 0, l, r, v].forEach((x, i) => b.setInt16(i * 2, x)); return new Uint8Array(b.buffer); };
it('Collisions sets the words of a font with an old kern table as text shows them', async () => {
  let p = await make('AV'); const [A, V] = [at(p, 'A'), at(p, 'V')]; p = { ...p, raw: { ...p.raw, kern: kernTable(A, V, -90) } }; expect(kernFor(p, nm(p, 'A'), nm(p, 'V')).value).toBe(-90);
  const [w] = shapeWords(await getHarfBuzz(), compileProject(p), ['AV']); expect(w.glyphs[1].x).toBe(p.glyphs[A].advance - 90);
  const big = placesResized(p, 2); expect(kernFor(big, nm(p, 'A'), nm(p, 'V')).value).toBe(-180);
});
