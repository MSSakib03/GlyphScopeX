// What the New font page offers for scripts of many languages: presets that take in the smaller languages, letters without a code in an alphabet
// of one's own, and the shapes a chosen language has of its own; and what of it stands in the font that is made.
import { beforeAll, describe, expect, it } from 'vitest';
import { LANGUAGES, languagesOf, targetSet } from '../src/studio/glyphSets.js';
import { PRESETS } from '../src/studio/typePictures.js';
import { lettersOf, ownWays, presetsOf, toggleAll, toggleSets, underMore, waysText } from '../src/studio/scriptList.js';
import { charsFor, startFont } from '../src/studio/startFont.js';
import { METRIC_PRESETS } from '../src/fontlab/engine/newFont.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { compileProject, resolveContours } from '../src/fontlab/engine/project.js';
import { setOutline } from '../src/fontlab/engine/edits.js';
import { exactBounds } from '../src/fontlab/engine/outline.js';
import { followBuilt } from '../src/fontlab/engine/families.js';
import { formsWanted } from '../src/fontlab/engine/localForms.js';
import { dropDesign, useDesign } from '../src/fontlab/engine/designs.js';
import { getHarfBuzz, layoutLine } from '../src/utils/hb.js';

beforeAll(() => loadPathOps());
const box = (x0, y0, x1, y1) => ({ contours: [[[x0, y0], [x0, y1], [x1, y1], [x1, y0]].map(([x, y]) => ({ x, y, on: true }))] });
const at = (p, ch) => p.glyphs.findIndex(g => !g.removed && g.unicodes.includes(ch.codePointAt(0))); const named = (p, n) => p.glyphs.find(g => !g.removed && g.name === n);
const shaper = async (p) => { const hb = await getHarfBuzz(); const bytes = compileProject(p); return (text, o) => layoutLine(hb, bytes.buffer || bytes, text, { fontSize: 1000, ...o }).glyphs.map(g => p.glyphs[g.id]?.name); };
const presets = (s) => PRESETS[s].slice(1).flatMap(([x]) => x).filter(x => x.startsWith('reach:'));

describe('presets', () => {
  it('each holds every language it names, all of them of its script, and adds letters to the basic set', () => {
    for (const s of ['Arab', 'Latn', 'Cyrl']) for (const id of presets(s)) {
      const codes = languagesOf(id); expect(codes.length, id).toBeGreaterThan(1); const has = new Set(targetSet(id).cps);
      codes.forEach((c) => { expect(targetSet(`lang:${c}`)?.script, `${id} ${c}`).toBe(s); expect(targetSet(`lang:${c}`).cps.filter(cp => !has.has(cp)), c).toEqual([]); });
      expect(lettersOf([PRESETS[s][0][0], id], s).more, id).toBeGreaterThan(0);
    }
  });
  it('the Americas and the Pacific have letters that no other preset has; Shahmukhi and Saraiki are in with Urdu', () => {
    const others = new Set(PRESETS.Latn.flatMap(([x]) => x).filter(x => x !== 'reach:americas').flatMap(x => targetSet(x).cps)); expect(targetSet('reach:americas').cps.filter(cp => !others.has(cp)).length).toBeGreaterThan(8);
    ['ݨ', 'ࣇ', 'ٻ', 'ݙ'].forEach(c => expect(targetSet('reach:urdu').cps).toContain(c.codePointAt(0)));
  });
  it('what stands under More is counted on it, also when All was pressed and one is taken out', () => {
    let p = toggleSets(['lang:ar'], 'Arab', ['lang:ps']); expect(underMore(p, 'Arab')).toBe(0); p = toggleSets(p, 'Arab', ['reach:jawi']); p = toggleSets(p, 'Arab', ['lang:ota']); expect(underMore(p, 'Arab', 'ࢠ')).toBe(3);
    const all = toggleAll(['lang:ar'], 'Arab'); expect(underMore(all, 'Arab')).toBe(0); const less = toggleSets(all, 'Arab', ['reach:jawi']); expect(presetsOf(less, 'Arab').rows.filter(r => !r.on).map(r => r.name)).toEqual(['Malay (Jawi)']);
    expect(languagesOf('every:Arab')).toHaveLength(LANGUAGES.filter(l => l.script === 'Arab').length);
  });
});

