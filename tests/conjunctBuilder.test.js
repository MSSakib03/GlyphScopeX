import { describe, it, expect, beforeAll } from 'vitest';
import * as opentype from 'opentype.js';
import { makeTestFontBuffer } from './fixture.js';
import { openProject, compileProject, inkBounds } from '../src/fontlab/engine/project.js';
import { addGlyph, setOutline, setSpacing, renameGlyph } from '../src/fontlab/engine/edits.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { lettersOf, presetFor, headlineShare, strokeWeight, makeConjuncts, conjunctGlyph, buildConjunct, followConjuncts, composeConjunct, readConjunct, outerStems, PRESETS } from '../src/fontlab/engine/conjunctBuilder.js';
import { inkSpans } from '../src/fontlab/engine/stems.js';
import { fitPicture, pageScale, letterSpan } from '../src/fontlab/engine/pictureFit.js';
import { inkMask } from '../src/fontlab/engine/imageTrace.js';

const open = (buf) => openProject(buf, { parseCff: (b) => opentype.parse(b) });
const box = (x0, y0, x1, y1) => [[x0, y0], [x0, y1], [x1, y1], [x1, y0]].map(([x, y]) => ({ x, y, on: true }));
// a letter with a headline: a bar across the top and a stem
const letter = (w) => [box(0, 600, w, 700), box(w / 2 - 40, 0, w / 2 + 40, 610)];
const KA = 0x995; const TA = 0x9A4; const HAS = 0x9CD;

const font = async ({ drawn = true } = {}) => {
  let p = await open(makeTestFontBuffer());
  [KA, TA, HAS, 0x9B0, 0x9AF].forEach((cp, i) => { p = addGlyph(p, { unicodes: [cp], advance: 500 + 20 * i, contours: drawn && cp !== HAS ? letter(500 + 20 * i) : [] }); });
  return p;
};
const at = (p, cp) => p.glyphs.findIndex(g => g.unicodes.includes(cp));

