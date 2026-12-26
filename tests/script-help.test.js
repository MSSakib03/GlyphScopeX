// Help for Thai and Lao marks, and for the square scripts.
import { describe, it, expect } from 'vitest';
import * as opentype from 'opentype.js';
import { createFont, METRIC_PRESETS } from '../src/fontlab/engine/newFont.js';
import { compileProject } from '../src/fontlab/engine/project.js';
import { drawnState } from '../src/fontlab/engine/counts.js';
import { beginningsLeft } from '../src/studio/exportTools.js';
import { pagesFor } from '../src/studio/scriptTools.js';
import { stemPlaces, stemHold, withoutFoot, proposeStemMarks, footlessDrafts, squareGuides, withSquareGuides, hasSquareGuides, squareFit, squareOf, strokesOf, strokesDrawn, squareReport } from '../src/fontlab/engine/scriptHelp.js';

import { getHarfBuzz } from '../src/utils/hb.js';
const shapeNames = async (p, text, features = '') => {
  const hb = await getHarfBuzz();
  const buffer = compileProject(p);
  const font = new hb.Font(new hb.Face(new hb.Blob(buffer)));
  const buf = new hb.Buffer(); buf.addText(text); buf.guessSegmentProperties();
  hb.shape(font, buf, features ? features.split(' ').map(f => hb.Feature.fromString(f)) : undefined);
  return buf.getGlyphInfos().map(x => p.glyphs[x.codepoint].name);
};


const on = (x, y) => ({ x, y, on: true });
const box = (x0, y0, x1, y1) => [on(x0, y0), on(x0, y1), on(x1, y1), on(x1, y0)];
const font = async (chars, script, draw) => {
  const p = await createFont({ family: 'F', upm: 1000, metrics: METRIC_PRESETS[script] || METRIC_PRESETS.latin, cps: [...chars].map(c => c.codePointAt(0)), opentype, parseCff: b => opentype.parse(b) });
  return { ...p, design: { ...p.design, settings: { ...p.design?.settings, scripts: [script] } }, glyphs: p.glyphs.map((g) => { const cs = g.unicodes.length ? draw(String.fromCodePoint(g.unicodes[0])) : null; return cs ? { ...g, ...cs } : g; }) };
};
const LINES = { body: 500, top: 950, bottom: -300, gap: 30 };

describe('where a Thai letter carries its marks', () => {
  it('an ordinary letter: over its right edge at the top of the letters, under it at the baseline', () => {
    const s = stemPlaces([box(60, 0, 140, 500), box(420, 0, 500, 500), box(60, 0, 500, 80)], LINES);
    expect(s.above).toEqual([500, 530]); expect(s.below).toEqual([500, -30]); expect(s.tall).toBe(false); expect(s.deep).toBe(false);
  });
  it('a letter with a tall stroke at its right: the marks stop short of the stroke', () => {
    const s = stemPlaces([box(60, 0, 140, 500), box(420, 0, 500, 820), box(60, 0, 500, 80)], LINES);
    expect(s.tall).toBe(true); expect(s.above).toEqual([390, 530]); expect(s.below[0]).toBe(500);
  });
  it('a letter with a tail: marks below go under the tail', () => {
    const s = stemPlaces([box(60, 0, 140, 500), box(420, -180, 500, 500)], LINES); expect(s.deep).toBe(true); expect(s.below).toEqual([500, -210]); expect(s.above).toEqual([500, 530]);
  });
  it('a mark holds on at its right: the lower corner above, the upper one below', () => {
    const m = [box(-260, 560, -40, 700)]; expect(stemHold(m, 'above')).toEqual([-40, 560]); expect(stemHold(m, 'below')).toEqual([-40, 700]); expect(stemHold([], 'above')).toBe(null);
  });
  it('the loose foot comes off, and a letter without one is left alone', () => {
    const body = box(60, 0, 500, 500); expect(withoutFoot([body, box(300, -200, 480, -60)])).toEqual([body]); expect(withoutFoot([body])).toBe(null); expect(withoutFoot([box(60, -100, 500, 500)])).toBe(null);
  });
});

