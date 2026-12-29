// What the audit of scripts, marks and forms found (round 1).
import { beforeAll, describe, expect, it } from 'vitest';
import * as opentype from 'opentype.js';
import { createFont, METRIC_PRESETS } from '../src/fontlab/engine/newFont.js';
import { compileProject, inkBounds, resolveContours } from '../src/fontlab/engine/project.js';
import { addGlyph, replaceGlyphs } from '../src/fontlab/engine/edits.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { getHarfBuzz } from '../src/utils/hb.js';
import { buildFromRecipe, layoutRecipe } from '../src/fontlab/engine/recipes.js';
import { autoPlaceAnchors, followMarks, markSide, placeMarks, scriptMarksAndBases, setAnchors } from '../src/fontlab/engine/anchors.js';
import { anchorPlan } from '../src/fontlab/engine/anchorPlan.js';
import { placeOf } from '../src/fontlab/engine/accentSpots.js';
import { proposeStemMarks } from '../src/fontlab/engine/scriptHelp.js';
import { buildLetters, buildOwn } from '../src/fontlab/engine/families.js';
import { beginningOf } from '../src/fontlab/engine/beginFrom.js';
import { SCRIPTS, isConsonant, isIndependentVowel, scriptOf, scriptOfName } from '../src/fontlab/engine/scripts.js';
import { linesOf, metricsIn, profileOf, withScriptGuides } from '../src/fontlab/engine/scriptProfiles.js';
import { spacingRule } from '../src/fontlab/engine/scriptTexts.js';
import { sectionOfCp } from '../src/studio/glyphSets.js';
import { pictureNameFor } from '../src/studio/scriptTools.js';

const on = (x, y) => ({ x, y, on: true });
const box = (x0, y0, x1, y1) => [on(x0, y0), on(x0, y1), on(x1, y1), on(x1, y0)];
const LETTER = { advance: 600, contours: [box(60, 0, 540, 520)] }; const LOW = { advance: 0, contours: [box(-200, -160, -60, -40)] }; const HIGH = { advance: 0, contours: [box(-40, 600, 40, 700)] };
const font = async (map, scripts = ['Latn']) => {
  const p = await createFont({ family: 'F', upm: 1000, metrics: METRIC_PRESETS.latin, cps: Object.keys(map).map(c => c.codePointAt(0)), opentype, parseCff: b => opentype.parse(b) });
  return { ...p, design: { ...p.design, settings: { ...p.design?.settings, scripts } }, glyphs: p.glyphs.map((g) => { const d = g.unicodes.length ? map[String.fromCodePoint(g.unicodes[0])] : null; return d ? { ...g, ...d } : g; }) };
};
const gidOf = (p, c) => p.glyphs.findIndex(g => !g.removed && g.unicodes.includes(c.codePointAt(0)));
const nameOf = (p, c) => p.glyphs[gidOf(p, c)].name;
const redraw = (p, c, patch) => replaceGlyphs(p, new Map([[gidOf(p, c), { ...p.glyphs[gidOf(p, c)], ...patch }]]));
let hb; beforeAll(async () => { await loadPathOps(); hb = await getHarfBuzz(); });
/** Where the second glyph of a text is moved to by the font, by a real shaper. */
const setOn = (p, text) => { const f = new hb.Font(new hb.Face(new hb.Blob(compileProject(p)))); const b = new hb.Buffer(); b.addText(text); b.guessSegmentProperties(); hb.shape(f, b); const at = b.getGlyphPositions(); const i = b.getGlyphInfos().findIndex(x => x.codepoint === gidOf(p, [...text][1])); return at[i]; };

