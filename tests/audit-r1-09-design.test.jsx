// The design part looked over: what a design or a headline style makes of a letter, and what comes back when it is taken off.
import { describe, it, expect, beforeAll, vi } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import * as opentype from 'opentype.js';
import { makeTestFontBuffer } from './fixture.js';
import { FONTS } from './designs-hand.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { exactBounds } from '../src/fontlab/engine/outline.js';
import { openProject } from '../src/fontlab/engine/project.js';
import { followAll } from '../src/fontlab/engine/follow.js';
import { addGlyph, setSpacing } from '../src/fontlab/engine/edits.js';
import { setMeta } from '../src/fontlab/engine/source.js';
import { inkArea } from '../src/fontlab/engine/designOps.js';
import { designedBase, dropAllDesigns, dropDesign, guidesFollow, masterWithDesigns, useDesign as putDesign, withDesigns } from '../src/fontlab/engine/designs.js';
import { drawnOf } from '../src/fontlab/engine/headStyle.js';
import { headedBase, makeSignWidths, setHeadline } from '../src/fontlab/engine/headline.js';
import { setType } from '../src/fontlab/engine/fontTypes.js';
import { layersOf } from '../src/fontlab/engine/layers.js';
import { shippedContours } from '../src/fontlab/engine/layerOps.js';
import { setEffects } from '../src/fontlab/engine/layerEffects.js';
import { addMaster } from '../src/fontlab/engine/masters.js';
import { layBars } from '../src/fontlab/engine/matraBar.js';
import { addOrnaments, ornamentGid, ORNAMENTS } from '../src/fontlab/engine/ornaments.js';
import { addSlider, dropSlider } from '../src/fontlab/engine/partSliders.js';
import { makePart } from '../src/fontlab/engine/sharedParts.js';
import DesignsPage from '../src/studio/DesignsPage.jsx';
import HeadlineBars from '../src/studio/HeadlineBars.jsx';

// (the letters without a headline are looked for in the background: a list of the project before can be told here)
const worked = vi.hoisted(() => ({ last: null }));
vi.mock('../src/studio/useWorked', async (load) => { const real = await load(); return { ...real, useWorked: (...a) => (worked.last ? [worked.last, false] : real.useWorked(...a)) }; });

beforeAll(async () => { await loadPathOps(); });
const box = (x0, y0, x1, y1) => [[x0, y0], [x0, y1], [x1, y1], [x1, y0]].map(([x, y]) => ({ x, y, on: true }));
const bounds = (cs) => exactBounds(cs); const at = (p, name) => p.glyphs.findIndex(g => g.name === name && !g.removed); const J = JSON.stringify;
const put = (p, id, s) => followAll(p, putDesign(p, id, s).project); const drop = (p, id) => followAll(p, dropDesign(p, id).project); const headed = (p, style, amount = 30) => followAll(p, setHeadline(p, { style, amount }).project);
const withGlyph = (p, i, g) => ({ ...p, glyphs: p.glyphs.map((x, k) => (k === i ? { ...x, ...g } : x)) }); const movePoint = (cs, dx, dy, ok = () => true) => { let done = false; return cs.map(c => c.map((q) => { if (done || !ok(q)) return q; done = true; return { ...q, x: q.x + dx, y: q.y + dy }; })); };
const real = async () => openProject(makeTestFontBuffer(), { parseCff: b => opentype.parse(b) });