describe('the proposal for a Thai font', () => {
  const draw = (ch) => ({
    'บ': { advance: 600, contours: [box(60, 0, 140, 500), box(420, 0, 500, 500), box(60, 0, 500, 80)] },
    'ป': { advance: 600, contours: [box(60, 0, 140, 500), box(420, 0, 500, 820), box(60, 0, 500, 80)] },
    'ฎ': { advance: 600, contours: [box(60, 0, 140, 500), box(420, -180, 500, 500)] },
    'ญ': { advance: 700, contours: [box(60, 0, 600, 500), box(380, -200, 580, -60)] },
    '\u0E34': { advance: 0, contours: [box(-300, 560, -40, 680)] }, '\u0E48': { advance: 0, contours: [box(-120, 560, -60, 700)] }, '\u0E38': { advance: 0, contours: [box(-150, -220, -60, -60)] },
  }[ch]);
  it('sets the places by the right stem, makes the footless form as a draft with its rule, and the font still builds', async () => {
    const p = await font('บปฎญ\u0E34\u0E48\u0E38', 'Thai', draw); const res = proposeStemMarks(p, 'Thai'); const q = res.project;
    expect(res.tall).toEqual(['ป']); expect(res.deep).toContain('ฎ'); expect(res.forms).toEqual(['ญ']); expect(res.letters).toBeGreaterThanOrEqual(4); expect(res.marks).toBe(3);
    const name = (ch) => q.glyphs.find(g => g.unicodes.includes(ch.codePointAt(0))).name; const above = q.anchors.find(c => c.id === 'auto-Thai-above-base'); const below = q.anchors.find(c => c.id === 'auto-Thai-below-base');
    expect(above.bases[name('บ')]).toEqual([500, 530]); expect(above.bases[name('ป')][0]).toBeLessThan(420); expect(above.marks[name('\u0E34')]).toEqual([-40, 560]);
    expect(below.bases[name('ฎ')][1]).toBeLessThan(-180); expect(below.bases[name('บ')]).toEqual([500, -30]); expect(below.marks[name('\u0E38')]).toEqual([-60, -60]);
    // the points count as set by hand: working the usual places out again leaves them
    expect(above.own.bases).toContain(name('ป'));
    const less = q.glyphs.findIndex(g => g.name === `${name('ญ')}.less`); expect(less).toBeGreaterThan(0); expect(q.glyphs[less].contours.length).toBe(1); expect(drawnState(q, less)).toBe('made'); expect(footlessDrafts(q).map(d => d.char)).toEqual(['ญ']);
    expect(q.rules.filter(r => r.kind === 'ctx' && r.output === `${name('ญ')}.less`)).toEqual([{ kind: 'ctx', feature: 'ccmp', backtrack: [], input: [[name('ญ')]], lookahead: [[name('\u0E38')]], output: `${name('ญ')}.less` }]);
    expect(below.bases[`${name('ญ')}.less`]).toEqual([600, -30]); expect(below.bases[name('ญ')][1]).toBeLessThan(-200); // the form without the foot takes the vowel at the baseline
    // in a line of text the form without the foot comes before a vowel below, and only there
    expect(await shapeNames(q, 'ญ\u0E38')).toEqual([`${name('ญ')}.less`, name('\u0E38')]); expect(await shapeNames(q, 'ญ\u0E34')).toEqual([name('ญ'), name('\u0E34')]);
    expect(beginningsLeft(q).map(x => x.name)).toEqual([`${name('ญ')}.less`]); expect(beginningsLeft(p)).toEqual([]); // the download dialog names it
    // a second run makes nothing twice, and a form that was redrawn is no draft any more
    const again = proposeStemMarks(q, 'Thai'); expect(again.forms).toEqual([]); expect(again.project.rules.length).toBe(q.rules.length); expect(again.project.glyphs.length).toBe(q.glyphs.length);
    const redrawn = { ...q, glyphs: q.glyphs.map((g, i) => (i === less ? { ...g, contours: [box(60, 0, 590, 500)] } : g)) }; expect(footlessDrafts(redrawn)).toEqual([]);
  });
  it('says so when there is nothing to place, and is not for other scripts', async () => {
    const p = await font('บ', 'Thai', draw); expect(proposeStemMarks(p, 'Thai').why).toBe('nothing'); expect(proposeStemMarks(p, 'Thai').project).toBe(p); expect(proposeStemMarks(p, 'Latn').why).toBe('script');
  });
});

