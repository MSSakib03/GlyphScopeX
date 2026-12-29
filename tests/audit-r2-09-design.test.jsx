// The design part looked over a second time: letters built from others, joined strokes, laid headlines and other masters under a design.
import { describe, it, expect, beforeAll, vi } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { FONTS } from './designs-hand.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { exactBounds } from '../src/fontlab/engine/outline.js';
import { resolveContours } from '../src/fontlab/engine/project.js';
import { followAll } from '../src/fontlab/engine/follow.js';
import { decompose, setSpacing } from '../src/fontlab/engine/edits.js';
import { designMaker, designedBase, designedCount, designsOn, dropDesign, hasStrokes, noteDesign, showsDesign, underDesigns, useDesign as putDesign } from '../src/fontlab/engine/designs.js';
import { headlineBand, headlineIn, setHeadline } from '../src/fontlab/engine/headline.js';
import { circle } from '../src/fontlab/engine/designOps.js';
import { inkSpans } from '../src/fontlab/engine/stems.js';
import { addMaster, glyphMasterStatus } from '../src/fontlab/engine/masters.js';
import { layBars, liftBars } from '../src/fontlab/engine/matraBar.js';
import { joinStrokes } from '../src/fontlab/engine/live.js';
import { layersOf } from '../src/fontlab/engine/layers.js';
import { setEffects } from '../src/fontlab/engine/layerEffects.js';
import { makePart } from '../src/fontlab/engine/sharedParts.js';
import { makeConjuncts } from '../src/fontlab/engine/conjunctBuilder.js';
import { deleteGlyphs } from '../src/studio/commands.js';
import { withTheirParts, wordsMade } from '../src/studio/designWords.js';
import { renameMaster } from '../src/studio/masterTools.js';
import HeadlineBars from '../src/studio/HeadlineBars.jsx';
import PartsPanel from '../src/studio/PartsPanel.jsx';

// (letters without a headline are looked for in the background: here at once)
vi.mock('../src/studio/useWorked', async (load) => { const real = await load(); const { inOneGo } = await import('../src/fontlab/engine/pieces.js'); return { ...real, useWorked: (make) => { const g = make(); return [g ? inOneGo(g) : undefined, false]; } }; });

