import { describe, it, expect, beforeAll } from 'vitest';
import * as opentype from 'opentype.js';
import { makeTestFontBuffer } from './fixture.js';
import { openProject, compileProject, resolveContours } from '../src/fontlab/engine/project.js';
import { addGlyph } from '../src/fontlab/engine/edits.js';
import { asLines, signedArea, pointInPolygon, exactBounds } from '../src/fontlab/engine/outline.js';
import { loadPathOps, removeOverlaps, offsetOutline, strokeContours, hasOverlaps } from '../src/fontlab/engine/pathops.js';
import { paintStroke, BRUSHES } from '../src/fontlab/engine/brushes.js';
import { strokePiece, placedPiece, livePieces } from '../src/fontlab/engine/live.js';
import { addLayer, setLayer, layersOf } from '../src/fontlab/engine/layers.js';
import { shippedContours } from '../src/fontlab/engine/layerOps.js';
import { makeStyle, planStyle } from '../src/fontlab/engine/family.js';
import { ACTIONS, actionById, runAction } from '../src/fontlab/engine/effects.js';

const open = (buf) => openProject(buf, { parseCff: (b) => opentype.parse(b) });
const on = (x, y) => ({ x, y, on: true });
const box = (x0, y0, x1, y1) => [on(x0, y0), on(x0, y1), on(x1, y1), on(x1, y0)];
const brush = (id) => BRUSHES.find(b => b.id === id);
const stroke = (pts, size = 70, id = 'round') => paintStroke(pts.map(([x, y]) => ({ x, y })), size, brush(id));

/** The ink of an outline as the eye sees it (non-zero fill), in square units. */
const inkArea = (contours) => removeOverlaps(contours).reduce((s, c) => s + signedArea(asLines(c)), 0) * -1;
/** Whether a place is inked (non-zero fill). */
const inked = (contours, x, y) => contours.reduce((w, c) => { const l = asLines(c); return w + (pointInPolygon(x, y, l) ? (signedArea(l) < 0 ? 1 : -1) : 0); }, 0) !== 0;
/** Outer contours run clockwise (a negative area here), holes the other way and inside an outer one. */
const outers = (contours) => contours.filter(c => signedArea(asLines(c)) < 0).length;
const holesOf = (contours) => contours.length - outers(contours);
const within = (a, b, share) => expect(Math.abs(a - b) / b, `${Math.round(a)} against ${Math.round(b)}`).toBeLessThanOrEqual(share);

// a Devanagari na as a hand draws it with the brush: the headline, the stem, a short bar and its knot
const NA = () => [
  stroke([[60, 650], [300, 654], [560, 650]]),
  stroke([[430, 650], [432, 320], [430, 0]]),
  stroke([[210, 330], [320, 333], [430, 330]]),
  stroke([[150, 390], [200, 330], [250, 262]], 80, 'slant'),
].flat();
// a Bangla-like letter: a headline, a stem and a bowl that closes on the stem (a real hole)
const BOWL = () => [
  stroke([[40, 650], [300, 652], [560, 650]]),
  stroke([[430, 650], [431, 300], [430, 0]]),
  stroke([[430, 420], [300, 470], [180, 400], [150, 280], [220, 170], [330, 150], [430, 210]]),
].flat();

/** A font of the test letters, with enough plain stems beside them that the weights are those of a real font. */
const font = async (more = () => ({})) => {
  let p = await open(makeTestFontBuffer());
  const add = (o) => { p = addGlyph(p, o); return p.glyphs.length - 1; };
  const na = add({ name: 'naDv', unicodes: [0x928], advance: 620, contours: NA() });
  const naJoined = add({ name: 'naDv.joined', advance: 620, contours: removeOverlaps(NA()) });
  const bowl = add({ name: 'baBn', unicodes: [0x9AC], advance: 620, contours: BOWL() });
  const bowlJoined = add({ name: 'baBn.joined', advance: 620, contours: removeOverlaps(BOWL()) });
  const extra = more(add, () => p, (q) => { p = q; });
  return { p, na, naJoined, bowl, bowlJoined, ...extra };
};

