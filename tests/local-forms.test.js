// Shapes that differ by language under one code: made when asked for, each with the rule that switches it on. Shaped with HarfBuzz.
import { beforeAll, describe, expect, it } from 'vitest';
import * as opentype from 'opentype.js';
import { METRIC_PRESETS, createFont } from '../src/fontlab/engine/newFont.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { addGlyph, setOutline } from '../src/fontlab/engine/edits.js';
import { compileProject, resolveContours } from '../src/fontlab/engine/project.js';
import { exactBounds } from '../src/fontlab/engine/outline.js';
import { dropDesign, useDesign } from '../src/fontlab/engine/designs.js';
import { makeJoiningForms } from '../src/fontlab/engine/joining.js';
import { buildRuleTables } from '../src/fontlab/engine/rules.js';
import { getHarfBuzz, layoutLine } from '../src/utils/hb.js';

beforeAll(() => loadPathOps());
const box = (x0, y0, x1, y1) => [[x0, y0], [x0, y1], [x1, y1], [x1, y0]].map(([x, y]) => ({ x, y, on: true }));
const FOUR = [0x69, 0xED, 0xCD, 0x6A];
/** A font of boxes: i, í and j with something free over them. */
const font = async (text, tall = false) => {
  let p = await createFont({ family: 'L', upm: 1000, metrics: METRIC_PRESETS.latin, cps: [...new Set(text)].map(c => c.codePointAt(0)), opentype, parseCff: b => opentype.parse(b) });
  p.glyphs.forEach((g, i) => { const cp = g.unicodes[0]; if (cp === undefined || cp === 0x20) return; const top = FOUR.includes(cp) || cp === 0xB7 ? (cp === 0xCD ? 700 : 500) : tall ? 700 : 500 + (i % 7) * 10; p = setOutline(p, i, { contours: cp === 0xB7 ? [box(100, 220, 180, 300)] : [box(60, 0, 200 + (i % 9) * 10, top), ...(FOUR.includes(cp) ? [box(cp === 0xED || cp === 0xCD ? 120 : 90, top + 80, 190, top + 160 + i)] : [])] }); });
  return p;
};
/** Letters by their own names, as most fonts have them. */
const NAMES = { uni0066: 'f', uni0069: 'i', uni006A: 'j', uni006C: 'l', uni0061: 'a', uni0063: 'c', uni004C: 'L', uni004A: 'J', uni0049: 'I' };
const plainly = (p) => ({ ...p, glyphs: p.glyphs.map(g => (NAMES[g.name] ? { ...g, name: NAMES[g.name] } : g)) });
const named = (p, n) => p.glyphs.findIndex(g => !g.removed && g.name === n);
const code = (p, ch) => p.glyphs.find(g => !g.removed && g.unicodes.includes(ch.codePointAt(0))).name;
const add = (p, name, contours, rule) => { let q = addGlyph(p, { name, advance: 400, contours }); q = { ...q, rules: [...(q.rules || []), ...(rule ? [{ kind: 'sub', output: name, ...rule }] : [])] }; return q; };
const shaper = async (p) => { expect(buildRuleTables(p, p.rules || []).problems).toEqual([]); const hb = await getHarfBuzz(); const bytes = compileProject(p); return (text, language = '', features = '') => layoutLine(hb, bytes.buffer || bytes, text, { fontSize: 1000, language, features }).glyphs.map(g => p.glyphs[g.id]?.name); };
const on = (p, id, which) => useDesign(p, id, { which }).project;
const noneLeft = (p, before) => { expect(p.glyphs.filter(g => !g.removed).map(g => g.name)).toEqual(before.glyphs.filter(g => !g.removed).map(g => g.name)); expect(p.rules || []).toEqual(before.rules || []); };