describe('a change by hand is never taken for no change', () => {
  it('a point moved by 13 across and 7 down ends a design’s hold on the drawing', () => {
    const p = put(FONTS.Latn(), 'slant', { angle: 10 }); const g = p.glyphs[4]; expect(designedBase(g)).not.toBe(null);
    let k = 0; expect(designedBase({ ...g, contours: movePoint(g.contours, 13, -7, () => k++ === 3) })).toBe(null);
  });
  it('a point moved by 1 across and 7 down under a headline style goes to the drawing', () => {
    const p = headed(FONTS.Beng(), 'double'); const foot = q => q.on && q.y < 100;
    const next = withGlyph(p, 1, { contours: movePoint(p.glyphs[1].contours, 1, -7, foot) }); const after = followAll(p, next);
    expect(after.glyphs[1].contours).toEqual(next.glyphs[1].contours); expect(J(headedBase(after.glyphs[1]))).not.toBe(J(headedBase(p.glyphs[1])));
  });
  it('a font saved with the older notes still knows its drawings', () => {
    const p = headed(FONTS.Beng(), 'double'); const g = p.glyphs[1];
    let own = 5381; g.contours.forEach(c => c.forEach((q) => { own = (Math.imul(own, 33) ^ (Math.round(q.x) * 7 + Math.round(q.y))) >>> 0; }));
    const old = { ...g, contours: g.contours.map(c => c.slice()), meta: { ...g.meta, headed: { ...g.meta.headed, key: own } } }; expect(headedBase(old)).toEqual(headedBase(g));
    const d = put(FONTS.Latn(), 'slant', { angle: 10 }).glyphs[4]; const o = d.contours[0][0]; let k = 5381;
    d.contours.forEach((c) => { k = (Math.imul(k, 33) ^ c.length) >>> 0; c.forEach((q) => { k = (Math.imul(k, 33) ^ (Math.round(q.x - o.x) * 7 + Math.round(q.y - o.y) * 13 + (q.on ? 1 : 0))) >>> 0; }); });
    expect(designedBase({ ...d, meta: { ...d.meta, designed: { ...d.meta.designed, key: k } } }).contours).toEqual(designedBase(d).contours);
  });
});

describe('marks and letters built from others', () => {
  const accented = () => { let p = FONTS.Latn(); p = addGlyph(p, { name: 'acutecomb', unicodes: [0x301], advance: 0, contours: [box(-60, 760, 20, 960)] }); const mark = p.glyphs.length - 1; const part = (glyph, dx, dy = 0) => ({ glyph, a: 1, b: 0, c: 0, d: 1, dx, dy });
    p = addGlyph(p, { name: 'Hacute', unicodes: [], advance: 700, components: [part(at(p, 'uni0048'), 0), part(mark, 370, 40)] }); p = addGlyph(p, { name: 'nacute', advance: 600, components: [part(at(p, 'uni006E'), 0), part(mark, 320)] }); return addGlyph(p, { name: 'n_n', advance: 1200, components: [part(at(p, 'uni006E'), 0), part(at(p, 'uni006E'), 600)] }); };
  it('a mark without a width keeps none, grows about its middle, and gets no serif', () => {
    const p = accented(); const i = at(p, 'acutecomb');
    [['weight', { amount: 25 }], ['weight', { amount: -20 }], ['width', { width: 80 }], ['serifs', { kind: 'slab' }]].forEach(([id, s]) => { const g = put(p, id, s).glyphs[i]; const b = bounds(g.contours); expect(g.advance).toBe(0); expect(Math.abs((b.xMin + b.xMax) / 2 + 20)).toBeLessThanOrEqual(1); });
    expect(put(p, 'serifs', { kind: 'slab' }).glyphs[i].contours).toEqual(p.glyphs[i].contours); expect(put(p, 'ends', { shape: 'ball' }).glyphs[i].contours).toEqual(p.glyphs[i].contours);
  });
  it('an accented letter is as wide as its letter is now, with the accent over its middle', () => {
    const p = accented(); const H = at(p, 'uni0048'); const A = at(p, 'Hacute');
    [['serifs', {}], ['width', { width: 80 }], ['weight', { amount: 25 }]].forEach(([id, s]) => {
      const q = put(p, id, s); const by = q.glyphs[H].advance - p.glyphs[H].advance; expect(by).not.toBe(0); expect(q.glyphs[A].advance).toBe(700 + by); expect(q.glyphs[A].components.map(c => c.dx)).toEqual([0, 370 + Math.round(by / 2)]);
      const two = q.glyphs[at(p, 'n_n')]; const n = q.glyphs[at(p, 'uni006E')].advance; expect([two.advance, two.components[1].dx]).toEqual([2 * n, n]);
      expect(withDesigns(q).changed).toBe(0); const off = drop(q, id); expect(off.glyphs.map(g => [g.advance, g.components])).toEqual(p.glyphs.map(g => [g.advance, g.components])); expect(off.glyphs[A].meta?.designed).toBeUndefined();
    });
  });
  it('an accent rises with the letter under it, and leans with it from where it stands', () => {
    const p = accented(); const top = (q, i) => bounds(q.glyphs[i].contours).yMax; const n = at(p, 'uni006E'); const tall = put(p, 'x-height', { height: 120 }); const by = Math.round(top(tall, n) - top(p, n)); expect(by).toBeGreaterThan(60);
    expect(tall.glyphs[at(p, 'nacute')].components[1]).toMatchObject({ dx: 320, dy: by }); expect(tall.glyphs[at(p, 'Hacute')].components).toEqual(p.glyphs[at(p, 'Hacute')].components);
    expect(put(p, 'slant', { angle: 20 }).glyphs[at(p, 'Hacute')].components[1].dx).toBe(370 + Math.round(40 * Math.tan(Math.PI / 9)));
    // moved by hand meanwhile: it stays moved when the design goes
    const moved = withGlyph(tall, at(p, 'nacute'), { components: tall.glyphs[at(p, 'nacute')].components.map((c, i) => (i ? { ...c, dx: c.dx + 9 } : c)) }); expect(drop(moved, 'x-height').glyphs[at(p, 'nacute')].components[1]).toMatchObject({ dx: 329, dy: 0 });
  });
});

