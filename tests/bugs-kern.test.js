import { describe, it, expect } from 'vitest';
import * as opentype from 'opentype.js';
import { makeTestFontBuffer } from './fixture.js';
import { createFont } from '../src/fontlab/engine/newFont.js';
import { openProject, compileProject, glyphBounds } from '../src/fontlab/engine/project.js';
import { addGlyph, clearGlyphs, setSpacing } from '../src/fontlab/engine/edits.js';
import { setSource, setMeta } from '../src/fontlab/engine/source.js';
import { projectToFea, parseFea, applyFea } from '../src/fontlab/engine/fea.js';
import { buildRuleTables, decodeSourceData, decodeRules } from '../src/fontlab/engine/rules.js';
import { setKern, kernFor, glyphNamesIn, dropKernGroup } from '../src/fontlab/engine/kerning.js';
import { autoKernValues, applyAutoKern } from '../src/fontlab/engine/autoKern.js';
import { groupAccented } from '../src/fontlab/engine/kernGroups.js';
import { autoSides } from '../src/fontlab/engine/autoSides.js';
import { getHarfBuzz } from '../src/utils/hb.js';

const CPS = [...'abcdefghijklmnopqrstuvwxyzABCVT '].map(c => c.codePointAt(0));
const box = (x1, y1, x2, y2) => [{ x: x1, y: y1, on: true }, { x: x1, y: y2, on: true }, { x: x2, y: y2, on: true }, { x: x2, y: y1, on: true }];
const open = (buf) => openProject(buf, { parseCff: (b) => opentype.parse(b) });
/** A drawn font whose letters are named as themselves. */
const font = async (cps = CPS) => {
  const p = await createFont({ family: 'T', metrics: { ascender: 800, descender: -200, lineGap: 0, xHeight: 500, capHeight: 700 }, cps, opentype });
  return { ...p, glyphs: p.glyphs.map((g) => { const cp = g.unicodes[0]; const mark = cp >= 0x300 && cp < 0x370; return !cp ? g : { ...g, name: cp < 0x80 && cp > 32 ? String.fromCodePoint(cp) : g.name, advance: mark ? 0 : 500, contours: cp === 32 ? [] : [mark ? box(-200, 600, -100, 700) : box(50, 0, 450, 500)] }; }) };
};
const shape = async (p, text, { features = '', language = '' } = {}) => {
  const hb = await getHarfBuzz(); const buf = new hb.Buffer(); buf.addText(text); if (language) buf.setLanguage(language); buf.guessSegmentProperties();
  hb.shape(new hb.Font(new hb.Face(new hb.Blob(compileProject(p)))), buf, features ? features.split(' ').map(f => hb.Feature.fromString(f)) : undefined);
  return { names: buf.getGlyphInfos().map(x => p.glyphs[x.codepoint].name).join(' '), width: buf.getGlyphPositions().reduce((s, x) => s + x.xAdvance, 0) };
};
const names = async (...a) => (await shape(...a)).names;
const width = async (...a) => (await shape(...a)).width;
const sub = (feature, input, output, more) => ({ kind: 'sub', feature, input: input.split(' '), output, ...more });

describe('the order rules act in', () => {
  it('runs ccmp before calt, and small capitals before ligatures', async () => {
    const p = await font();
    expect(await names({ ...p, rules: [{ kind: 'ctx', feature: 'calt', backtrack: [['b']], input: [['x']], lookahead: [], output: 'c' }, sub('ccmp', 'a', 'b')] }, 'ax')).toBe('b c');
    expect(await names({ ...p, rules: [sub('liga', 'f i', 'z'), sub('smcp', 'f', 'B')] }, 'fi', { features: 'smcp' })).toBe('B i');
  });

  it('keeps the written order within a feature', async () => {
    const p = await font();
    expect(await names({ ...p, rules: [sub('liga', 'a', 'b'), sub('liga', 'b x', 'c')] }, 'ax')).toBe('c');
    expect(await names({ ...p, rules: [sub('liga', 'b x', 'c'), sub('liga', 'c', 'd')] }, 'bx')).toBe('d');
    // a ligature of a glyph that a rule before it replaces would never act: it goes first, as it always did
    expect(await names({ ...p, rules: [sub('liga', 'a', 'b'), sub('liga', 'a x', 'c')] }, 'axa')).toBe('c b');
  });

  it('shares lookups between rules that have nothing to do with each other', async () => {
    const p = await font();
    const rules = [...'abcdefghij'].flatMap((c, i) => [sub('liga', `${c} ${c}`, 'z'), sub('liga', [...'klmnopqrst'][i], 'y')]);
    const { GSUB } = buildRuleTables({ ...p, rules });
    const v = new DataView(GSUB.buffer, GSUB.byteOffset); expect(v.getUint16(v.getUint16(8))).toBe(2);
  });
});