describe('the square and the strokes', () => {
  const draw = (ch) => ({ '十': { advance: 1000, contours: [box(90, 360, 910, 440), box(460, -60, 540, 800)], meta: { live: [{ kind: 'stroke' }, { kind: 'stroke' }] } }, '口': { advance: 1000, contours: [box(600, 500, 990, 870)], meta: { live: [{ kind: 'stroke' }, { kind: 'stroke' }] } }, 'あ': { advance: 1000, contours: [box(200, 0, 800, 700)] }, 'が': { advance: 1000, contours: [box(200, 0, 800, 700)] }, 'ァ': { advance: 1000, contours: [box(300, 0, 700, 500)] }, 'ぱ': { advance: 1000, contours: [box(200, 0, 800, 700)] }, '明': { advance: 1000, contours: [box(100, 0, 900, 800)] } }[ch]);
  it('lays down the upright middle and the sides of the smaller square, once, and takes them away', async () => {
    const p = await font('十口', 'Hani', draw); expect(squareOf(p)).toEqual({ top: 880, bottom: -120, cx: 500, cy: 380, half: 455 });
    expect(squareGuides(p).map(g => [g.x, g.label])).toEqual([[500, 'Middle of the square'], [45, 'Left of the ink'], [955, 'Right of the ink']]);
    const mine = { y: 300, label: 'Mine' }; const q = withSquareGuides({ ...p, design: { ...p.design, settings: { ...p.design.settings, guides: [mine] } } }); const guides = (z) => z.design.settings.guides;
    expect(hasSquareGuides(q)).toBe(true); expect(guides(q).length).toBe(4); expect(guides(withSquareGuides(q)).length).toBe(4); expect(guides(withSquareGuides(q, false))).toEqual([mine]); expect(hasSquareGuides(p)).toBe(false);
  });
  it('knows the strokes of kana and of the radicals, and of a character made of parts', async () => {
    const p = await font('十口あがァぱ明', 'Hani', draw); const gid = (ch) => p.glyphs.findIndex(g => g.unicodes.includes(ch.codePointAt(0)));
    expect(strokesOf(p, gid('十'))).toEqual({ n: 2, by: 'radical' }); expect(strokesOf(p, gid('口'))).toEqual({ n: 3, by: 'radical' }); expect(strokesOf(p, gid('あ'))).toEqual({ n: 3, by: 'kana' }); expect(strokesOf(p, gid('が')).n).toBe(5); expect(strokesOf(p, gid('ぱ')).n).toBe(4); expect(strokesOf(p, gid('ァ')).n).toBe(2);
    expect(strokesOf(p, gid('明'))).toBe(null); // not known here, and not guessed
    const parts = { ...p, glyphs: p.glyphs.map((g, i) => (i === gid('明') ? { ...g, contours: [], components: [{ glyph: gid('口'), dx: 0, dy: 0, a: 1, b: 0, c: 0, d: 1 }, { glyph: gid('十'), dx: 0, dy: 0, a: 1, b: 0, c: 0, d: 1 }] } : g)) };
    expect(strokesOf(parts, gid('明'))).toEqual({ n: 5, by: 'parts' }); expect(strokesDrawn(p.glyphs[gid('十')])).toBe(2);
  });
  it('has its page in the Forms of a font with Chinese characters or kana, and nowhere else', async () => {
    const p = await font('十口', 'Hani', draw); expect(pagesFor(p, 'Hani').map(x => x.id)).toContain('square'); expect(pagesFor(p, 'Hira').map(x => x.id)).toContain('square'); expect(pagesFor(p, 'Latn').map(x => x.id)).not.toContain('square'); expect(pagesFor(p, 'Thai').map(x => x.id)).toContain('marks');
  });
  it('lists what wants a look first: another number of strokes than the character has, then ink out of the square', async () => {
    const p = await font('十口あ', 'Hani', draw); const rows = squareReport(p);
    expect(rows.map(x => x.char)).toEqual(['口', 'あ', '十']); expect(rows[0]).toMatchObject({ char: '口', want: 3, drawn: 2, off: true }); expect(rows[0].fit.out).toBe(true); expect(rows[0].fit.dx).toBeGreaterThan(200);
    const ten = rows.find(x => x.char === '十'); expect(ten.off).toBe(false); expect(ten.fit.dx).toBe(0); const small = { ...p, glyphs: p.glyphs.map(g => (g.unicodes.includes(0x5341) ? { ...g, contours: [box(460, 100, 540, 600)] } : g)) }; expect(squareFit(small, small.glyphs.findIndex(g => g.unicodes.includes(0x5341))).out).toBe(false);
  });
});