describe('forms of a letter', () => {
  const cyr = () => { const p = FONTS.Cyrl(); return withGlyph(p, 1, { name: 'uni0432', unicodes: [0x432] }); };
  it('a form made while a design is on gets the design once, and comes off it with the letter', () => {
    const p = cyr(); const q = put(put(p, 'slant', { angle: 15 }), 'cyrl-forms', { which: 'bulgarian' }); const f = at(q, 'uni0432.bgr'); expect(f).toBeGreaterThan(0);
    const less = put(q, 'slant', { angle: 10 }); expect(less.glyphs[f].contours).toEqual(less.glyphs[1].contours);
    const off = drop(less, 'slant'); expect(off.glyphs[f].contours).toEqual(p.glyphs[1].contours);
    // and any other copy of a letter the same, wherever it stands
    const copy = addGlyph(put(p, 'slant', { angle: 15 }), { name: 'copy', advance: 640, contours: put(p, 'slant', { angle: 15 }).glyphs[1].contours.map(c => c.map(o => ({ ...o, x: o.x + 30 }))) });
    expect(bounds(drop(copy, 'slant').glyphs[copy.glyphs.length - 1].contours).xMax).toBe(bounds(p.glyphs[1].contours).xMax + 30);
  });
  it('nobody redrew a form that only shows another design: it goes with the setting that made it', () => {
    const q = put(put(cyr(), 'cyrl-forms', { which: 'bulgarian' }), 'wear', {}); expect(at(drop(q, 'cyrl-forms'), 'uni0432.bgr')).toBe(-1);
  });
  it('another form of a small letter is as tall as the letter, a superior one stays', () => {
    let p = FONTS.Latn(); const n = at(p, 'uni006E'); p = addGlyph(p, { name: 'uni006E.ss01', advance: 600, contours: p.glyphs[n].contours }); p = addGlyph(p, { name: 'uni006E.sups', advance: 600, contours: p.glyphs[n].contours });
    const q = put(p, 'x-height', { height: 120 }); expect(q.glyphs[at(p, 'uni006E.ss01')].contours).toEqual(q.glyphs[n].contours); expect(q.glyphs[at(p, 'uni006E.sups')].contours).toEqual(p.glyphs[n].contours);
  });
});