describe('a mark in a recipe', () => {
  it('goes below its letter when it is a sign written below, in every script', async () => {
    const p = await font({ ক: LETTER, ব: LETTER, क: LETTER, ب: LETTER, น: LETTER, '\u09C1': LOW, '\u0941': LOW, '\u0650': LOW, '\u0E38': LOW });
    ['ক \u09C1', 'क \u0941', 'ب \u0650', 'น \u0E38'].forEach((t) => { const [a, b] = t.split(' '); const { components: [, m] } = layoutRecipe(p, `= ${a} + ${b}`); expect(LOW.contours[0][1].y + m.dy, t).toBeLessThanOrEqual(0); });
    [0x09C1, 0x0941, 0x0650, 0x0E38, 0x17BB, 0x102F].forEach(cp => expect(placeOf(0x61, cp)).toBe('below')); [0x0981, 0x064E, 0x0E48, 0x0BCD].forEach(cp => expect(placeOf(0x61, cp)).toBe('above'));
  });
  it('lies in the letter when it is a dagesh or a stroke over it', async () => {
    const dot = { advance: 0, contours: [box(-20, 200, 20, 240)] }; const p = await font({ ה: { advance: 600, contours: [box(60, 400, 540, 520), box(460, 0, 540, 520)] }, o: LETTER, '\u05BC': dot, '\u0338': { advance: 0, contours: [box(-250, -20, 250, 560)] } });
    const a = layoutRecipe(p, '= ה + \u05BC').components[1]; expect(200 + a.dy).toBeGreaterThan(0); expect(240 + a.dy).toBeLessThan(400);
    const b = layoutRecipe(p, '= o + \u0338').components[1]; expect([b.dx, b.dy]).toEqual([300, -10]);
  });
  it('goes along with a letter that is moved or mirrored', async () => {
    const p = await font({ e: { advance: 600, contours: [box(60, 0, 540, 520)] }, L: { advance: 600, contours: [box(60, 0, 160, 700), box(60, 0, 540, 80)] }, '\u0301': HIGH });
    const at = (r) => { const c = layoutRecipe(p, r).components[1]; return [c.dx, c.dy]; }; const [x, y] = at('= e + \u0301');
    expect(at('= e@0,100 + \u0301')).toEqual([x, y + 100]); expect(at('= e@50,0 + \u0301')).toEqual([x + 50, y]); expect(layoutRecipe(p, '= e@50,0 + \u0301').width).toBe(600);
    expect(at('= L*x + \u0301')[0]).toBeCloseTo(600 - at('= L + \u0301')[0], -1); // over the stem, which is at the right now
  });
  it('and a width below nothing is nothing', async () => { const p = await font({ a: LETTER, b: LETTER }); expect(buildFromRecipe(p, gidOf(p, 'a'), '= b ^-50').project.glyphs[gidOf(p, 'a')].advance).toBe(0); });
});