describe('rules for one language', () => {
  it('act in that language only', async () => {
    const p = await font(); const q = { ...p, rules: [sub('locl', 'i', 'j', { lang: 'TRK' }), sub('liga', 'f i', 'z')] };
    expect(await names(q, 'ibi', { language: 'tr' })).toBe('j b j');
    expect(await names(q, 'ibi', { language: 'en' })).toBe('i b i');
    expect(await names(q, 'fifa', { language: 'en' })).toBe('z f a');
    expect(await names(q, 'afa', { language: 'tr' })).toBe('a f a');
  });

  it('are read from feature code and written back', async () => {
    const p = await font();
    const r = parseFea('feature locl {\n script latn;\n language TRK;\n sub i by j;\n} locl;\nfeature liga { sub f i by z; } liga;', p);
    expect(r.problems).toEqual([]);
    expect(r.rules).toEqual([sub('locl', 'i', 'j', { lang: 'TRK' }), sub('liga', 'f i', 'z')]);
    const again = parseFea(projectToFea(applyFea(p, r)), p);
    expect([again.problems, again.rules.length, again.rules.find(x => x.feature === 'locl').lang]).toEqual([[], 2, 'TRK']);
  });
});

describe('kerning over the font’s own', () => {
  const opened = async () => { const p = await font(); const q = await open(compileProject(setSource(p, { kerning: { 'A|V': -80, 'A|T': -40 } }))); return { ...q, glyphs: q.glyphs.map((g, i) => ({ ...g, name: p.glyphs[i].name })) }; };

  it('replaces the font’s value instead of adding to it', async () => {
    const o = await opened();
    expect(kernFor(o, 'A', 'V')).toEqual({ value: -80, key: null });
    expect(await width(o, 'AV')).toBe(920);
    expect(await width(setKern(o, 'A', 'V', -80), 'AV')).toBe(920);
    const q = setKern(o, 'A', 'V', -30);
    expect([await width(q, 'AV'), await width(q, 'AT')]).toEqual([970, 960]);
    expect(await width(setKern(q, 'A', 'V', 0), 'AV')).toBe(1000);
  });

  it('brings the pairs of an old kern table along', async () => {
    const p = await font(); const A = p.glyphs.findIndex(g => g.name === 'A'); const V = p.glyphs.findIndex(g => g.name === 'V'); const T = p.glyphs.findIndex(g => g.name === 'T');
    const list = [[A, V, -80], [A, T, -40]].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const kern = new Uint8Array(18 + 12); const v = new DataView(kern.buffer);
    [0, 1, 0, 14 + 12, 1, 2, 12, 1, 0].forEach((x, i) => v.setUint16(i * 2, x)); list.forEach(([l, r, k], i) => { v.setUint16(18 + i * 6, l); v.setUint16(20 + i * 6, r); v.setInt16(22 + i * 6, k); });
    const o = { ...p, raw: { ...p.raw, kern } };
    expect(kernFor(o, 'A', 'T').value).toBe(-40);
    const q = setKern(o, 'A', 'V', -20);
    expect([await width(q, 'AV'), await width(q, 'AT')]).toEqual([980, 960]);
  });

  it('keeps the look of projects saved when the two were added up', async () => {
    const bytes = (x) => new TextEncoder().encode(JSON.stringify(x));
    const old = decodeSourceData(bytes({ v: 3, rules: [], design: { kerning: { 'A|V': -10 } } }));
    expect(await width({ ...await opened(), design: old.design }, 'AV')).toBe(910);
    expect(await width({ ...await opened(), design: decodeSourceData(bytes({ v: 3, rules: [], design: { kernOver: true, kerning: { 'A|V': -10 } } })).design }, 'AV')).toBe(990);
    expect(await width({ ...await opened(), rules: decodeRules(bytes({ v: 1, rules: [{ kind: 'kern', feature: 'kern', input: ['A', 'V'], value: -10 }] })) }, 'AV')).toBe(910);
  });

  it('stays replaced when the project is saved and opened again', async () => {
    const o = await opened(); const again = async (p) => { const q = await open(compileProject(p, { forStorage: true })); return { ...q, glyphs: q.glyphs.map((g, i) => ({ ...g, name: p.glyphs[i].name })) }; };
    expect(await width(await again(setKern(o, 'A', 'V', -30)), 'AV')).toBe(970);
    const typed = applyFea(o, parseFea('feature kern { pos A V -30; } kern;', o));
    expect(await width(await again(typed), 'AV')).toBe(970);
    expect(await width(await again({ ...o, rules: [{ kind: 'kern', feature: 'kern', input: ['A', 'V'], value: -30, adds: false }] }), 'AV')).toBe(970);
  });

  it('kerns letters with a mark between them', async () => {
    const p = setKern(await font([...CPS, 0x301]), 'A', 'V', -80);
    expect(await width(p, 'A\u0301V')).toBe(920);
  });
});

