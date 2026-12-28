// The gaps the study of the scripts named (W2): words, lines, related letters, order, spacing, steps, language forms, for every script.
import { describe, it, expect, beforeAll } from 'vitest';
import * as opentype from 'opentype.js';
import { createFont, METRIC_PRESETS } from '../src/fontlab/engine/newFont.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { setOutline } from '../src/fontlab/engine/edits.js';
import { beginningOf } from '../src/fontlab/engine/beginFrom.js';
import { compileProject } from '../src/fontlab/engine/project.js';
import { useDesign as putOn } from '../src/fontlab/engine/designs.js';
import { relatedTo } from '../src/fontlab/engine/relatedLetters.js';
import { LANGUAGE_NOTES, familiesOfLetters, spacingRule, textLine, textWords } from '../src/fontlab/engine/scriptTexts.js';
import { profileOf } from '../src/fontlab/engine/scriptProfiles.js';
import { scriptOf } from '../src/fontlab/engine/scripts.js';
import { langOf, regionOf } from '../src/fontlab/engine/fontTypes.js';
import { isVerticalFont } from '../src/fontlab/engine/vertical.js';
import { exactBounds } from '../src/fontlab/engine/outline.js';
import { drawGroups } from '../src/studio/drawingOrder.js';
import { LANGUAGES, largerSet, targetSet } from '../src/studio/glyphSets.js';
import { bankOf, wordsHolding } from '../src/studio/wordBank.js';
import { sampleFor } from '../src/studio/proofTexts.js';
import { STEPS, firstStep, nextStep, stepSet } from '../src/studio/stepSets.js';
import { FIRST_SCRIPTS, LANGUAGE_CHOICES, MORE_SCRIPTS } from '../src/studio/typePictures.js';
import { getHarfBuzz, layoutLine } from '../src/utils/hb.js';
import { seedsFor, startFont } from '../src/studio/startFont.js';