describe('Latin', () => {
  const letters = 'afijlnoscztLIJCTSćńóśźÓíÍıİşţŞŢșțȘȚ·´';
  const latin = async () => { let p = plainly(await font(letters)); const n = (c) => code(p, c); p = add(p, 'f_i', [box(0, 0, 300, 600)], { feature: 'liga', input: [n('f'), n('i')] }); p = add(p, 'i.sc', [box(0, 0, 90, 480)], { feature: 'smcp', input: [n('i')] }); p = add(p, 'ccedilla.sc', [box(0, 0, 120, 480)], { feature: 'c2sc', input: [n('I')] }); return p; };

  it('Turkish keeps i apart from ı: no fi, and a dot in small capitals', async () => {
    const p = await latin(); const q = on(p, 'latn-forms', 'turkish'); const say = await shaper(q); const own = 'i.trk';
    expect(say('fi')).toEqual(['f_i']); expect(say('fi', 'en')).toEqual(['f_i']); for (const l of ['tr', 'az', 'kk', 'tt', 'crh']) expect([l, say('fi', l)]).toEqual([l, ['f', own]]);
    expect(say('i', '', 'smcp')).toEqual(['i.sc']); expect(say('iı', 'tr', 'smcp')).toEqual(['i.trk.sc', `${code(p, 'ı')}.trk.sc`]);
    const small = exactBounds(resolveContours(q, named(q, 'i.trk.sc'))); expect(small.yMax).toBeGreaterThan(540); expect(resolveContours(q, named(q, 'i.trk.sc'))).toHaveLength(2); // (the small capital, 480 high, and its dot)
    expect(resolveContours(q, named(q, own))).toEqual(resolveContours(p, named(p, 'i'))); noneLeft(dropDesign(q, 'latn-forms').project, p);
  });
  it('Romanian: ş and ţ show the letters with a comma, which have codes of their own', async () => {
    const p = await latin(); const q = on(p, 'latn-forms', 'romanian'); const say = await shaper(q); const n = (s) => [...s].map(c => code(p, c));
    expect(say('şţŞŢ')).toEqual(n('şţŞŢ')); expect(say('şţŞŢ', 'tr')).toEqual(n('şţŞŢ')); expect(say('şţŞŢ', 'ro')).toEqual(n('șțȘȚ')); expect(say('ş', 'ro-MD')).toEqual(n('ș')); noneLeft(dropDesign(q, 'latn-forms').project, p);
    const few = await font('sş'); const r = on(few, 'latn-forms', 'romanian'); expect((await shaper(r))('ş', 'ro')).toEqual([`${code(few, 'ş')}.rom`]);
  });
  it('Polish: the accent is drawn once, and the letters made of parts follow it', async () => {
    let p = await latin(); const [c, accent] = [named(p, 'c'), named(p, code(p, '´'))]; const at = named(p, code(p, 'ć')); p = setOutline(p, at, { contours: [], components: [c, accent].map((glyph, i) => ({ glyph, a: 1, b: 0, c: 0, d: 1, dx: i * 20, dy: i * 300 })) });
    const q = on(p, 'latn-forms', 'polish'); const name = code(p, 'ć'); const say = await shaper(q); expect(say('ćó')).toEqual([name, code(p, 'ó')]); expect(say('ćóa', 'pl')).toEqual([`${name}.plk`, `${code(p, 'ó')}.plk`, 'a']); expect(say('ć', 'hr')).toEqual([name]);
    const mark = named(q, `${code(p, '´')}.plk`); const steep = setOutline(q, mark, { contours: [box(10, 400, 40, 900)] }); expect(exactBounds(resolveContours(steep, named(q, `${name}.plk`))).yMax).toBe(1200); expect(exactBounds(resolveContours(steep, at)).yMax).toBeLessThan(1000);
    noneLeft(dropDesign(q, 'latn-forms').project, p); const off = dropDesign(steep, 'latn-forms').project; expect(off.glyphs[mark].removed).toBeFalsy(); expect(off.rules).toEqual(p.rules); // what was redrawn is kept
  });
  it('Catalan: the point of l·l stands in the middle and takes no room but its own, and only there', async () => {
    const p = await latin(); const q = on(p, 'latn-forms', 'catalan'); const dot = code(p, '·'); const say = await shaper(q); expect(say('l·la·a', 'ca')).toEqual(['l', `${dot}.cat`, 'l', 'a', dot, 'a']); expect(say('L·L', 'ca')).toEqual(['L', `${dot}.cat.case`, 'L']); expect(say('l·l')).toEqual(['l', dot, 'l']);
    const g = q.glyphs[named(q, `${dot}.cat.case`)]; const b = exactBounds(g.contours); const L = exactBounds(resolveContours(p, named(p, 'L'))); expect([g.advance, b.xMin]).toEqual([80, 0]); expect(Math.abs((b.yMin + b.yMax) / 2 - L.yMax / 2)).toBeLessThan(1.1); noneLeft(dropDesign(q, 'latn-forms').project, p);
  });
  it('Dutch: j after í gets the accent too', async () => {
    const p = await latin(); const q = on(p, 'latn-forms', 'dutch'); const say = await shaper(q); const i = code(p, 'í'); expect(say('íjij', 'nl')).toEqual([i, 'j.nld', 'i', 'j']); expect(say('ÍJ', 'nl')).toEqual([code(p, 'Í'), 'J.nld']); expect(say('íj')).toEqual([i, 'j']);
    const cs = resolveContours(q, named(q, 'j.nld')); expect(cs).toHaveLength(2); const [, from] = resolveContours(p, named(p, i)); expect(exactBounds([cs[1]]).xMax - exactBounds([cs[1]]).xMin).toBe(exactBounds([from]).xMax - exactBounds([from]).xMin); noneLeft(dropDesign(q, 'latn-forms').project, p);
  });
  it('all at once, each in its own language; a rule the person made stays', async () => {
    const p = await latin(); const mine = { kind: 'sub', feature: 'locl', lang: 'ROM', input: [code(p, 'ş')], output: code(p, 'ș') }; const with1 = { ...p, rules: [...p.rules, mine] }; const q = on(with1, 'latn-forms', 'all'); const say = await shaper(q);
    expect(say('fi', 'tr')).toEqual(['f', 'i.trk']); expect(say('ş', 'ro')).toEqual([code(p, 'ș')]); expect(say('ó', 'pl')).toEqual([`${code(p, 'ó')}.plk`]); noneLeft(dropDesign(q, 'latn-forms').project, with1);
  });
});