beforeAll(async () => { await loadPathOps(); });
const box = (x0, y0, x1, y1) => [[x0, y0], [x0, y1], [x1, y1], [x1, y0]].map(([x, y]) => ({ x, y, on: true }));
const plain = (name, cp, advance, contours, components = []) => ({ name, unicodes: cp ? [cp] : [], advance, contours, components });
const part = (glyph, dx = 0, dy = 0) => ({ glyph, a: 1, b: 0, c: 0, d: 1, dx, dy });
const whole = (p) => ({ names: [], raw: {}, ...p });
const withBold = (p) => addMaster(whole(p), { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', name: 'Weight', default: 400 } }).project;
const put = (p, id, s) => followAll(p, putDesign(p, id, s).project); const drop = (p, id) => followAll(p, dropDesign(p, id).project);
/** A font with и, й built of it and a breve, and в drawn. */
const cyrillic = () => ({ ...whole(FONTS.Cyrl()), glyphs: [plain('.notdef', 0, 500, []), plain('ii', 0x438, 600, [box(100, 0, 180, 500), box(420, 0, 500, 500)]), plain('breve', 0x2D8, 300, [box(100, 600, 200, 660)]), plain('iishort', 0x439, 600, [], [part(1), part(2, 150, 0)]), plain('ve', 0x432, 500, [box(100, 0, 400, 500)])] });
const at = (p, name) => p.glyphs.findIndex(g => g.name === name && !g.removed);

describe('forms that begin as copies', () => {
  it('a letter built from others is copied with its parts, not as an empty glyph', () => {
    const p = cyrillic(); const res = putDesign(p, 'cyrl-forms', { which: 'bulgarian' }); const g = res.project.glyphs[at(res.project, 'iishort.bgr')];
    expect(g.contours).toHaveLength(3); expect(exactBounds(g.contours)).toEqual(exactBounds(resolveContours(p, 3)));
    const back = drop(res.project, 'cyrl-forms'); expect(at(back, 'iishort.bgr')).toBe(-1); expect(at(back, 've.bgr')).toBe(-1);
  });
  it('a copy has the drawings of the other masters too', () => {
    let p = withBold(cyrillic()); const heavy = [box(100, 0, 460, 500)]; p = { ...p, glyphs: p.glyphs.map(g => (g.name === 've' ? { ...g, meta: { ...g.meta, masters: { Bold: { contours: heavy, advance: 560 } } } } : g)) };
    const q = putDesign(p, 'cyrl-forms', {}).project; const m = q.glyphs[at(q, 've.bgr')].meta.masters.Bold; expect(m.contours).toEqual(heavy); expect(m.advance).toBe(560); expect(q.glyphs[at(q, 'iishort.bgr')].meta.masters.Bold.contours).toHaveLength(3);
  });
  it('made while a design is on, a letter built from others gets it once and goes back with it', () => {
    const p = put(cyrillic(), 'slant', { angle: 10 }); const q = followAll(p, putDesign(p, 'cyrl-forms', {}).project); const i = at(q, 'iishort.bgr');
    const right = (r) => exactBounds(resolveContours(r, i)).xMax; const more = put(q, 'slant', { angle: 20 }); expect(Math.abs(right(more) - exactBounds(resolveContours(more, 3)).xMax)).toBeLessThanOrEqual(1);
    expect(right(drop(more, 'slant'))).toBe(exactBounds(resolveContours(cyrillic(), 3)).xMax);
  });
});

describe('a letter built from others under a design', () => {
  it('made plain outlines, it gets the next change once and goes back as drawn', () => {
    const p = put(cyrillic(), 'slant', { angle: 10 }); const q = followAll(p, decompose(p, 3)); expect(designedCount(q).stale).toBe(0); expect(designedBase(q.glyphs[3])?.contours).toEqual(resolveContours(cyrillic(), 3));
    const more = put(q, 'slant', { angle: 20 }); expect(exactBounds(more.glyphs[3].contours).xMax).toBe(exactBounds(resolveContours(put(cyrillic(), 'slant', { angle: 20 }), 3)).xMax);
    expect(drop(more, 'slant').glyphs[3].contours).toEqual(resolveContours(cyrillic(), 3));
  });
  it('so does one whose letter was deleted, and with a design that leaves the widths alone', () => {
    const p = put(cyrillic(), 'corners', { radius: 30 }); const q = followAll(p, deleteGlyphs(p, [2])); expect(q.glyphs[3].components).toHaveLength(0);
    expect(drop(q, 'corners').glyphs[3].contours).toEqual(resolveContours(cyrillic(), 3));
  });
  it('in every master', () => {
    const p = put(withBold(cyrillic()), 'slant', { angle: 10 }); const q = followAll(p, decompose(p, 3)); expect(drop(q, 'slant').glyphs[3].meta.masters.Bold.contours).toEqual(resolveContours(cyrillic(), 3));
  });
});

describe('designs for one kind of letter find all of them', () => {
  it('the joining forms of sin by their own characters', () => {
    const p = FONTS.Arab(); for (const cp of [0xFEB2, 0xFEB3, 0xFEB4, 0xFEB7]) expect(showsDesign(p, { ...p.glyphs[1], name: `glyph${cp}`, unicodes: [cp] }, 'sin-teeth')).toBe(true);
    for (const cp of [0xFEB0, 0xFEB9]) expect(showsDesign(p, { ...p.glyphs[1], name: `glyph${cp}`, unicodes: [cp] }, 'sin-teeth')).toBe(false);
  });
  it('the tonos by itself turns, for the letters built with it', () => {
    const p = FONTS.Grek(); const mark = [[[100, 600], [140, 760], [170, 752], [130, 592]].map(([x, y]) => ({ x, y, on: true }))]; const q = { ...p, glyphs: [...p.glyphs, plain('tonos', 0x384, 300, mark)] };
    const b = exactBounds(put(q, 'tonos', { angle: 0 }).glyphs[2].contours); expect(b.xMax - b.xMin).toBeLessThan(50); expect((b.xMax + b.xMin) / 2).toBeCloseTo(135, -1);
  });
});

it('strokes that were joined into one shape are written with another pen as well', () => {
  const p = FONTS.Latn(); const q = followAll(p, joinStrokes(p, 1)); expect(hasStrokes(q.glyphs[1])).toBe(true);
  const thin = put(q, 'pen', { pen: 'round', size: 50 }); expect(thin.glyphs[1].contours).not.toEqual(q.glyphs[1].contours); const b = exactBounds(q.glyphs[1].contours); const n = exactBounds(thin.glyphs[1].contours); expect(b.xMin - n.xMin).toBeLessThan(-10);
  expect(drop(thin, 'pen').glyphs[1].contours).toEqual(q.glyphs[1].contours);
});

it('a shape that becomes a shared part stays in its place, so the letter goes on fitting its other masters', () => {
  const p = withBold(FONTS.Latn()); expect(glyphMasterStatus(p, 1)).toEqual({ Bold: 'same' });
  const { project, name } = makePart(p, 1, [0], 'stem'); const q = followAll(p, project); expect(glyphMasterStatus(q, 1)).toEqual({ Bold: 'same' }); expect(q.glyphs[1].contours.map(c => c.length)).toEqual(p.glyphs[1].contours.map(c => c.length));
  const i = at(q, name); const wide = q.glyphs[i].contours.map(c => c.map(pt => ({ ...pt, y: pt.y + (pt.y > 100 ? 60 : 0) }))); const r = followAll(q, { ...q, glyphs: q.glyphs.map((g, k) => (k === i ? { ...g, contours: wide } : g)) }); expect(r.glyphs[1].contours).not.toEqual(q.glyphs[1].contours);
});

describe('headlines the Studio lays', () => {
  const said = (p) => renderToString(<HeadlineBars project={p} apply={() => {}} />);
  it('letters whose style or design hides their headline are not listed as letters without one', () => {
    const p = whole(FONTS.Beng()); expect(said(p)).toBe('');
    for (const style of ['none', 'double', 'weight']) expect(said(followAll(p, setHeadline(p, { style, amount: 30 }).project))).toBe('');
    expect(said(put(p, 'hollow', { width: 22 }))).toBe('');
  });
  it('laid or taken off under a design, the line is the drawing’s and the design stays on', () => {
    const p0 = whole(FONTS.Beng()); const bare = { ...p0, glyphs: [...p0.glyphs, plain('uni09B2', 0x9B2, 500, [box(300, 0, 390, 520)])] }; const i = bare.glyphs.length - 1;
    const laid = followAll(bare, layBars(bare, [i], {}).project); const p = put(laid, 'slant', { angle: 10 });
    const q = followAll(p, underDesigns(p, d => layBars(d, [i], { thick: 40 }).project).project); expect(q.glyphs[i].contours).toHaveLength(2); expect(designedBase(q.glyphs[i])).not.toBe(null); expect(q.glyphs[1]).toBe(p.glyphs[1]);
    const off = followAll(q, underDesigns(q, d => liftBars(d, [i])).project); expect(off.glyphs[i].contours).toHaveLength(1); expect(drop(off, 'slant').glyphs[i].contours).toEqual(bare.glyphs[i].contours);
  });
});

it('an empty contour in a font’s letter does not stop changes under a headline style', () => {
  const p = whole(FONTS.Beng()); const h = followAll(p, setHeadline(p, { style: 'double', amount: 30 }).project); const odd = { ...h, glyphs: h.glyphs.map((g, i) => (i === 1 ? { ...g, contours: [[], ...g.contours] } : g)) };
  const next = followAll(h, odd); expect(() => followAll(next, setSpacing(next, 1, { lsb: 60 }))).not.toThrow();
});

describe('the Parts library', () => {
  const said = (p, gid, more = {}) => renderToString(<PartsPanel project={p} apply={() => {}} current={gid} pointSel={new Set()} {...more} />);
  const tiles = (html) => html.split('data-ready-parts')[1].split('</div>')[0].match(/<button[^>]*>/g);
  it('puts nothing into a letter built of others, where it would not be seen', () => {
    const p = { ...cyrillic(), os2: FONTS.Cyrl().os2 }; expect(tiles(said(p, 4)).every(b => !/disabled=""/.test(b))).toBe(true);
    const html = said(p, 3); expect(tiles(html).length).toBeGreaterThan(3); expect(tiles(html).every(b => /disabled=""/.test(b) && /built of other letters/.test(b))).toBe(true);
  });
  it('shares shapes in the main master only, where letters can follow them', () => {
    const p = whole(FONTS.Latn()); expect(said(p, 1)).toContain('Name of the shared part'); const html = said(p, 1, { main: false }); expect(html).not.toContain('Name of the shared part'); expect(html).toContain('in the main master');
  });
});

it('a master renamed while a design is on: the lasting effects of a layer are still known there when the design is taken back', () => {
  let p = withBold(FONTS.Latn()); const ink = g => layersOf(g).find(l => l.kind === 'ink'); const { id } = ink(p.glyphs[1]); p = followAll(p, { ...p, glyphs: p.glyphs.map((g, i) => (i === 1 ? setEffects(g, id, { slant: 8 }) : g)) });
  const q = drop(renameMaster(put(p, 'slant', { angle: 10 }), 'Bold', 'Black'), 'slant'); expect(Object.keys(ink(q.glyphs[1]).fx.from).sort()).toEqual(['', 'Black']);
});

describe('words shown with a design before it is used', () => {
  /** What the words show, and what the font has once the design is used. */
  const both = (p, gid, id, s) => { const next = noteDesign(p, id, s); const list = withTheirParts(p, [gid]); const made = new Map(designMaker(next, designsOn(next))(list)); return [resolveContours(wordsMade(next, made, list), gid), resolveContours(put(p, id, s), gid)]; };
  it('an accent on an accented letter: the letter under both has the design too', () => {
    const p0 = cyrillic(); const p = { ...p0, glyphs: [...p0.glyphs, plain('twice', 0x4E3, 600, [], [part(3), part(2, 150, 120)])] }; const [seen, used] = both(p, 5, 'slant', { angle: 15 }); expect(seen).toEqual(used); expect(seen).not.toEqual(resolveContours(p, 5));
  });
  it('a conjunct is made of the letters as they will be', () => {
    const p0 = whole(FONTS.Beng()); const res = makeConjuncts({ ...p0, glyphs: [...p0.glyphs, plain('uni09CD', 0x9CD, 0, [box(-100, -100, -20, -40)])] }, ['ন্ত'], {}); const p = followAll(p0, res.project); const gid = res.gids[0]; expect(p.glyphs[gid].contours.length).toBeGreaterThan(0);
    const [seen, used] = both(p, gid, 'width', { width: 80 }); expect(used).not.toEqual(p.glyphs[gid].contours); const [a, b] = [seen, used].map(cs => exactBounds(cs)); for (const k of ['xMin', 'xMax', 'yMin', 'yMax']) expect(Math.abs(a[k] - b[k])).toBeLessThanOrEqual(3);
  });
});

describe('the line and the round tops that pass through it', () => {
  const back = (c) => c.slice().reverse(); const ring = (cx, cy, R, t) => [circle(cx, cy, R), back(circle(cx, cy, R - t))];
  /** ং or ৪: a ring as high as the headline (430–520 in this font) and a little over it. প: such a ring, a stem beside it and a short piece of the line at its right. */
  const font = () => { const p = whole(FONTS.Beng()); const { lo, hi } = headlineBand(p); const top = hi + 8; const t = hi - lo; const R = 150; return { lo, hi, p: { ...p, glyphs: [...p.glyphs, plain('uni09EA', 0x9EA, 400, ring(200, top - R, R, t)), plain('uni09AA', 0x9AA, 620, [...ring(200, top - R, R, t), box(380, 0, 470, hi + 60), box(460, lo, 600, hi)])] } }; };
  const styles = [['none'], ['double', 30], ['broken', 10], ['weight', 50], ['wavy', 30]];
  it('no style cuts a round top open', () => {
    const { p } = font(); const i = at(p, 'uni09EA'); for (const [style, amount] of styles) { const q = setHeadline(p, { style, amount }).project; expect(q.glyphs[i].contours, style).toEqual(p.glyphs[i].contours); expect(q.glyphs[1].contours, style).not.toEqual(p.glyphs[1].contours); }
  });
  it('of a letter with a round top and a piece of the line, only the piece goes', () => {
    const { p, lo, hi } = font(); const i = at(p, 'uni09AA'); const { contours } = setHeadline(p, { style: 'none' }).project.glyphs[i]; const mid = (lo + hi) / 2;
    const spans = (y) => inkSpans(contours, 'x', y); expect(spans(mid).pop()[1]).toBeCloseTo(470, -1); expect(inkSpans(contours, 'y', 200).some(([a, b]) => a < hi && b > hi)).toBe(true); expect(contours).toHaveLength(3);
  });
  it('nothing thin is left of a line with an uneven edge', () => {
    const p = whole(FONTS.Beng()); const { lo, hi } = headlineBand(p); const edge = (y, by, dir) => Array.from({ length: 13 }, (_, k) => ({ x: dir > 0 ? k * 50 : 600 - k * 50, y: y + (k % 2 ? by : 0), on: true }));
    const rough = plain('uni09B2', 0x9B2, 600, [[...edge(hi, 7, 1), ...edge(lo, -7, -1)], box(400, 0, 480, hi - 20), box(100, hi + 10, 160, hi + 20)]); const q = { ...p, glyphs: [...p.glyphs, rough] }; const i = q.glyphs.length - 1;
    for (const [style, amount] of [['none'], ['weight', 50]]) { const thin = setHeadline(q, { style, amount }).project.glyphs[i].contours.map(c => exactBounds([c])).filter(b => b.yMax - b.yMin < 11); expect(thin.map(b => [b.xMin, b.xMax]), style).toEqual([[100, 160]]); }
  });
  it('a line with something hanging under it is still a line from end to end', () => {
    const { p } = font(); for (let i = 1; i <= 5; i++) expect(headlineIn(p.glyphs[i].contours, headlineBand(p)).free.length).toBeGreaterThan(0);
  });
});