describe('Building conjuncts from letters', () => {
  beforeAll(() => loadPathOps());

  it('reads the letters and picks the usual shape', () => {
    expect(lettersOf('ক্ত')).toEqual(['ক', 'ত']);
    expect(['ক্ত', 'র্ক', 'ক্র', 'ক্য', 'क्ष'].map(presetFor)).toEqual(['stack', 'reph', 'below', 'after', 'stack']);
  });

  it('writes a letter that ends in a stem and one that begins with it on one stem', async () => {
    expect(['স্চ', 'স্ট', 'ন্দ', 'ল্চ', 'চ্চ', 'ন্ন'].map(presetFor)).toEqual(['shared', 'shared', 'shared', 'shared', 'side', 'stack']);
    // স: a headline, a stroke on the left and a stem at the right; চ: a stem at the left and a bowl
    const sa = [box(0, 600, 500, 660), box(400, 0, 460, 610), box(60, 280, 410, 340)];
    const ca = [box(0, 600, 460, 660), box(80, 0, 140, 610), box(130, 0, 400, 60)];
    expect(outerStems(sa)).toMatchObject({ left: null, right: [400, 460] });
    expect(outerStems(ca)).toMatchObject({ left: [80, 140], right: null });
    let p = await open(makeTestFontBuffer());
    [[0x9B8, sa], [0x99A, ca], [HAS, []]].forEach(([cp, contours]) => { p = addGlyph(p, { unicodes: [cp], advance: 520, contours }); });
    const res = makeConjuncts(p, ['স্চ']); const g = res.project.glyphs[res.gids[0]];
    expect(g.contours).toHaveLength(1);
    expect(inkSpans(g.contours, 'x', 150)).toHaveLength(1); // one stem for both, not two
    expect(inkSpans(g.contours, 'y', inkSpans(g.contours, 'x', 150)[0][0] - 60).length).toBeGreaterThan(1); // the first letter's stroke is there
  });

  it('moves letters side by side until their strokes touch', async () => {
    // a letter with a wide headline and a narrow body: only the headlines would meet
    const cha = [box(0, 600, 500, 660), box(120, 0, 180, 610), box(170, 0, 380, 60), box(320, 50, 380, 300)];
    let p = await open(makeTestFontBuffer());
    [[0x99A, cha], [HAS, []]].forEach(([cp, contours]) => { p = addGlyph(p, { unicodes: [cp], advance: 520, contours }); });
    const res = makeConjuncts(p, ['চ্চ']); const c = res.project.glyphs[res.gids[0]].contours;
    // below the headline the two bodies are one piece: some row has the first letter's right stroke in the second's stem
    const rows = Array.from({ length: 20 }, (_, i) => Math.max(...inkSpans(c, 'x', 150 + i * 15).map(([a, b]) => b - a)));
    expect(Math.max(...rows)).toBeGreaterThan(85);
  });

  it('finds the short stem a letter like দ begins with', () => {
    const da = [box(0, 600, 460, 660), box(60, 330, 120, 610), box(120, 330, 330, 390), box(300, 0, 360, 390)];
    expect(outerStems(da).left).toEqual([60, 120]);
  });

  it('puts the stems of stacked letters in one line', async () => {
    const na = (x) => [box(0, 600, 500, 660), box(x, 0, x + 60, 610), box(60, 280, x + 10, 340)];
    let p = await open(makeTestFontBuffer());
    [[0x9A8, na(400)], [0x9AC, na(350)], [HAS, []]].forEach(([cp, contours]) => { p = addGlyph(p, { unicodes: [cp], advance: 520, contours }); });
    const res = makeConjuncts(p, ['ন্ব']); const c = res.project.glyphs[res.gids[0]].contours;
    const right = (y) => inkSpans(c, 'x', y).at(-1);
    const [a, b] = [right(420), right(60)];
    expect(Math.abs((a[0] + a[1]) / 2 - (b[0] + b[1]) / 2)).toBeLessThan(6);
  });

  it('finds the headline of a letter, and none where there is no bar', () => {
    expect(headlineShare(letter(500))).toBeGreaterThan(0.1);
    expect(headlineShare(letter(500))).toBeLessThan(0.2);
    expect(headlineShare([box(200, 0, 260, 700), box(0, 0, 500, 80)])).toBe(0);
  });

  it('makes the glyph and its rule, inside the letters’ height, one shape', async () => {
    const p = await font();
    const res = makeConjuncts(p, ['ক্ত', 'ক্ষ']);
    expect(res.gids).toHaveLength(1);
    expect(res.missing).toEqual(['ষ']);
    const g = res.project.glyphs[res.gids[0]];
    expect(res.project.rules.at(-1)).toMatchObject({ feature: 'akhn', output: g.name });
    const b = inkBounds(res.project, res.gids[0]);
    expect(b.yMax).toBeCloseTo(700, -1);
    expect(b.yMin).toBeCloseTo(0, -1);
    expect(g.contours).toHaveLength(1); // the strokes meet, so the parts join
    expect(conjunctGlyph(res.project, 'ক্ত')).toBe(res.gids[0]);
    expect(makeConjuncts(res.project, ['ক্ত']).kept).toBe(1);
  });

  it('keeps the strokes of a smaller letter nearly as thick, in the same place', async () => {
    const p = makeConjuncts(await font(), ['ক্ত']).project;
    const gid = conjunctGlyph(p, 'ক্ত');
    const conj = { ...p.glyphs[gid].meta.conjunct, preset: 'stack', join: false };
    expect(conj.weight).toBe(true);
    const [thin, even] = [false, true].map(weight => buildConjunct(p, gid, { ...conj, weight }));
    expect(strokeWeight(even.glyphs[gid].contours)).toBeGreaterThan(strokeWeight(thin.glyphs[gid].contours) * 1.1);
    const [a, b] = [thin, even].map(q => inkBounds(q, gid));
    ['xMin', 'xMax', 'yMin', 'yMax'].forEach(k => expect(Math.abs(a[k] - b[k]), k).toBeLessThanOrEqual(4));
  });

  it('builds every preset', async () => {
    const p = makeConjuncts(await font(), ['ক্ত']).project;
    const gid = conjunctGlyph(p, 'ক্ত');
    PRESETS.forEach(({ id }) => {
      const q = buildConjunct(p, gid, { ...p.glyphs[gid].meta.conjunct, preset: id });
      expect(q.glyphs[gid].contours.length, id).toBeGreaterThan(0);
      expect(q.glyphs[gid].advance, id).toBeGreaterThan(200);
    });
  });

  it('waits for letters not drawn yet, then follows them', async () => {
    const empty = await font({ drawn: false });
    const res = makeConjuncts(empty, ['ক্ত']);
    expect(res.waiting).toBe(1);
    let p = res.project; const gid = res.gids[0];
    expect(p.glyphs[gid].contours).toHaveLength(0);
    const draw = (cp, w) => { p = followConjuncts(p, setOutline(p, at(p, cp), { contours: letter(w) })); };
    draw(KA, 500);
    expect(p.glyphs[gid].contours).toHaveLength(0);
    draw(TA, 500);
    const w1 = inkBounds(p, gid).xMax;
    expect(w1).toBeGreaterThan(100);
    draw(KA, 900);
    expect(inkBounds(p, gid).xMax).toBeGreaterThan(w1);
  });

  it('stops following once redrawn by hand, but keeps new side bearings', async () => {
    let p = makeConjuncts(await font(), ['ক্ত']).project;
    const gid = conjunctGlyph(p, 'ক্ত');
    p = followConjuncts(p, setSpacing(p, gid, { lsb: 33, rsb: 44 }));
    expect(p.glyphs[gid].meta.conjunct).toMatchObject({ lsb: 33, rsb: 44, live: true });
    p = followConjuncts(p, setOutline(p, at(p, TA), { contours: letter(700) }));
    expect(Math.round(inkBounds(p, gid).xMin)).toBe(33);
    p = followConjuncts(p, setOutline(p, gid, { contours: [box(0, 0, 100, 100)] }));
    expect(p.glyphs[gid].meta.conjunct.live).toBe(false);
    p = followConjuncts(p, setOutline(p, at(p, TA), { contours: letter(300) }));
    expect(p.glyphs[gid].contours).toHaveLength(1);
    expect(inkBounds(p, gid).xMax).toBe(100);
  });

  it('places parts by hand, with cuts and turns, and survives renames and saving', async () => {
    let p = makeConjuncts(await font(), ['ক্ত']).project;
    const gid = conjunctGlyph(p, 'ক্ত');
    const c = p.glyphs[gid].meta.conjunct;
    const parts = [{ ...c.parts[0], x: 250, y: 350 }, { ...c.parts[1], x: 900, y: 350, flipX: true, crop: { t: 0.5, r: 0, b: 0, l: 0 } }];
    const made = composeConjunct(p, { ...c, auto: false, join: false, parts });
    const second = made.contours.slice(2);
    expect(Math.max(...second.flat().map(pt => pt.y))).toBeCloseTo(350, -1);
    p = renameGlyph(buildConjunct(p, gid, { ...c, auto: false, parts }), at(p, TA), 'ta-beng');
    expect(p.glyphs[gid].meta.conjunct.parts[1].glyph).toBe('ta-beng');
    const back = await open(compileProject(p, { forStorage: true }));
    expect(back.glyphs[gid].meta.conjunct.parts[1]).toMatchObject({ x: 900, flipX: true });
  });
});

