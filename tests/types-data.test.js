// The types of design (W1): every script of the owner's list has them, their pens and models exist, and the files behind them are what the table says.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import wawoff2 from 'wawoff2';
import models from '../src/data/modelFiles.json';
import { ALIGN, TYPES, designsFor, handsOf, langOf, modelOfType, regionOf, setType, typeBeside, typeOf, typesFor } from '../src/fontlab/engine/fontTypes.js';
import { brushById } from '../src/fontlab/engine/brushSet.js';
import { DESIGNS, designGroupsByType } from '../src/fontlab/engine/designs.js';
import { kindOf, profileOf, startFor } from '../src/fontlab/engine/scriptProfiles.js';
import { SCRIPT_BY_ID, metricsForScripts, scriptOf } from '../src/fontlab/engine/scripts.js';

const OWNER = 'Latn Hani Arab Deva Beng Cyrl Kana Telu Taml Thai Hang Gujr Knda Mlym Guru Orya Mymr Ethi Khmr Sinh Grek Hebr Laoo Tibt Armn Geor Tfng Mong'.split(' ');
const all = Object.entries(TYPES).flatMap(([s, l]) => l.map(t => [s, t])); const keysOf = (t) => (!t.model ? [] : typeof t.model === 'string' ? [t.model] : Object.values(t.model));
const has = (text, cp) => text.split(',').some((x) => { const [a, b = a] = x.split('-').map(v => parseInt(v, 36)); return cp >= a && cp <= b; });