describe('places for marks', () => {
  it('put a stroke over the middle of its letter and leave a tie between two letters alone', async () => {
    const slash = { advance: 0, contours: [box(-250, -20, 250, 560)] }; const p = await font({ o: LETTER, '\u0338': slash, '\u20DD': slash, '\u0361': HIGH, '\u0301': HIGH });
    const found = scriptMarksAndBases(p, 'Latn'); expect(found.inside).toEqual([nameOf(p, '\u0338'), nameOf(p, '\u20DD')]); expect(found.above).toEqual([nameOf(p, '\u0301')]);
    const q = placeMarks(p, ['Latn']).project; const at = setOn(q, 'o\u0338'); expect([at.xOffset + 600, at.yOffset]).toEqual([300, -10]); expect(q.anchors.some(c => c.marks[nameOf(p, '\u0361')])).toBe(false);
  });
  it('take such a stroke out of the marks above in a project from before', async () => {
    const p = await font({ o: LETTER, '\u0338': HIGH, '\u0301': HIGH }); const n = nameOf(p, '\u0338'); let q = placeMarks(p, ['Latn']).project;
    const above = q.anchors.find(c => c.id === 'auto-European-above-base'); q = { ...q, anchors: q.anchors.filter(c => c.auto.side !== 'inside').map(c => (c.id === above.id ? { ...c, marks: { ...c.marks, [n]: [0, 600] } } : c)) };
    const next = followMarks(q, addGlyph(q, { name: 'x', unicodes: [0x78], advance: 600, contours: [box(60, 0, 540, 520)] }));
    expect(next.anchors.find(c => c.id === above.id).marks[n]).toBeUndefined(); expect(next.anchors.find(c => c.auto.side === 'inside').marks[n]).toBeDefined();
  });
  it('fit in the font however many letters a group has', async () => {
    const cps = [0x302A, ...Array.from({ length: 9000 }, (_, i) => 0x4E00 + i)]; const p = await createFont({ family: 'F', upm: 1000, metrics: METRIC_PRESETS.latin, cps, opentype, parseCff: b => opentype.parse(b) });
    const q = placeMarks({ ...p, glyphs: p.glyphs.map(g => (g.unicodes[0] === 0x302A ? { ...g, ...LOW } : g.unicodes[0] >= 0x4E00 ? { ...g, advance: 1000, contours: LETTER.contours } : g)) }, ['Hani']).project;
    [0x4E00, 0x4E00 + 8999].forEach((cp) => { const at = setOn(q, String.fromCodePoint(cp, 0x302A)); expect(at.xOffset + 1000).toBe(430); });
  }, 30000);
  it('placed all from the outlines, follow the outlines from then on', async () => {
    const p = await font({ ক: LETTER, 'ঁ': HIGH }, ['Beng']); const id = 'auto-Bangla (Bengali)-above-base'; const n = nameOf(p, 'ক'); const by = (q) => q.anchors.find(c => c.id === id);
    let q = setAnchors(placeMarks(p, ['Beng']).project, id, 'bases', [[n, [10, 10]]]); q = autoPlaceAnchors(q, id, (x) => inkBounds(q, q.glyphs.findIndex(g => g.name === x))); expect(by(q).bases[n]).toEqual([300, 540]);
    expect(by(followMarks(q, redraw(q, 'ক', { contours: [box(60, 0, 540, 700)] }))).bases[n]).toEqual([300, 720]);
  });
  it('are below for the signs Unicode puts below, also in the scripts of few', () => {
    const p = { upm: 1000, os2: {}, glyphs: [] }; const side = (cp) => markSide({ ...p, glyphs: [{ unicodes: [cp], contours: [] }] }, 0);
    [0x07FD, 0x10EFD, 0x10F46, 0x1CDD, 0x1DD0, 0x0322].forEach(cp => expect(side(cp), cp.toString(16)).toBe('below')); [0x07EB, 0x0651, 0x0301].forEach(cp => expect(side(cp)).toBe('above'));
  });
  it('are worked out again for Thai when a letter was redrawn; those moved by hand stay', async () => {
    const p = await font({ บ: { advance: 600, contours: [box(60, 0, 500, 500)] }, น: { advance: 600, contours: [box(60, 0, 500, 500)] }, '\u0E34': { advance: 0, contours: [box(-300, 560, -40, 680)] } }, ['Thai']); const id = 'auto-Thai-above-base'; const at = (q, c) => q.anchors.find(x => x.id === id).bases[nameOf(q, c)];
    let q = proposeStemMarks(p, 'Thai').project; expect(at(q, 'บ')[0]).toBe(500); q = setAnchors(q, id, 'bases', [[nameOf(q, 'น'), [444, 555]]]);
    const wide = { advance: 800, contours: [box(60, 0, 700, 500)] }; const again = proposeStemMarks(redraw(redraw(q, 'บ', wide), 'น', wide), 'Thai');
    expect(at(again.project, 'บ')[0]).toBe(700); expect(again.marks).toBe(1); expect(at(again.project, 'น')).toEqual([444, 555]);
  });
  it('a sign such as # is no mark, whatever its glyph is called', async () => {
    const p = await font({ '#': LETTER }); const g = p.glyphs[gidOf(p, '#')];
    expect(anchorPlan(p, { ...g, name: 'numbersign' }, { x: 0, y: 600 }).role).toBe('bases'); expect(anchorPlan(p, { ...g, name: 'trademark' }, { x: 0, y: 600 }).role).toBe('bases'); expect(anchorPlan(p, { ...g, name: 'nukta.mark', unicodes: [] }, { x: 0, y: 600 }).role).toBe('marks');
  });
});

describe('letters made from a shape', () => {
  it('have the dot of ظ beside the upright stroke, not on top of it', async () => {
    const p = await font({ ط: { advance: 900, contours: [box(60, 0, 860, 300), box(200, 0, 260, 900)] }, ظ: { contours: [] } }, ['Arab']); const q = buildLetters(p, [0x0638]).project; const [, dot] = q.glyphs[gidOf(q, 'ظ')].components; const b = inkBounds(q, dot.glyph);
    expect(b.xMin + dot.dx).toBeGreaterThan(260); expect(b.xMax + dot.dx).toBeLessThan(860); expect(b.yMin + dot.dy).toBeGreaterThan(300); expect(b.yMax + dot.dy).toBeLessThan(900);
  });
  it('are never made of each other: a shape that is a copy of the letter takes the drawing over', async () => {
    const f = await font({ ی: LETTER, ى: { contours: [] } }, ['Arab']); const p = redraw(f, 'ى', { advance: 600, components: [{ glyph: gidOf(f, 'ی'), a: 1, b: 0, c: 0, d: 1, dx: 0, dy: 0 }] });
    const q = buildLetters(p, [0x06CC], { redo: true, forms: false }).project; ['ی', 'ى'].forEach(c => expect(resolveContours(q, gidOf(q, c)), c).toEqual(LETTER.contours)); expect(q.glyphs[gidOf(q, 'ی')].components.length).toBe(1);
  });
});