describe('an alphabet of one’s own with letters that have no code', () => {
  it('they are counted as letters put together, for their own script', () => {
    const plain = lettersOf(['lang:en'], 'Latn'); const own = lettersOf(['lang:en'], 'Latn', 'ɛ̃ m̀ ọ́ e\u0301'); expect([own.more - plain.more, own.built - plain.built]).toEqual([6, 5]); // (ɛ̃ m̀ ọ́; ɛ, ọ and é, that have codes)
    expect(lettersOf(['lang:ru'], 'Cyrl', 'ɛ̃').more).toBe(0);
  });
  it('the font has them empty with their rule, and they fill in when the parts are drawn', async () => {
    const extra = 'ɛɛ̃ m̀ i̋ e\u0301'; const cps = charsFor({ picks: ['lang:en'], extra }); expect(cps).toEqual(expect.arrayContaining([0x25B, 0x303, 0xE9, 0x131])); expect(cps).not.toContain(0x301);
    const { project: p, notes } = await startFont({ picks: ['lang:en'], extra, metrics: METRIC_PRESETS.latin }); expect(notes.join()).toContain('3 letters without a code, with their rules');
    const it = named(p, `${p.glyphs[at(p, 'ɛ')].name}_${p.glyphs[at(p, '\u0303')].name}`); expect(it).toBeTruthy(); const gid = p.glyphs.indexOf(it); expect(resolveContours(p, gid)).toEqual([]);
    let q = setOutline(p, at(p, 'ɛ'), box(50, 0, 450, 500)); q = followBuilt(p, q); const r = followBuilt(q, setOutline(q, at(q, '\u0303'), box(-200, 560, -50, 640)));
    const b = exactBounds(resolveContours(r, gid)); expect(b.yMax).toBeGreaterThan(540); expect(b.xMin).toBe(50); expect((await shaper(r))('ɛ̃')).toEqual([it.name]);
  }, 30000);
});

describe('letters that a language writes its own way', () => {
  const ways = (picks, s, drawn) => ownWays(picks, s, charsFor({ picks }), drawn);
  it('are said for the languages chosen, by a preset too, and not where nothing would change', () => {
    expect(ways(['lang:ar'], 'Arab')).toEqual([]); expect(ways(['lang:ar', 'lang:fa'], 'Arab')).toEqual([]); expect(waysText(ways(['lang:ar', 'reach:urdu'], 'Arab'))).toEqual({ who: ['Urdu'], letters: '۴ ۶ ۷' });
    expect(ways(['lang:ar', 'lang:sd', 'reach:kurdish'], 'Arab').map(x => x.id)).toEqual(['sindhi', 'kurdish']); expect(waysText(ways(['lang:ru', 'reach:slavic'], 'Cyrl')).who).toEqual(['Bulgarian', 'Serbian', 'Macedonian']);
    expect(ways(['lang:en', 'lang:tr'], 'Latn')).toEqual([]); expect(ways(['lang:en', 'lang:ro'], 'Latn')).toEqual([]); // (no fi and no small capitals yet; ș is there itself)
    expect(ways(['lang:en', 'lang:pl', 'lang:ca'], 'Latn').map(x => [x.id, !!x.later])).toEqual([['polish', false], ['catalan', true]]); expect(ways(['lang:en', 'lang:ca'], 'Latn', true)[0].later).toBeUndefined();
    expect(formsWanted(['tr'], new Set([0x69]), { ligatures: true })).toHaveLength(1);
  });
  it('are made only when asked for; one that is not drawn yet shows the usual letter and no gap', async () => {
    const picks = ['lang:ar', 'lang:ur', 'lang:sd']; const o = { picks, metrics: METRIC_PRESETS.latin }; const { project: bare } = await startFont(o); expect(bare.glyphs.some(g => /\.(urd|snd)/.test(g.name))).toBe(false);
    const { project: p, notes } = await startFont({ ...o, localForms: ['urdu', 'sindhi'] }); expect(notes.join()).toMatch(/\d+ forms for single languages/); expect(p.design.settings.designs['arab-forms']).toEqual({ which: 'urdu+sindhi' }); const four = at(p, '۴'); const own = named(p, `${p.glyphs[four].name}.urd`); expect(own.components.map(c => c.glyph)).toEqual([four]);
    const q = setOutline(p, four, box(50, 0, 450, 500)); expect(exactBounds(resolveContours(q, q.glyphs.indexOf(own))).xMax).toBe(450); const say = await shaper(q); expect(say('۴', { language: 'ur', script: 'Arab', dir: 'rtl' })).toEqual([own.name]); expect(say('۴', { language: 'fa', script: 'Arab', dir: 'rtl' })).toEqual([q.glyphs[four].name]);
    expect(dropDesign(q, 'arab-forms').project.glyphs.some(g => !g.removed && /\.(urd|snd)/.test(g.name))).toBe(false);
  }, 60000);
  it('Catalan and Dutch forms of letters that are not drawn leave no empty glyph and no rule', async () => {
    const { project: p } = await startFont({ picks: ['lang:en', 'lang:ca', 'lang:nl'], metrics: METRIC_PRESETS.latin }); const q = useDesign(p, 'latn-forms', { which: 'catalan+dutch' }).project; expect(q.glyphs.length).toBe(p.glyphs.length); expect(q.rules).toEqual(p.rules);
  }, 30000);
});