describe('kerning values and groups', () => {
  const grouped = async () => setSource(await font(), { groups: { '@kern1.A': ['A', 'B'], '@kern2.V': ['V'] }, kerning: { '@kern1.A|@kern2.V': -80 } });

  it('keeps an exception of 0', async () => {
    const p = setKern(await grouped(), 'A', 'V', 0, { exception: true });
    expect(kernFor(p, 'A', 'V')).toEqual({ value: 0, key: 'A|V' });
    expect([await width(p, 'AV'), await width(p, 'BV')]).toEqual([1000, 920]);
    expect(setKern(await font(), 'A', 'V', 0).design.kerning).toEqual({});
  });

  it('finds the glyphs a typed list means', async () => {
    const p = await font();
    expect(glyphNamesIn(p, 'A B, /c defg U+0041 ß')).toEqual({ names: ['A', 'B', 'c', 'd', 'e', 'f', 'g'], unknown: ['ß'] });
  });

  it('drops the pairs of a deleted group', async () => {
    expect(dropKernGroup(await grouped(), '@kern1.A').design).toMatchObject({ groups: { '@kern2.V': ['V'] }, kerning: {} });
  });

  it('kerns automatically without touching a pair set to 0, and clears what isn’t needed when asked to replace', async () => {
    const p = await font(); const gid = (n) => p.glyphs.findIndex(g => g.name === n);
    const set = setSource(p, { kerning: { 'A|V': 0 } });
    expect(applyAutoKern(set, [{ left: gid('A'), right: gid('V'), value: -50 }]).design.kerning).toEqual({ 'A|V': 0 });
    const q = setKern(p, 'A', 'V', -80); const all = ['A', 'V', 'B'].map(gid).flatMap((a, _, l) => l.map(b => [a, b]));
    const vals = autoKernValues(q, all, { resolve: (x, g) => x.glyphs[g].contours, bottom: -200, top: 800, zeros: true });
    expect(applyAutoKern(q, vals, { replace: true }).design.kerning).toEqual({});
  });

  it('groups accented letters without Hangul, and without the right side of ď', async () => {
    const p = await font([...CPS, 0xAC00, 0xAC01, 0x1100, 0x10F]);
    const { groups } = groupAccented(p).project.design;
    expect(Object.keys(groups)).toEqual(['@kern2.d']);
  });

  it('leaves combining marks where they are when it spaces the glyphs', async () => {
    const p = await font([...CPS, 0x301]); const gid = p.glyphs.findIndex(g => g.unicodes.includes(0x301));
    const q = autoSides(p, p.glyphs.map((_, i) => i)).project;
    expect([q.glyphs[gid].advance, glyphBounds(q, gid).xMin]).toEqual([0, -200]);
  });
});

describe('feature code that goes back in', () => {
  it('keeps groups with names in any script, and groups without pairs', async () => {
    const p = setSource(await font(), { groups: { '@kern1.ক': ['a', 'b'], '@kern1.খ': ['c'], '@kern2.x': ['d'], '@kern1.unused': ['e'], mine: ['a', 'e'] }, kerning: { '@kern1.ক|@kern2.x': -10, '@kern1.খ|@kern2.x': -50 } });
    const code = projectToFea(p); expect(code).toMatch(/@mine = \[a e\]/);
    const r = parseFea(code, p); expect(r.problems).toEqual([]);
    const q = applyFea(p, r);
    expect(q.design.groups).toEqual(p.design.groups); expect(q.design.kerning).toEqual(p.design.kerning);
  });

  it('takes changes to classes, and keeps what code cannot name', async () => {
    let p = addGlyph(await font(), { name: 'lam-ar' });
    p = { ...setSource(p, { groups: { '@vowels': ['a', 'e'], '@kern1.A': ['A', 'lam-ar'] }, kerning: { 'lam-ar|A': -30, '@kern1.A|V': -20 } }), rules: [sub('liga', 'a b', 'lam-ar')] };
    const q = applyFea(p, parseFea(projectToFea(p).replace('[a e]', '[a e o]'), p));
    expect(q.design.groups).toEqual({ '@vowels': ['a', 'e', 'o'], '@kern1.A': ['A', 'lam-ar'] });
    expect(q.design.kerning).toEqual(p.design.kerning); expect(q.rules).toEqual(p.rules);
  });

  it('reports what it leaves out, and reads on after a bad line', async () => {
    const p = await font(); const read = (t) => parseFea(t, p); const said = (t) => read(t).problems.map(x => x.message).join('\n');
    const r = read('feature kern { pos A V; pos A B -20.5; } kern;\nfeature liga { sub a b by c; } liga;');
    expect([r.kerning, r.rules.length, r.problems.length]).toEqual([{ 'A|B': -20 }, 1, 1]);
    expect(said('feature liga { sub [@nope a] by b; } liga;')).toMatch(/Unknown class @nope/);
    expect(said('lookup X { sub a by b; } X;')).toMatch(/No feature calls the lookup X/);
    expect(said('lookup X { sub a by b; } X; feature liga { lookup X; } liga;')).toBe('');
    expect(said('feature liga { sub a b by c;')).toMatch(/not closed/);
    expect(said('@kern1.A = [A nope]; feature kern { pos @kern1.A V -20; } kern;')).toBe('Not in the font: nope');
    expect(said('feature ss01 { sub a by b; sub a by c; } ss01;')).toMatch(/already replaces a/);
    expect(read('@kern1.A = [A B];').groups).toEqual({ '@kern1.A': ['A', 'B'] });
    expect(said('} } feature liga { sub a b by c; } liga;')).toMatch(/Not understood/);
  });
});