describe('a letter drawn in layers', () => {
  const ink = (g) => layersOf(g).filter(l => l.kind === 'ink'); const area = (g) => Math.round(inkArea(shippedContours(g)));
  const layered = (extra, fx) => { const p = FONTS.Beng(); let g = { name: 'uni09B9', unicodes: [0x9B9], advance: 700, contours: [box(0, 480, 700, 560), box(100, 0, 300, 500), box(150, 100, 250, 300)], components: [], meta: { layers: [{ id: 'g', kind: 'guides' }, { id: 'i1', kind: 'ink', name: 'A', n: 2 }, { id: 'i2', kind: 'ink', name: 'B', n: 1, ...extra }] } }; if (fx) g = setEffects(g, 'i2', { round: 20 }); return { ...p, glyphs: p.glyphs.map((x, i) => (i === 1 ? g : x)) }; };
  const kinds = [['cut out of the other', { mode: 'cut' }], ['left out of the font', { out: false }], ['plain', {}], ['with lasting effects', {}, true]];
  it.each(kinds)('a layer %s is there again when a design or a headline style is taken off', (_, extra, fx) => {
    const p = layered(extra, fx); const was = p.glyphs[1]; const same = (q) => { expect(q.glyphs[1].contours).toEqual(was.contours); expect(q.glyphs[1].meta.layers).toEqual(was.meta.layers); };
    [['weight', { amount: 10 }], ['corners', { radius: 3 }], ['slant', { angle: 5 }]].forEach(([id, s]) => { const q = put(p, id, s); expect(withDesigns(q).changed).toBe(0); same(drop(q, id)); });
    ['double', 'none'].forEach((style) => { const q = headed(p, style); expect(drawnOf(q).glyphs[1].meta.layers).toEqual(was.meta.layers); same(headed(q, 'plain')); const both = put(q, 'weight', { amount: 10 }); same(headed(drop(both, 'weight'), 'plain')); });
  });
  it('what is cut out stays cut out, and what is left out of the font stays out, while they are on', () => {
    const cut = layered({ mode: 'cut' }); const hole = 100 * 200; expect(area(put(cut, 'corners', { radius: 3 }).glyphs[1])).toBeGreaterThan(area(cut.glyphs[1]) - 700); expect(area(put(cut, 'corners', { radius: 3 }).glyphs[1])).toBeLessThan(area(cut.glyphs[1]) + 700);
    const whole = headed(layered({}), 'double').glyphs[1]; expect(area(headed(cut, 'double').glyphs[1])).toBe(area(whole) - hole);
    const out = layered({ out: false }); const far = withGlyph(out, 1, { contours: [...out.glyphs[1].contours.slice(0, 2), box(500, 0, 600, 200)] }); expect(area(headed(far, 'none').glyphs[1])).toBe(area(headed(layered({}), 'none').glyphs[1]));
  });
  it('effects of a layer go along when the letter was moved meanwhile, and are part of the shape when it was changed', () => {
    const p = layered({}, true); const x0 = (g) => g.meta.layers.find(l => l.fx).fx.from[''][0][0];
    const on = put(p, 'weight', { amount: 10 }); const moved = followAll(on, setSpacing(on, 1, { lsb: 40 })); expect(x0(drop(moved, 'weight').glyphs[1])).toBe(x0(p.glyphs[1]) + 40);
    const h = headed(p, 'double'); const foot = followAll(h, withGlyph(h, 1, { contours: h.glyphs[1].contours.map(c => c.map(q => (q.y === 0 ? { ...q, y: -20 } : q))) })); const back = headed(foot, 'plain').glyphs[1];
    expect(bounds(back.contours).yMin).toBe(-20); expect(ink(back).map(l => [l.id, l.n, !!l.fx])).toEqual([['i1', 2, false], ['i2', 1, false]]);
  });
});

describe('what the font knew of a drawing', () => {
  it('an outline of a design or a style has no hinting and no variation of another; the drawing has them again', () => {
    const p = withGlyph(FONTS.Beng(), 1, { vars: new Uint8Array([1, 2]), instructions: new Uint8Array([3]) }); const g = p.glyphs[1]; const s = headed(p, 'double').glyphs[1]; expect([s.vars, s.instructions]).toEqual([null, null]);
    const back = headed(headed(p, 'double'), 'plain').glyphs[1]; expect(back.vars).toBe(g.vars); expect(back.instructions).toBe(g.instructions);
    const d = drop(put(p, 'slant', { angle: 8 }), 'slant').glyphs[1]; expect(d.contours).toEqual(g.contours); expect(d.vars).toBe(g.vars); expect(d.instructions).toBe(g.instructions);
  });
  it('an outline that begins with an empty contour can take a design', () => { const p = withGlyph(FONTS.Latn(), 1, { contours: [[], box(100, 0, 200, 500)], meta: undefined }); const q = put(p, 'slant', { angle: 10 }); expect(q.glyphs[1].contours[1][1].x).toBeGreaterThan(150); expect(drop(q, 'slant').glyphs[1].contours).toEqual(p.glyphs[1].contours); });
});