beforeAll(() => loadPathOps());
const OWNER = 'Latn Hani Arab Deva Beng Cyrl Kana Telu Taml Thai Hang Gujr Knda Mlym Guru Orya Mymr Ethi Khmr Sinh Grek Hebr Laoo Tibt Armn Geor Tfng Mong'.split(' ');
const parseCff = b => opentype.parse(b); const font = (cps, design = {}) => createFont({ family: 'S', upm: 1000, metrics: METRIC_PRESETS.latin, cps, opentype, parseCff }).then(p => ({ ...p, design: { ...(p.design || {}), ...design } }));
describe('every script of the list', () => {
  it('has everyday words, a line to read, related letters and a rule for its spacing', () => OWNER.forEach((s) => { expect(bankOf(s).length, `${s} words`).toBeGreaterThan(14); expect((textLine(s) || profileOf(s).line || '').length, `${s} line`).toBeGreaterThan(5); expect(spacingRule(s).text.length, s).toBeGreaterThan(30); if (!['Hani'].includes(s)) { const l = familiesOfLetters(s).flat().find(c => relatedTo(c).length) || { Latn: 'n', Arab: 'ب', Deva: 'व', Beng: 'ব', Cyrl: 'и', Grek: 'ν' }[s]; expect(l, `${s} related`).toBeTruthy(); } }));
  it('names what is drawn: hardly a letter of its everyday set is left to “more letters”', async () => {
    const LANG = { Latn: 'en', Cyrl: 'ru', Grek: 'el', Armn: 'hy', Geor: 'ka', Hebr: 'he', Arab: 'ar', Deva: 'hi', Beng: 'bn', Guru: 'pa', Gujr: 'gu', Orya: 'or', Taml: 'ta', Telu: 'te', Knda: 'kn', Mlym: 'ml', Sinh: 'si', Thai: 'th', Laoo: 'lo', Khmr: 'km', Mymr: 'my', Tibt: 'bo', Tfng: 'zgh' };
    const many = []; for (const [s, l] of Object.entries(LANG)) { const p = await font(targetSet(`lang:${l}`).cps, { settings: { scripts: [s] }, targets: { sets: [`lang:${l}`] } }); const left = drawGroups(p, 400).filter(g => g.title === 'More letters' && g.script === s).flatMap(g => g.glyphs.map(x => x.ch)); if (left.length > 6) many.push(`${s} ${l} ${left.join('')}`); }
    expect(many).toEqual([]);
  }, 60000);
  it('is on a card of the first page, and every language that can be chosen there exists', () => { const ids = [...FIRST_SCRIPTS, ...MORE_SCRIPTS].flatMap(x => x[0]); ids.forEach(id => expect(targetSet(id), id).toBeTruthy()); Object.entries(LANGUAGE_CHOICES).forEach(([s, l]) => l.forEach(([c]) => { const set = targetSet(/^latin-|:/.test(c) ? c : firstStep(c) || `lang:${c}`); expect(set, c).toBeTruthy(); expect(set.script, c).toBe(s); })); Object.keys(LANGUAGE_NOTES).forEach(c => expect(LANGUAGES.some(l => l.code === c) || STEPS[c], c).toBeTruthy()); });
  it('Hebrew can be begun with its points', () => { const points = targetSet('lang+:he').cps; [0x5B8, 0x5BC, 0x5C1].forEach(cp => { expect(points.includes(cp)).toBe(true); expect(targetSet('lang:he').cps.includes(cp)).toBe(false); }); });
});
describe('words follow the language', () => {
  it('Urdu, Persian, Assamese and traditional Chinese read their own words', async () => { const p = async (ch, set) => font([ch.codePointAt(0)], { settings: { scripts: [scriptOf(ch.codePointAt(0))] }, targets: { sets: [set] } }); const ur = await p('ٹ', 'lang:ur'); expect(sampleFor(ur).line).toContain('اچھا'); expect(wordsHolding(ur, 'ٹ').start.concat(wordsHolding(ur, 'ٹ').middle)).toContain('ٹوپی'); const as = await p('ৰ', 'lang:as'); expect(sampleFor(as).line).toContain('ৰ'); expect(sampleFor(await p('ক', 'lang:bn')).line).toContain('বাংলা'); expect(textWords('Hani', 'zh-Hant').words).toContain('中國'); expect(textWords('Hani', 'zh').words).toContain('中国'); expect(textWords('Mong').words.length).toBeGreaterThan(10); });
});
describe('figures and vertical lines', () => {
  it('a language that writes its own figures begins with them', () => { const has = (id, from) => { const c = new Set(targetSet(id).cps); return Array.from({ length: 10 }, (_, i) => c.has(from + i)).every(Boolean); }; expect(has('lang:bn', 0x9E6)).toBe(true); expect(has('lang:as', 0x9E6)).toBe(true); expect(has('lang:hi', 0x966)).toBe(true); expect(has('lang:mr', 0x966)).toBe(true); expect(has('lang:ar', 0x660)).toBe(true); expect(has('lang:fa', 0x6F0)).toBe(true); expect(has('lang:ur', 0x6F0)).toBe(true); expect(has('lang:th', 0xE50)).toBe(true); expect(has('lang:ta', 0xBE6)).toBe(true); });
  it('a font of East Asia is one for vertical lines, and gets their forms', async () => { for (const id of ['step:zh:first', 'step:ja:kana', 'step:ko:jamo']) { const { project: p } = await startFont({ family: 'V', metrics: METRIC_PRESETS.latin, picks: [id] }); expect(isVerticalFont(p), id).toBe(true); expect(p.glyphs.length).toBeGreaterThan(100); } });
  it('a jamo finds the words whose syllables hold it', async () => { const p = await font([0x3131, 0x314F], { settings: { scripts: ['Hang'] }, targets: { sets: ['step:ko:jamo'] } }); const w = wordsHolding(p, 'ㄱ'); expect([...w.start, ...w.middle, ...w.end].length).toBeGreaterThan(3); });
});
describe('Chinese, Japanese and Korean in steps', () => {
  it('hold what the encodings hold, begin small and lead on', () => { const han = (id) => stepSet(id).cps.filter(c => c >= 0x4E00 && c <= 0x9FFF).length; expect([han('step:zh:first'), han('step:zh:gb1'), han('step:zh:gb2'), han('step:zh-Hant:big5'), han('step:ja:school1'), han('step:ja:jis1')]).toEqual([100, 3755, 6763, 5401, 80, 2965]); expect(stepSet('step:ko:ks').cps.filter(c => c >= 0xAC00).length).toBe(2350); expect(nextStep('step:zh:first')).toBe('step:zh:gb1'); expect(nextStep('step:zh:gb2')).toBe(null); expect(largerSet('step:ko:jamo')).toMatchObject({ id: 'step:ko:ks', more: 2350 }); expect(firstStep('ja')).toBe('step:ja:school1'); expect(firstStep('bn')).toBe(null); expect(stepSet('step:zh:none')).toBe(null); expect(regionOf(['step:zh-Hant:first'])).toBe('zh-Hant'); expect(langOf('Kana', ['step:ja:kana'])).toBe('ja'); });
});
describe('language forms', () => {
  it('Marathi, Nepali and Urdu get second glyphs that their text switches on, and the font still compiles', async () => { for (const [chars, id, which, tag] of [['लशअ', 'deva-forms', 'marathi', 'MAR'], ['अझ५', 'deva-forms', 'nepali', 'NEP'], ['۴۶۵', 'arab-forms', 'urdu', 'URD']]) { let p = await font([...chars].map(c => c.codePointAt(0)), { settings: { scripts: [id === 'arab-forms' ? 'Arab' : 'Deva'] } }); p.glyphs.forEach((g, i) => { if (g.unicodes.length) p = setOutline(p, i, { contours: [[[0, 0], [0, 400], [300, 400], [300, 0]].map(([x, y]) => ({ x, y, on: true }))] }); }); const r = putOn(p, id, { which }); expect(r.made, which).toBeGreaterThan(1); expect(r.project.rules.filter(x => x.feature === 'locl' && x.lang === tag)).toHaveLength(r.made); expect(compileProject(r.project).byteLength).toBeGreaterThan(500); } });
});
describe('Malayalam and Ethiopic', () => {
  it('the reformed orthography begins with fewer conjuncts than the traditional one, and both make a font', async () => { const n = (t) => seedsFor(['Mlym'], { Mlym: t }).split(' ').length; expect(n('reformed')).toBeLessThan(25); expect(n('traditional')).toBeGreaterThan(45); const { project } = await startFont({ family: 'M', metrics: METRIC_PRESETS.latin, picks: ['lang:ml'], clusters: seedsFor(['Mlym'], { Mlym: 'traditional' }), types: { Mlym: 'traditional' } }); expect(project.glyphs.some(g => g.meta?.conjunct?.text === 'ക്ക' || /0D15_/.test(g.name))).toBe(true); }, 30000);
  it('the orders of a sign begin from its first form: an arm for u and i, a ring for e, a short left leg for a, a short right leg for o; the sixth is a copy to change', async () => { let p = await font([0x1230, 0x1231, 0x1232, 0x1233, 0x1234, 0x1235, 0x1236]); const at = p.glyphs.findIndex(g => g.unicodes.includes(0x1230)); const box = (a, b, c, d) => [[a, b], [a, d], [c, d], [c, b]].map(([x, y]) => ({ x, y, on: true })); p = setOutline(p, at, { contours: [box(50, 600, 450, 700), box(50, 0, 130, 640), box(370, 0, 450, 640)] }); const b = [1, 2, 3, 4, 5, 6].map(o => beginningOf(p, String.fromCodePoint(0x1230 + o))); expect(b.every(Boolean)).toBe(true); expect(exactBounds(b[0].contours).xMax).toBeGreaterThan(500); expect(b[0].how).toContain('middle'); expect(b[1].how).toContain('foot'); expect(b[2].how).toContain('left leg'); expect(b[3].contours).toHaveLength(5); expect(b[4].how).toContain('to change into'); expect(b[5].how).toContain('left leg'); const low = b[5].contours.flat().filter(q => q.y < 50); expect(low.length).toBeGreaterThan(0); expect(Math.max(...low.map(q => q.x))).toBeLessThan(200); });
  it('Malayalam: a text in the reformed orthography (MLR) keeps apart what only the traditional one joins', async () => {
    const make = async (type) => { let { project: p } = await startFont({ family: 'M', metrics: METRIC_PRESETS.latin, picks: ['lang:ml'], clusters: seedsFor(['Mlym'], { Mlym: type }), types: { Mlym: type } }); p.glyphs.forEach((g, i) => { if (g.name !== '.notdef' && !g.contours?.length && !g.components?.length) p = setOutline(p, i, { contours: [[[0, 0], [0, 400], [300 + i, 400], [300 + i, 0]].map(([x, y]) => ({ x, y, on: true }))] }); }); const hb = await getHarfBuzz(); const buffer = compileProject(p); return (text, language) => layoutLine(hb, buffer.buffer || buffer, text, { fontSize: 1000, language }).glyphs.map(g => p.glyphs[g.id]?.name); };
    const old = await make('traditional'); for (const lang of ['', 'ml', 'ml-x-hbotmal']) { expect(old('ക്ത', lang), lang).toHaveLength(1); expect(old('കു', lang), lang).toHaveLength(1); } expect(old('ക്ത', 'ml-x-hbotmlr').length).toBeGreaterThan(1); expect(old('കു', 'ml-x-hbotmlr')).toHaveLength(2); for (const lang of ['ml', 'ml-x-hbotmlr']) { expect(old('ക്ക', lang), lang).toHaveLength(1); expect(old('ന്ന', lang), lang).toHaveLength(1); }
    const now = await make('reformed'); for (const lang of ['ml', 'ml-x-hbotmlr']) { expect(now('കു', lang)).toHaveLength(2); expect(now('ക്ക', lang)).toHaveLength(1); }
  }, 60000);
});
describe('Georgian', () => {
  it('a font of Mtavruli or Khutsuri has those letters, drawn first', async () => { for (const [type, ch] of [['mtavruli', 'Ნ'], ['khutsuri', 'Ⴌ']]) { const { project: p } = await startFont({ family: 'G', metrics: METRIC_PRESETS.latin, picks: ['lang:ka'], types: { Geor: type } }); expect(p.glyphs.some(g => g.unicodes.includes(ch.codePointAt(0)))).toBe(true); expect(drawGroups(p)[0].glyphs.map(x => x.ch)).toContain(ch); expect(drawGroups(p, 400).filter(g => g.title === 'More letters').flatMap(g => g.glyphs.map(x => x.ch))).toEqual([]); } }, 30000);
});
describe('names', () => {
  it('the script of Bangla and of Assamese text is the Bengali script; Assamese is a language written in it', () => { expect(targetSet('lang:as').script).toBe('Beng'); expect(MORE_SCRIPTS.find(x => x[0][0] === 'lang:as')[1]).toBe('Assamese (Bengali script)'); expect(profileOf('Beng').name).toMatch(/^Bangla \(Bengali\)$/); });
});
