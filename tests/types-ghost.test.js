// The pale letter: what text calls up a form without a character, where it comes from, and what is said when it is not the type itself.
import { describe, it, expect, beforeAll } from 'vitest';
import * as opentype from 'opentype.js';
import files from '../src/data/modelFiles.json';
import { createFont, METRIC_PRESETS } from '../src/fontlab/engine/newFont.js';
import { makeJoiningForms } from '../src/fontlab/engine/joining.js';
import { makeClusterForms } from '../src/fontlab/engine/conjuncts.js';
import { setSource, sourceOf } from '../src/fontlab/engine/source.js';
import { ghostSource, ghostText, modelChoice, paleOf } from '../src/studio/ghost.js';
import { FIRST_MODELS, lackedBy, modelState, setModelFiles } from '../src/fontlab/models.js';

beforeAll(() => setModelFiles(files));
const font = (chars, settings = {}, sets = []) => createFont({ family: 'G', upm: 1000, metrics: METRIC_PRESETS.latin, cps: [...chars].map(c => c.codePointAt(0)), opentype, parseCff: b => opentype.parse(b) }).then(p => setSource(p, { targets: { sets }, settings: { ...(sourceOf(p).settings || {}), ...settings } }));
const named = (p, n) => p.glyphs.find(g => g.name === n); const Z = '\u200D';
describe('the text behind a glyph', () => {
  it('joined forms are called up by joiners, half, below and reph forms by their letters', async () => {
    const a = makeJoiningForms(await font('بس')).project; expect(ghostText(a, named(a, 'uni0628'))).toBe('ب'); expect(ghostText(a, named(a, 'uni0628.init'))).toBe(`ب${Z}`); expect(ghostText(a, named(a, 'uni0628.medi'))).toBe(`${Z}ب${Z}`); expect(ghostText(a, named(a, 'uni0628.fina'))).toBe(`${Z}ب`);
    const b = makeClusterForms(await font('কর্যন'), 'Beng', { essential: false }).project; const v = '\u09CD'; const n = b.glyphs.map(g => g.name); const half = n.find(x => /\.half$/.test(x)); if (half) expect(ghostText(b, named(b, half))).toMatch(new RegExp(`${v}${Z}$`)); const reph = named(b, 'uni09B0.reph'); expect(ghostText(b, reph)).toBe(`র${v}\u25CC`); const below = n.find(x => /\.below$/.test(x)); if (below) expect(ghostText(b, named(b, below))).toMatch(/^\u25CC/);
  });
  it('a form of a conjunct has the joining sign in it, and a vowel sign with a reph its r', async () => { const p = await font('कषी'); const g = (name) => ghostText(p, { name, unicodes: [] }); expect(g('uni0915_uni0937.half')).toBe('क्ष्\u200D'); expect(g('uni0940.reph')).toBe('र्\u25CCी'); expect(g('uni0915_uni0937')).toBe('क्ष'); expect(g('uni0940.high')).toBe('ी'); });
  it('a glyph nobody can name shows nothing; a space and a private sign neither', async () => { const p = await font('a'); expect(ghostText(p, { name: 'swash.long', unicodes: [] })).toBe(''); expect(ghostText(p, { name: 'x', unicodes: [32] })).toBe(''); expect(ghostText(p, { name: 'x', unicodes: [0xE001] })).toBe(''); expect(ghostText(p, { name: 'a.ss01', unicodes: [] })).toBe('a'); });
});
describe('where it comes from', () => {
  it('the model of the type; the first type when none was chosen', async () => { const p = await font('ক', { types: { Beng: 'text' } }); expect(ghostSource(p, 'Beng')).toMatchObject({ kind: 'model', key: 'tiro-bangla|bengali' }); expect(ghostSource(await font('ক'), 'Beng').key).toBe('hind-siliguri|bengali'); expect(modelChoice(p, 'Beng')).toEqual({ from: 'type', strength: 15 }); });
  it('a type without an open font takes the device’s font and says so; Tibetan Ume, whose shapes no font there has, shows nothing', async () => { const t = async (s, id) => ghostSource(await font('a', { types: { [s]: id } }), s); for (const [s, id] of [['Arab', 'thuluth'], ['Beng', 'hand'], ['Beng', 'puthi'], ['Khmr', 'slanted'], ['Hani', 'li']]) expect(await t(s, id), id).toMatchObject({ kind: 'system', lacks: true }); expect(await t('Tibt', 'petsuk')).toMatchObject({ kind: 'none', lacks: true }); });
  it('kanji of a Japanese font are of its kana’s type', async () => { const p = await font('永', { types: { Kana: 'gothic' } }, ['lang:ja']); expect(ghostSource(p, 'Hani').key).toBe('noto-sans-jp|japanese'); });
  it('nothing, one’s own font and the device’s font are kept as choices', async () => { const w = async (m) => ghostSource(await font('ক', { model: { Beng: m } }), 'Beng'); expect((await w({ from: 'none' })).kind).toBe('none'); expect(await w({ from: 'own', id: 'own/abc', name: 'Mine' })).toMatchObject({ kind: 'own', name: 'Mine' }); expect((await w({ from: 'system' })).kind).toBe('system'); });
  it('a letter the model lacks is known before anything is fetched', () => { expect(modelState('unifrakturmaguntia|latin', 'Ş')).toBe('lacks'); expect(modelState('source-sans-3|latin', 'S')).toBe('asleep'); });
  it('accents of Turkish, Polish and Vietnamese lie in files of their own, asked for only when a letter needs them', () => {
    const k = 'source-sans-3|latin'; expect(files[k].more.map(m => m.file)).toEqual(['source-sans-3-latin-ext-400-normal.woff2', 'source-sans-3-vietnamese-400-normal.woff2']); for (const c of 'ğşıİłąếờ') { expect(modelState(k, c), c).toBe('asleep'); expect(lackedBy(k, c), c).toBe(''); }
    expect(lackedBy('bebas-neue|latin', 'Việt Łódź')).toBe('ệ'); expect(lackedBy('monoton|latin', 'Ağaç')).toBe('ğ'); expect(FIRST_MODELS.some(x => /ext|vietnamese/.test(x))).toBe(false);
  });
  it('a Latin letter the model lacks comes from the device’s font, and that is said', async () => { const p = await font('ğ', { types: { Latn: 'blackletter' } }, ['lang:tr']); const q = paleOf(p, p.glyphs.at(-1)); expect(q).toMatchObject({ state: 'ready', text: 'ğ', model: null }); expect(q.say).toMatch(/has no ğ: this letter comes from your device’s font/); });
  it('never waits silently: without a font it says that it is coming', async () => { const p = await font('ক', { types: { Beng: 'text' } }); expect(paleOf(p, p.glyphs.at(-1))?.state).toBe('coming'); });
});