describe('other masters', () => {
  it('taking the effect off a layer leaves a Bold that came from elsewhere its own drawing', async () => {
    let p = await real(); p = addGlyph(p, { name: 'bar', unicodes: [0x7C], advance: 300, contours: [box(100, 0, 200, 700)] }); const i = p.glyphs.length - 1; p = setMeta(p, [i], { layers: [{ id: 'g', kind: 'guides' }, { id: 'i1', kind: 'ink', name: 'A', n: 1 }] });
    p = followAll(p, withGlyph(p, i, setEffects(p.glyphs[i], 'i1', { round: 20 }))); const o = { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', default: 400 } };
    const heavy = withGlyph(p, i, { contours: p.glyphs[i].contours.map(c => c.map(q => ({ ...q, x: q.x > 150 ? q.x + 60 : q.x }))), advance: 360 });
    const q = followAll(p, addMaster(p, { ...o, source: heavy }).project); const off = setEffects(q.glyphs[i], 'i1', {}); expect(bounds(off.meta.masters.Bold.contours).xMax).toBe(260);
    // a copy of the main master knows its plain shapes, and loses the effect with it
    const c = followAll(p, addMaster(p, o).project); const plain = setEffects(c.glyphs[i], 'i1', {}); expect(plain.meta.masters.Bold.contours).toEqual(plain.contours); expect(plain.contours[0].length).toBe(4);
  });
  it('a master made for a font with a design on gets the design once', async () => {
    let p = await real(); p = addGlyph(p, { name: 'bar', unicodes: [0x7C], advance: 300, contours: [box(100, 0, 200, 700)] }); const i = p.glyphs.length - 1; const heavy = withGlyph(p, i, { contours: [box(100, 0, 260, 700)], advance: 360 });
    const on = put(p, 'slant', { angle: 10 }); const q = masterWithDesigns(on, d => addMaster(d, { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', default: 400 }, source: heavy })).project;
    expect(q.glyphs[i].contours).toEqual(on.glyphs[i].contours); expect(designedBase(q.glyphs[i], 'Bold').contours).toEqual(heavy.glyphs[i].contours); const off = drop(q, 'slant'); expect(off.glyphs[i].meta.masters.Bold.contours).toEqual(heavy.glyphs[i].contours); expect(off.glyphs[i].contours).toEqual(p.glyphs[i].contours);
  });
});

describe('settings, guides and rules follow', () => {
  it('the size of a sign in its square does not depend on what was put on first', () => {
    const p = FONTS.Hani(); const a = put(put(p, 'width', { width: 70 }), 'face', { size: 90 }); const b = put(put(p, 'face', { size: 90 }), 'width', { width: 70 }); expect(a.glyphs[1].contours).toEqual(b.glyphs[1].contours); expect(withDesigns(a).changed).toBe(0);
  });
  it('the guides of a hand follow another type of design, and go when the type has no such hand', () => {
    const p = put(FONTS.Arab(), 'hand', { kind: 'naskh' }); const guides = (q) => q.design.guides.filter(g => String(g.id).startsWith('design-')).map(g => g.name); expect(guides(p)[0]).toContain('5 dots');
    const thuluth = guidesFollow(setType(p, 'Arab', 'thuluth')); expect(guides(thuluth)).toHaveLength(2); expect(guides(thuluth)[0]).not.toBe(guides(p)[0]); expect(thuluth.design.settings.types).toEqual({ Arab: 'thuluth' });
    expect(guides(guidesFollow(setType(p, 'Arab', 'modern')))).toEqual([]); const none = FONTS.Arab(); expect(guidesFollow(none)).toBe(none); expect(guides(dropAllDesigns(thuluth).project)).toEqual([]);
  });
  it('a headline laid by the Studio is one again when a design is taken off, as wide as the letter is by then', () => {
    let p = FONTS.Beng(); p = addGlyph(p, { name: 'uni09A6', unicodes: [0x9A6], advance: 500, contours: [box(300, 0, 380, 560)] }); const i = p.glyphs.length - 1; p = followAll(p, layBars(p, [i]).project); const s = put(p, 'slant', { angle: 8 });
    expect(drop(s, 'slant').glyphs[i].meta.matra).toEqual(p.glyphs[i].meta.matra); const wide = followAll(s, setSpacing(s, i, { advance: 560 })); expect(bounds(drop(wide, 'slant').glyphs[i].contours).xMax).toBe(560);
  });
  it('sign widths made again have the width of the sign now; when one width fits all, the rule goes', () => {
    const g = (cp, w, cs) => ({ name: `uni${cp.toString(16).toUpperCase().padStart(4, '0')}`, unicodes: [cp], advance: w, contours: cs || [box(20, 0, w - 20, 500)], components: [] }); const letters = [400, 500, 600, 700, 800].map((w, k) => g(0x995 + k, w));
    const p = { ...FONTS.Beng(), glyphs: [g(0x20, 100), g(0x9BF, 200, [box(40, 0, 120, 600), box(100, 640, 700, 700)]), ...letters] }; const a = makeSignWidths(p, { steps: 4 }).project; const wider = withGlyph(a, 1, { advance: 260 });
    makeSignWidths(wider, { steps: 4 }).project.glyphs.filter(x => x.name.includes('.wide')).forEach(x => expect(x.advance).toBe(260));
    const even = { ...a, glyphs: a.glyphs.map((x, k) => (k > 1 && k < 7 ? { ...x, advance: 500 } : x)) }; expect(a.rules.some(r => r.kind === 'fit')).toBe(true); expect(makeSignWidths(even).project.rules.some(r => r.kind === 'fit')).toBe(false);
  });
  it('a slider that is taken away no longer bends the letters', async () => {
    let p = await real(); p = addGlyph(p, { name: 'bar', unicodes: [0x7C], advance: 300, contours: [box(100, 0, 200, 700)] }); const i = p.glyphs.length - 1; const part = makePart(p, i, [0], 'stem'); let q = followAll(p, part.project); const s = addSlider(q, part.name, 'tail'); q = followAll(q, s.project); const end = q.glyphs[s.gid].name;
    q = followAll(q, withGlyph(q, s.gid, { contours: [box(100, 0, 200, 900)] })); const slid = followAll(q, setMeta(q, [i], { live: q.glyphs[i].meta.live.map(it => ({ ...it, slides: [[end, 100]] })) })); const long = dropSlider(slid, part.name, 'another'); expect(long.glyphs[i].meta.live[0].slides).toEqual([[end, 100]]);
    const off = followAll(slid, dropSlider(slid, part.name, end)); expect(off.glyphs[i].meta.live[0].slides).toBeUndefined(); expect(bounds(off.glyphs[i].contours).yMax).toBe(700);
  });
  it('an ornament the font has as parts of others is not drawn over', () => {
    const it0 = ORNAMENTS[0]; let p = FONTS.Latn(); p = addGlyph(p, { name: 'flower', unicodes: [it0.cp], advance: 600, components: [{ glyph: 2, a: 1, b: 0, c: 0, d: 1, dx: 0, dy: 0 }] }); const res = addOrnaments(p, [it0.id]); expect(res.made).toBe(0); expect(res.project.glyphs[ornamentGid(p, it0)].components).toHaveLength(1);
  });
});

describe('the pages', () => {
  const page = (p) => renderToString(<DesignsPage project={p} apply={() => {}} ready pages={[]} onPage={() => {}} />).replace(/<!-- -->/g, '');
  it('the usual angle of a pen is the script’s own: nothing to go back to before it is moved', () => {
    const html = page(FONTS.Beng()); const card = html.slice(html.indexOf('data-design="contrast"')); const reset = card.match(/<button type="button" aria-label="Angle of the pen: back to the usual value"[^>]*>/)[0]; expect(card).toMatch(/aria-valuetext="135°"/); expect(reset).toContain('disabled=""');
  });
  it('says what stroke ends do to serifs: they are put on first', () => {
    const q = put(FONTS.Latn(), 'serifs', { kind: 'slab' }); const both = putDesign(q, 'ends', { shape: 'round' }).project; const wide = (cs) => { const b = bounds(cs); return b.xMax - b.xMin; }; expect(wide(both.glyphs[4].contours)).toBeGreaterThan(wide(FONTS.Latn().glyphs[4].contours) + 40); // (the serifs are there)
    expect(page(both)).toContain('The serifs are put on first');
  });
  it('a letter a step back took away does not break the list of letters without a headline', () => {
    const p = addGlyph(FONTS.Beng(), { name: 'uni09A6', unicodes: [0x9A6], advance: 500, contours: [box(300, 0, 380, 560)] }); const show = () => renderToString(<HeadlineBars project={p} apply={() => {}} />); expect(show()).toContain('দ');
    try { worked.last = [p.glyphs.length - 1, p.glyphs.length + 3]; expect(show()).toContain('দ'); } finally { worked.last = null; }
  });
});