describe('Arabic', () => {
  const words = '۴۶۷۵مبھهئاٴل';
  const arabic = async () => { const p = await font(words, true); return makeJoiningForms(p).project; };
  it('Urdu, Kashmiri, Sindhi and Kurdish have figures of their own, Persian those of the code', async () => {
    const p = await arabic(); const q = on(p, 'arab-forms', 'all'); const say = await shaper(q); const plain = [...'۴۶۷۵'].map(c => code(p, c)); const of = (s) => plain.map((n, i) => (i < 3 ? `${n}.${s}` : n));
    for (const [l, s] of [['ur', 'urd'], ['ks', 'urd'], ['sd', 'snd'], ['ku', 'kur']]) expect([l, say('۴۶۷۵', l).sort()]).toEqual([l, of(s).sort()]); expect(say('۴۶۷۵', 'fa').sort()).toEqual([...plain].sort()); noneLeft(dropDesign(q, 'arab-forms').project, p);
  });
  it('the Sindhi meem differs alone and at the end of a word, and joins on as ever', async () => {
    const p = await arabic(); const q = on(p, 'arab-forms', 'sindhi'); const say = await shaper(q); const [m, b] = [code(p, 'م'), code(p, 'ب')]; const word = (t, l) => say(t, l).reverse();
    expect(word('م', 'sd')).toEqual([`${m}.snd`]); expect(word('بم', 'sd')).toEqual([`${b}.init`, `${m}.snd.fina`]); expect(word('بمب', 'sd')).toEqual([`${b}.init`, `${m}.medi`, `${b}.fina`]); expect(word('مب', 'sd')).toEqual([`${m}.init`, `${b}.fina`]); expect(word('بم', 'ur')).toEqual([`${b}.init`, `${m}.fina`]);
    expect(say('بم', 'ar', 'ss02').reverse()).toEqual([`${b}.init`, `${m}.snd.fina`]);
  });
  it('the Kurdish heh and the Kyrgyz yeh in all their forms, the high hamza of Jawi', async () => {
    const p = await arabic(); const q = on(p, 'arab-forms', 'all'); const say = await shaper(q); const [h, y, b] = ['ھ', 'ئ', 'ب'].map(c => code(p, c));
    expect(say('بھب', 'ku').reverse()).toEqual([`${b}.init`, `${h}.kur.medi`, `${b}.fina`]); expect(say('بھب', 'ur').reverse()[1]).toBe(`${h}.medi`); expect(say('ئب', 'ky').reverse()[0]).toBe(`${y}.kir.init`); expect(say('ٴ', 'ms')).toEqual([`${code(p, 'ٴ')}.mly`]); expect(say('ٴ', 'kk')).toEqual([code(p, 'ٴ')]);
  });
});

describe('what the letter is used for goes for its local form', () => {
  it('Marathi ल makes its half form and its conjunct as in Hindi', async () => {
    let p = await font('लतक्श', true); const [l, v, t] = ['ल', '्', 'त'].map(c => code(p, c)); p = add(p, 'l.half', [box(0, 0, 90, 600)], { feature: 'half', input: [l, v] }); p = add(p, 'l_l', [box(0, 0, 500, 610)], { feature: 'akhn', input: [l, v, l] }); const bare = (await shaper(p))('ल्तल्ल', 'mr'); expect(bare).toEqual(['l.half', t, 'l_l']);
    const q = on(p, 'deva-forms', 'marathi'); const say = await shaper(q); expect(say('ल', 'mr')).toEqual([`${l}.mar`]); expect(say('ल्तल्ल', 'hi')).toEqual(['l.half', t, 'l_l']); expect(say('ल्तल्ल', 'mr')).toEqual(['l.half', t, 'l_l']);
  });
  it('Serbian: the macedonian ѓ goes with the others, by itself in an italic only', async () => {
    const p = await font('бгѓ'); const say = await shaper(on(p, 'cyrl-forms', 'serbian')); const n = [...'бгѓ'].map(c => code(p, c)); expect(say('бгѓ', 'mk')).toEqual([`${n[0]}.srb`, n[1], n[2]]); expect(say('бгѓ', 'ru', 'ss02')).toEqual(n.map(x => `${x}.srb`));
    const it = await shaper(on({ ...p, post: { ...p.post, italicAngle: -12 } }, 'cyrl-forms', 'serbian')); expect(it('бгѓ', 'mk')).toEqual(n.map(x => `${x}.srb`));
  });
});