describe('Placing pictures of letters', () => {
  it('reads letters typed apart as a conjunct', () => {
    ['ক ত', 'ক+ত', 'ক্ত'].forEach(x => expect(readConjunct(x)).toBe('ক্ত'));
  });
  it('sets the ink on the baseline and at the letter’s height', async () => {
    const p = await font(); const span = letterSpan(p, KA);
    const at0 = fitPicture(p, KA, { width: 700, height: 700 }, { x0: 100, y0: 200, x1: 300, y1: 400 });
    const k = at0.h / 700;
    expect(at0.y - 400 * k).toBeCloseTo(span.bottom, -1);
    expect(at0.y - 200 * k).toBeCloseTo(span.top, -1);
  });
  it('gives a page one size, from the middle of its letters', async () => {
    const p = await font(); const { top } = letterSpan(p, KA);
    const items = [100, 100, 130].map(h => ({ cp: KA, box: { y0: 400 - h }, baseline: 400 }));
    expect(pageScale(p, items)).toBeCloseTo(top / 100);
    expect(pageScale(p, [{ cp: 0x627, box: { y0: 0 }, baseline: 100 }])).toBeNull();
  });
});

describe('Ink of a photographed page', () => {
  it('finds the letter in spite of a shadow and drops ruled lines', () => {
    const w = 200; const h = 160; const data = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const paper = 235 - x * 0.75; // dark towards the right edge
      const ink = x > 60 && x < 75 && y > 30 && y < 110;
      const rule = y === 130;
      const v = ink ? paper * 0.3 : rule ? paper * 0.6 : paper;
      data.set([v, v, v, 255], (y * w + x) * 4);
    }
    const res = inkMask({ data, width: w, height: h });
    expect(res.local).toBe(true);
    expect(res.box).toEqual({ x0: 61, y0: 31, x1: 75, y1: 110 });
  });
});