/** A letter of three drawing layers: the na, a thick stem, and a notch that is cut out of both. */
const cutLetter = (add, get, set) => {
  const stem = stroke([[300, 650], [302, 300], [300, 0]], 160); const notch = box(200, 280, 400, 380);
  let g = { name: 'cut', unicodes: [], advance: 600, contours: [...NA()], components: [] };
  g = addLayer(g, { name: 'Stem', contours: stem });
  g = addLayer(g, { name: 'Notch', contours: [notch] }); g = setLayer(g, layersOf(g).filter(l => l.kind === 'ink').pop().id, { mode: 'cut' });
  const cutGid = add({ name: 'cut', advance: 600, contours: g.contours });
  const q = get(); const glyphs = q.glyphs.slice(); glyphs[cutGid] = { ...glyphs[cutGid], meta: g.meta }; set({ ...q, glyphs });
  const shipped = shippedContours(glyphs[cutGid]);
  return { cut: cutGid, cutJoined: add({ name: 'cut.joined', advance: 600, contours: removeOverlaps(shipped) }) };
};

describe('a weight is made from the letter as the eye sees it', () => {
  beforeAll(async () => { await loadPathOps(); });

  it('draws the test letters as overlapping strokes', () => {
    expect(NA().length).toBeGreaterThanOrEqual(4);
    expect(hasOverlaps(NA())).toBe(true);
    expect(removeOverlaps(NA()).length).toBe(1);
    expect(holesOf(removeOverlaps(BOWL()))).toBe(1);
  });

  it('thins and thickens an outline of overlapping strokes as it does the joined one', () => {
    for (const d of [-12, -6, 8, 16]) {
      const made = offsetOutline(NA(), d); const want = offsetOutline(removeOverlaps(NA()), d);
      within(inkArea(made), inkArea(want), 0.02);
      expect(made.length, `contours at ${d}`).toBe(want.length);
      // the middle of each crossing is ink: no white line where one stroke lies on another
      [[430, 650], [430, 330], [205, 328]].forEach(([x, y]) => expect(inked(made, x, y), `ink at ${x},${y} by ${d}`).toBe(true));
    }
  });

  it('makes Light and Bold of a na drawn in strokes without cutting it along the strokes', async () => {
    const { p, na, naJoined } = await font();
    for (const weight of [300, 700, 900]) {
      const { project: q } = await makeStyle(p, { weight });
      const made = q.glyphs[na].contours; const want = q.glyphs[naJoined].contours;
      within(inkArea(made), inkArea(want), 0.02);
      expect(made.length).toBe(1); // one shape, no hole: the strokes have grown into one
      expect(outers(made)).toBe(1);
      expect(hasOverlaps(made)).toBe(false);
      const plan = planStyle(p, { weight });
      [[430, 650], [430, 330], [205, 328], [430, 100]].forEach(([x, y]) => { const [u, v] = plan.point(p.glyphs[na], x, y); expect(inked(made, u, v), `${weight}: ink at ${x},${y}`).toBe(true); });
      // lighter is lighter, bolder is bolder
      const was = inkArea(p.glyphs[na].contours);
      if (weight < 400) expect(inkArea(made)).toBeLessThan(was * 0.95); else expect(inkArea(made)).toBeGreaterThan(was * 1.05);
    }
    // the drawing keeps its strokes
    expect(p.glyphs[na].contours.length).toBe(NA().length);
  });

  it('keeps the hole of a bowl, and only that one', async () => {
    const { p, bowl, bowlJoined } = await font();
    for (const weight of [300, 700]) {
      const { project: q } = await makeStyle(p, { weight });
      const made = q.glyphs[bowl].contours; const want = q.glyphs[bowlJoined].contours;
      within(inkArea(made), inkArea(want), 0.02);
      expect([outers(made), holesOf(made)]).toEqual([1, 1]);
      const plan = planStyle(p, { weight }); const at = (x, y) => inked(made, ...plan.point(p.glyphs[bowl], x, y));
      expect(at(300, 300)).toBe(false); // inside the bowl
      expect(at(430, 420)).toBe(true); // where the bowl leaves the stem
      expect(at(430, 650)).toBe(true);
    }
  });

  it('keeps a made style free of what only the drawing knows: live strokes and layers', async () => {
    const { p, na } = await font((add, get, set) => {
      const q = get(); const gid = q.glyphs.findIndex(g => g.name === 'naDv'); const g = q.glyphs[gid];
      const item = placedPiece(strokePiece({ line: [{ x: 60, y: 650 }, { x: 300, y: 654 }, { x: 560, y: 650 }], size: 70, brush: brush('round') }), [g.contours[0]]);
      const glyphs = q.glyphs.slice(); glyphs[gid] = { ...g, meta: { ...g.meta, live: [item] } }; set({ ...q, glyphs });
      return {};
    });
    expect(livePieces(p.glyphs[na]).length).toBe(1);
    const { project: q } = await makeStyle(p, { weight: 300 });
    expect(q.glyphs[na].contours.length).toBe(1);
    expect(q.glyphs[na].meta?.live).toBeUndefined();
    expect(livePieces(p.glyphs[na]).length).toBe(1); // the drawing still has it
  });

  it('thins a letter of two layers, one of them cut out, as the font has it', async () => {
    const { p, cut, cutJoined } = await font(cutLetter);

    expect(layersOf(p.glyphs[cut]).filter(l => l.kind === 'ink').map(l => l.mode)).toEqual(['add', 'add', 'cut']);
    expect(inked(shippedContours(p.glyphs[cut]), 300, 330)).toBe(false);
    for (const weight of [300, 700]) {
      const { project: q } = await makeStyle(p, { weight });
      const made = q.glyphs[cut]; const want = q.glyphs[cutJoined].contours;
      within(inkArea(made.contours), inkArea(want), 0.02);
      const plan = planStyle(p, { weight }); const at = (x, y) => inked(made.contours, ...plan.point(p.glyphs[cut], x, y));
      expect(at(300, 330)).toBe(false); // the notch is still cut out
      expect(at(300, 500)).toBe(true);
      // one plain layer holds what was made: the font gets these contours as they are
      const ink = layersOf(made).filter(l => l.kind === 'ink');
      expect(ink.map(l => [l.n, l.mode, l.out])).toEqual([[made.contours.length, 'add', true]]);
      expect(shippedContours(made)).toBe(made.contours);
      const back = (await open(compileProject(q))).glyphs[cut].contours; // (the font has the notch too)
      expect(inked(back, ...plan.point(p.glyphs[cut], 300, 330))).toBe(false); expect(inked(back, ...plan.point(p.glyphs[cut], 300, 500))).toBe(true);
    }
    expect(layersOf(p.glyphs[cut]).filter(l => l.kind === 'ink').length).toBe(3); // the drawing keeps its layers
  });

  it('joins the parts of a letter that lie on each other before the weight changes', async () => {
    const { p, built, builtJoined, na, apart } = await font((add, get) => {
      const bar = add({ name: 'bar', advance: 620, contours: stroke([[60, 650], [300, 654], [560, 650]]) });
      const stem = add({ name: 'stem', advance: 620, contours: stroke([[430, 650], [432, 320], [430, 0]]) });
      const dot = add({ name: 'dot', advance: 0, contours: [box(-340, -200, -260, -120)] });
      const part = (glyph, dx = 0, dy = 0) => ({ glyph, dx, dy, a: 1, b: 0, c: 0, d: 1 });
      const naGid = get().glyphs.findIndex(g => g.name === 'naDv');
      const whole = removeOverlaps([...get().glyphs[bar].contours, ...get().glyphs[stem].contours]);
      return { built: add({ name: 'built', advance: 620, components: [part(bar), part(stem)] }), builtJoined: add({ name: 'built.joined', advance: 620, contours: whole }), apart: add({ name: 'apart', advance: 620, components: [part(naGid), part(dot, 620, 0)] }) };
    });
    for (const weight of [300, 700]) {
      const { project: q } = await makeStyle(p, { weight });
      const made = resolveContours(q, built);
      within(inkArea(made), inkArea(q.glyphs[builtJoined].contours), 0.02);
      // lighter, the parts are one outline (each thinned by itself, they would part where they meet); bolder they grow into each other and stay parts
      if (weight < 400) { expect(hasOverlaps(made)).toBe(false); expect(made.length).toBe(1); expect(q.glyphs[built].components.length).toBe(0); }
      else expect(q.glyphs[built].components.length).toBe(2);
      // parts that only stand beside each other stay parts
      expect(q.glyphs[apart].components.length).toBe(2);
      expect(resolveContours(q, apart).length).toBe(q.glyphs[na].contours.length + 1);
    }
    expect(p.glyphs[built].components.length).toBe(2);
  });

  it('gives the same joined start to the effects that go round the outline', () => {
    const weight = ACTIONS.find(a => a.id === 'weight'); const outline = ACTIONS.find(a => a.id === 'outline'); const condense = ACTIONS.find(a => a.id === 'condense');
    within(inkArea(weight.run(NA(), { amount: -10, keepHeight: false })), inkArea(offsetOutline(removeOverlaps(NA()), -10)), 0.02);
    // hollow letters: one line round the whole letter, nothing drawn inside it
    const hollow = outline.run(NA(), { width: 16 });
    within(inkArea(hollow), inkArea(strokeContours(removeOverlaps(NA()), 16)), 0.02);
    expect(inked(hollow, 430, 500)).toBe(false);
    expect(inked(hollow, 430, 648)).toBe(false);
    within(inkArea(condense.run(NA(), { width: 80, keepStems: true })), inkArea(condense.run(removeOverlaps(NA()), { width: 80, keepStems: true })), 0.03);
  });

  it('gives an effect a letter of layers as the font has it', async () => {
    const { p, cut } = await font(cutLetter);
    for (const [id, settings] of [['weight', { amount: -10, keepHeight: false }], ['outline', { width: 16 }], ['condense', { width: 85, keepStems: true }]]) {
      const res = runAction(p, actionById(id), settings, [cut]); const made = res.project.glyphs[cut];
      expect(res.changed).toEqual([cut]); expect(res.failed).toEqual([]);
      const b = exactBounds(made.contours); const mid = (b.xMin + b.xMax) / 2;
      // the notch is open in what was made: a level line through it finds paper in the middle of the stem
      expect(inked(made.contours, mid, 330), id).toBe(false);
      expect(layersOf(made).filter(l => l.kind === 'ink').map(l => [l.n, l.mode])).toEqual([[made.contours.length, 'add']]);
    }
    // an effect that leaves each contour where it is keeps the layers
    const round = runAction(p, actionById('round'), { radius: 10 }, [cut]).project.glyphs[cut];
    expect(layersOf(round).filter(l => l.kind === 'ink').map(l => l.mode)).toEqual(['add', 'add', 'cut']);
  });

  it('stays quick for a font of 500 glyphs', async () => {
    // half drawn in strokes that cross, half plain outlines; every glyph a drawing of its own
    const { p } = await font((add) => { for (let i = 0; i < 496; i++) { const cs = (i % 2 ? removeOverlaps(BOWL()) : NA()).map(c => c.map(q => ({ ...q, x: q.x + (i % 9) }))); add({ name: `g${i}`, advance: 620, contours: cs }); } return {}; });
    const drawn = p.glyphs.filter(g => !g.removed && g.contours?.length); const n = drawn.length;
    const t0 = performance.now(); const { project: light } = await makeStyle(p, { weight: 300 }); const t1 = performance.now();
    await makeStyle(p, { weight: 700 }); const t2 = performance.now();
    // what joining costs by itself, on drawings not seen before
    const fresh = drawn.map(g => g.contours.map(c => c.slice())); const t3 = performance.now(); fresh.forEach(cs => removeOverlaps(cs)); const t4 = performance.now();
    const per = (a, b) => `${Math.round(b - a)} ms (${((b - a) / n).toFixed(2)} ms a glyph)`;
    console.log(`weights, ${n} drawn glyphs: Light ${per(t0, t1)}, Bold after it (joined outlines kept) ${per(t1, t2)}, joining alone ${per(t3, t4)}`);
    expect(light.glyphs.length).toBe(p.glyphs.length);
    expect(n).toBeGreaterThanOrEqual(500);
    expect((t2 - t0) / n).toBeLessThan(60);
  }, 60000);
});