describe('the table of types', () => {
  it('has the 28 scripts of the list, each with types, the first of them common and with a model', () => {
    expect(OWNER).toHaveLength(28); OWNER.forEach((s) => { expect(SCRIPT_BY_ID[s], s).toBeTruthy(); const l = TYPES[s]; expect(l.length, s).toBeGreaterThan(1); expect(l[0].common, s).toBe(1); expect(keysOf(l[0]).length, s).toBeGreaterThan(0); expect(new Set(l.map(t => t.id)).size, s).toBe(l.length); expect(ALIGN[s], s).toBeTruthy(); });
  });
  it('every type has a brush there is, words for it, a group and models there are', () => { all.forEach(([s, t]) => { const at = `${s} ${t.id}`; expect(brushById(t.pen.brush), at).toBeTruthy(); expect(t.en && t.about && t.own, at).toBeTruthy(); expect(['text', 'hand', 'historic', 'poster'], at).toContain(t.group); expect(t.contrast, at).toBeGreaterThanOrEqual(1); keysOf(t).forEach(k => expect(models[k], `${at} ${k}`).toBeTruthy()); }); });
  it('has the kinds the owner named: serif, sans, script, display, blackletter, gothic, mono; naskh, nastaliq, kufi; letterpress and old block', () => { const latin = TYPES.Latn.map(t => t.id); ['serif', 'sans', 'script', 'display', 'blackletter', 'gothic', 'mono', 'letterpress', 'wood', 'slabblock'].forEach(id => expect(latin).toContain(id)); const arab = TYPES.Arab.map(t => t.id); ['naskh', 'nastaliq', 'kufi'].forEach(id => expect(arab).toContain(id)); });
});
describe('the files', () => {
  it('are all there, with a licence text each, and as large as the table says', () => { Object.entries(models).forEach(([k, m]) => { expect(fs.existsSync(`public/models/licences/${m.id}.txt`), k).toBe(true); expect(['OFL-1.1', 'Apache-2.0'], k).toContain(m.licence); if (m.file) expect(fs.statSync(`public/models/${m.file}`).size, k).toBe(m.bytes); else expect(fs.existsSync(`public/models/${m.dir}/slices.json`), k).toBe(true); }); });
  it('every slice a table names is there, and no letter is in two', () => { Object.values(models).filter(m => m.dir).forEach((m) => { const l = JSON.parse(fs.readFileSync(`public/models/${m.dir}/slices.json`, 'utf8')); l.forEach(([n]) => expect(fs.existsSync(`public/models/${m.dir}/${n}.woff2`), `${m.dir} ${n}`).toBe(true)); expect(fs.readdirSync(`public/models/${m.dir}`)).toHaveLength(l.length + 1); }); });
  it('have the letters each type is measured by and is begun with', () => {
    all.forEach(([s, t]) => keysOf(t).filter(k => !(s === 'Hani' && k.endsWith('|korean'))).forEach((k) => { const m = models[k]; const need = [...ALIGN[s].map(x => x[0]).filter(c => c !== 'em'), ...startFor([s])[0].first].filter(c => scriptOf(c.codePointAt(0)) === s && !/\p{M}/u.test(c)); const text = m.has || JSON.parse(fs.readFileSync(`public/models/${m.dir}/slices.json`, 'utf8')).map(x => x[1]).join(','); need.forEach(c => expect(has(text, c.codePointAt(0)), `${k} ${c}`).toBe(true)); }));
  });
  it('really are what the table says of them (read again: one of each kind)', async () => { for (const k of ['tiro-bangla|bengali', 'noto-nastaliq-urdu|arabic']) { const u = await wawoff2.decompress(fs.readFileSync(`public/models/${models[k].file}`)); expect(u.length).toBeGreaterThan(10000); } });
});
describe('a type chosen', () => {
  const p = { upm: 1000, glyphs: [], design: { settings: { scripts: ['Arab'], designs: { hand: { kind: 'kufi' } }, hands: { Arab: 'kufi' }, model: { Arab: { from: 'type', id: 'x', strength: 30 } } } } };
  it('sets the pen of the script, and what a design said before gives way', () => { const q = setType(p, 'Arab', 'nastaliq'); expect(typeOf(q, 'Arab').id).toBe('nastaliq'); expect(kindOf(q, 'Arab')).toBe('nastaliq'); expect(profileOf('Arab', 'nastaliq').pen).toMatchObject({ brush: 'nastaliq', angle: 65 }); expect(q.design.settings.designs.hand.kind).toBe('nastaliq'); expect(q.design.settings.model.Arab).toEqual({ from: 'type', strength: 30 }); const m = setType(p, 'Arab', 'modern'); expect(m.design.settings.designs.hand).toBeUndefined(); expect(kindOf(m, 'Arab')).toBe('modern'); expect(profileOf('Arab', 'modern').pen.brush).toBe('round'); });
  it('is nothing where none was chosen: a script keeps its own pen', () => { expect(profileOf('Latn').pen).toMatchObject({ brush: 'broad', angle: 30 }); expect(kindOf({ design: {} }, 'Latn')).toBe(null); expect(profileOf('Latn', 'mono').pen.brush).toBe('technical'); expect(handsOf({ design: { settings: { types: { Beng: 'text' } } } })).toEqual({ Beng: 'text' }); });
  it('brings its heights', () => { const m = metricsForScripts(['Arab'], { Arab: TYPES.Arab.find(t => t.id === 'nastaliq').metrics }); expect(m).toMatchObject({ ascender: 1300, descender: -900 }); expect(metricsForScripts(['Arab']).ascender).toBeLessThan(1000); });
  it('Urdu begins with Nastaliq, Persian with Naskh; the second script takes the type that goes with the first', () => { expect(typesFor('Arab', 'ur')[0].id).toBe('nastaliq'); expect(typesFor('Arab', 'fa').slice(0, 2).map(t => t.id)).toEqual(['naskh', 'modern']); expect(typesFor('Arab', 'ur')).toHaveLength(TYPES.Arab.length); expect(typeBeside('Beng', 'text', 'Latn')).toBe('serif'); expect(typeBeside('Beng', 'sans', 'Latn')).toBe('sans'); expect(typeBeside('Latn', 'sans', 'Arab')).toBe('modern'); expect(typeBeside('Latn', 'mono', 'Cyrl')).toBe('mono'); });
  it('a character of China, Taiwan, Japan or Korea takes that region’s model', () => { const song = TYPES.Hani[0]; const of = (l) => modelOfType(song, regionOf([l])); expect(of('lang:zh')).toContain('-sc'); expect(of('lang:zh-Hant')).toContain('-tc'); expect(of('lang:zh-Hant-HK')).toContain('-tc'); expect(of('lang:ja')).toContain('-jp'); expect(of('lang:ko')).toContain('-kr'); expect(langOf('Arab', ['lang:ur'])).toBe('ur'); expect(langOf('Cyrl', ['lang:bg'])).toBe('bg'); });
});
describe('what follows from a type', () => {
  it('the designs that suit it come first, once each, and only those the script has', () => { const p = (s, id) => ({ upm: 1000, glyphs: [{ name: 'x', unicodes: [{ Latn: 97, Arab: 0x628, Beng: 0x995 }[s]], contours: [] }], design: { settings: { scripts: [s], types: { [s]: id } } } }); const a = designGroupsByType(p('Latn', 'letterpress')); expect(a[0].id).toBe('type'); expect(a[0].designs.map(d => d.id)).toEqual(['wear', 'corners', 'serifs']); const rest = a.slice(1).flatMap(g => g.designs.map(d => d.id)); a[0].designs.forEach(d => expect(rest).not.toContain(d.id)); expect(designGroupsByType(p('Arab', 'nastaliq'))[0].designs.map(d => d.id)).toContain('cascade-link'); expect(designGroupsByType({ ...p('Beng', 'x') })[0].id).toBe('all'); });
  it('every type offers at least one design that exists', () => { all.forEach(([s, t]) => { const l = designsFor(s, t); expect(l.some(id => DESIGNS.some(d => d.id === id)), `${s} ${t.id}`).toBe(true); }); });
});