describe('names of glyphs', () => {
  it('tell the script by the first character, four digits for each', () => {
    expect(['uni00CA0304', 'uni00410301', 'uni04150301', 'uni0995alt', 'uni09950995', 'uni0995_uni09CD', 'u1E900', 'uni0995'].map(scriptOfName)).toEqual(['Latn', 'Latn', 'Cyrl', 'Beng', 'Beng', 'Beng', 'Adlm', 'Beng']);
    expect(scriptOfName('x-constructor')).toBe(null);
  });
  it('are kept as typed for a letter of one’s own, or refused', async () => {
    const p = await font({ a: LETTER, b: LETTER }); const one = buildOwn(p, { to: 'beh-ar.alt', base: 'a', mark: 'b' }); expect(one.project.glyphs[one.gid].name).toBe('beh-ar.alt');
    const two = buildOwn(one.project, { to: 'beh-ar.alt', base: 'a', mark: 'b' }); expect(two.gid).toBe(one.gid); expect(two.project.glyphs.length).toBe(one.project.glyphs.length); // not a second one
    ['ক্ষ', '2x', 'a b'].forEach((to) => { const r = buildOwn(p, { to, base: 'a', mark: 'b' }); expect(r.error).toMatch(/glyph name/); expect(r.project).toBe(p); });
  });
});

describe('letters begun from others', () => {
  it('stand on the line also in an old font that does not say its heights', async () => {
    const n = { advance: 600, contours: [box(60, 0, 160, 440), box(440, 0, 540, 440), box(60, 380, 540, 450)] }; const p = await font({ n, x: { advance: 500, contours: [box(20, 0, 480, 440)] }, u: { contours: [] }, 6: { advance: 500, contours: [box(40, -10, 460, 560)] }, 9: { contours: [] } });
    const old = { ...p, os2: { ...p.os2, sxHeight: undefined, sCapHeight: undefined } }; const ys = (c) => beginningOf(old, c).contours.flat().map(q => q.y);
    expect(Math.min(...ys('u'))).toBe(-10); expect(Math.max(...ys('u'))).toBe(440); expect([Math.min(...ys('9')), Math.max(...ys('9'))]).toEqual([-10, 560]); // figures lower than the capitals
  });
});

describe('what is known of scripts', () => {
  it('has only letters among the consonants, and every vowel among the vowels', () => {
    SCRIPTS.forEach(s => (s.consonants || []).forEach(([a, b]) => { for (let cp = a; cp <= b; cp++) { const c = String.fromCodePoint(cp); if (!/\p{Cn}/u.test(c)) { expect(/\p{L}/u.test(c) && scriptOf(cp) === s.id, `${s.id} ${cp.toString(16)}`).toBe(true); } } }));
    expect(isConsonant('Sylo', 0xA80B)).toBe(false); expect(isConsonant('Sylo', 0xA80C)).toBe(true); expect(sectionOfCp(0x09E0)).toBe('Beng:vowels'); expect(sectionOfCp(0x0960)).toBe('Deva:vowels'); expect(isIndependentVowel('Beng', 0x09CE)).toBe(false);
  });
  it('has a line of katakana for katakana', () => { const of = (id) => new Set([...profileOf(id).line].filter(c => c !== ' ').map(c => scriptOf(c.codePointAt(0)))); expect([...of('Kana')]).toEqual(['Kana']); expect([...of('Hira')]).toEqual(['Hira']); });
  it('lays the headline of a second script too, as the page says', async () => {
    const p = await font({ ا: LETTER, ক: LETTER }, ['Arab', 'Beng']); const q = withScriptGuides(p, 'Beng'); const laid = q.design.settings.guides.map(g => g.label); expect(laid).toContain('Headline');
    expect(laid).toEqual(linesOf(profileOf('Beng'), metricsIn(p, null, 'Beng'), p.upm).filter(l => l.id !== 'base').map(l => l.name));
  });
  it('spaces joined scripts as joined ones, and squares as squares', () => { ['Arab', 'Syrc', 'Nkoo', 'Adlm', 'Mong', 'Phag'].forEach(id => expect(spacingRule(id).how, id).toBe('join')); ['Hani', 'Yiii', 'Tang'].forEach(id => expect(spacingRule(id).how, id).toBe('square')); });
  it('names a picture by a whole letter', async () => { expect(pictureNameFor(await font({ '𞤀': LETTER }, ['Adlm']))).toBe('𞤢.jpg'); expect(pictureNameFor(await font({}, ['Zsym']))).toBe('a.jpg'); });
});
