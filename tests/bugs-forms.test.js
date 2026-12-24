import fs from 'node:fs';
import { describe, it, expect, beforeAll } from 'vitest';
import * as opentype from 'opentype.js';
import { createFont, METRIC_PRESETS } from '../src/fontlab/engine/newFont.js';
import { clearGlyphs, replaceGlyphs, setOutline } from '../src/fontlab/engine/edits.js';
import { compileProject, openProject, resolveContours } from '../src/fontlab/engine/project.js';
import { exactBounds } from '../src/fontlab/engine/outline.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { getHarfBuzz } from '../src/utils/hb.js';
import { buildLetters, buildOwn, dotKind, ensureMark, followBuilt, recipeOf, setDot } from '../src/fontlab/engine/families.js';
import { composeCharacter } from '../src/fontlab/engine/compose.js';
import { joiningType, joinedLigature, makeJoiningForms, makeLamAlef } from '../src/fontlab/engine/joining.js';
import { makeKashida } from '../src/fontlab/engine/joins.js';
import { kindOf, makeLigatures, parseSvgName, planLigatures } from '../src/fontlab/engine/ligature.js';
import { formsInFont, makeClusterForms, testConjuncts } from '../src/fontlab/engine/conjuncts.js';
import { buildHangul } from '../src/fontlab/engine/hangul.js';
import { makeVerticalForms } from '../src/fontlab/engine/vertical.js';
import { followMarks, markSide, placeMarks, removeAnchorClass } from '../src/fontlab/engine/anchors.js';
import { charClasses, gdefWithDesign } from '../src/fontlab/engine/gdef.js';
import { readGdef } from '../src/fontlab/engine/layoutMerge.js';
import { setMeta } from '../src/fontlab/engine/source.js';
import { addOrnaments, ornamentGid } from '../src/fontlab/engine/ornaments.js';
import { freePartName, listParts, restorePart, saveCurrentPart } from '../src/fontlab/engine/partsLibrary.js';
import { isConsonant } from '../src/fontlab/engine/scripts.js';
import { UNICODE_BLOCKS } from '../src/blocks.js';
import { setHeadline } from '../src/fontlab/engine/headline.js';
import { matchMasters } from '../src/fontlab/engine/matchmaker.js';

const parseCff = (b) => opentype.parse(b);
const cpsOf = (s) => [...s].map(c => c.codePointAt(0));
const box = (x0, y0, x1, y1) => [{ x: x0, y: y0, on: true }, { x: x0, y: y1, on: true }, { x: x1, y: y1, on: true }, { x: x1, y: y0, on: true }];
const blank = (chars) => createFont({ family: 'F', upm: 1000, metrics: METRIC_PRESETS.latin, cps: cpsOf(chars), opentype, parseCff });
const drawn = async (chars, shape = box(100, 0, 500, 500)) => { const p = await blank(chars); return { ...p, glyphs: p.glyphs.map((g, i) => (i && g.unicodes.length ? { ...g, advance: 600, contours: [shape.map(q => ({ ...q }))] } : g)) }; };
const gidOf = (p, c) => p.glyphs.findIndex(g => !g.removed && (g.name === c || ([...c].length === 1 && g.unicodes.includes(c.codePointAt(0)))));
const at = (p, c) => p.glyphs[gidOf(p, c)];
const rulesTo = (p, name) => p.rules.filter(r => r.output === name);
let hb;
beforeAll(async () => { await loadPathOps(); hb = await getHarfBuzz(); });

describe('letters made from other letters', () => {
  it('never become a part of themselves, however long the way round', async () => {
    let p = await drawn('abc'); const link = (q, from, to) => replaceGlyphs(q, new Map([[gidOf(q, from), { ...at(q, from), contours: [], components: [{ glyph: gidOf(q, to), a: 1, b: 0, c: 0, d: 1, dx: 0, dy: 0 }] }]]));
    p = link(p, 'b', 'a');
    const res = buildOwn(p, { to: 'a', base: 'b', mark: 'c', redo: true });
    expect(res.error).toMatch(/itself/); expect(res.project).toBe(p);
    let h = await drawn('明日月'); h = link(h, '日', '明');
    expect(composeCharacter(h, '明', '⿰', ['日', '月'], { redo: true }).error).toMatch(/itself/);
  });
  it('are not put over a drawing unless asked', async () => {
    const p = await drawn('abc明日月');
    expect(buildOwn(p, { to: 'a', base: 'b', mark: 'c' })).toMatchObject({ drawn: true, project: p });
    expect(at(buildOwn(p, { to: 'a', base: 'b', mark: 'c', redo: true }).project, 'a').components).toHaveLength(2);
    expect(composeCharacter(p, '明', '⿰', ['日', '月'])).toMatchObject({ drawn: true, project: p });
  });
  it('get a mark that was deleted back under its own name', async () => {
    let p = ensureMark(await drawn('ب'), 'dot').project; const { name } = p.glyphs.at(-1);
    p = clearGlyphs(p, [p.glyphs.length - 1]);
    const back = ensureMark(p, 'dot');
    expect(back.project.glyphs[back.gid]).toMatchObject({ name }); expect(back.project.glyphs[back.gid].removed).toBeFalsy();
    expect(back.project.glyphs).toHaveLength(p.glyphs.length);
  });
  it('lose the dot of i and j, and put each mark where it belongs', () => {
    expect(recipeOf(0xED).base).toBe(0x131); expect(recipeOf(0x135).base).toBe(0x237); expect(recipeOf(0x457).base).toBe(0x131);
    expect(recipeOf(0x12F)).toMatchObject({ base: 0x69, at: 'foot' });
    expect(recipeOf(0xE7).at).toBe('touch'); expect(recipeOf(0x146).at).toBe('below');
    expect(recipeOf(0x1A1).at).toBe('horn');
  });
  it('are made in order: the letter underneath first', async () => {
    let p = await blank('ếêe'); p = setOutline(p, gidOf(p, 'e'), { contours: [box(100, 0, 500, 500)] });
    p = ensureMark(ensureMark(p, 'dot').project, 'dot').project;
    const marks = ['\u0302', '\u0301']; marks.forEach((m) => { p = { ...p, glyphs: [...p.glyphs, { ...at(p, 'e'), name: `m${m.codePointAt(0)}`, unicodes: [m.codePointAt(0)], advance: 0, contours: [box(-300, 550, -200, 650)] }] }; });
    const res = buildLetters(p, cpsOf('ế')); expect(res.waits).toEqual([]);
    expect(at(res.project, 'ê').components).toHaveLength(2); expect(resolveContours(res.project, gidOf(res.project, 'ế'))).toHaveLength(3);
  });
  it('keep marks that were moved by hand', async () => {
    let p = ensureMark(await blank('بٮ'), 'dot').project; p = setOutline(p, gidOf(p, 'ٮ'), { contours: [box(100, 0, 700, 300)] }); p = buildLetters(p, cpsOf('ب')).project;
    const g = gidOf(p, 'ب'); const parts = p.glyphs[g].components; expect(parts).toHaveLength(2);
    const next = followBuilt(p, replaceGlyphs(p, new Map([[g, { ...p.glyphs[g], components: [parts[0], { ...parts[1], dx: parts[1].dx + 40 }] }]])));
    const later = followBuilt(next, setOutline(next, gidOf(next, 'ٮ'), { contours: [box(100, 0, 700, 320)] }));
    expect(at(later, 'ب').components[1].dx).toBe(parts[1].dx + 40);
  });
  it('know the shape of the dot, and size one drawn by hand without changing it', async () => {
    let p = setDot(await drawn('ب'), { shape: 'square', size: 100 }); const d = ensureMark(p, 'dot').gid; expect(dotKind(p.glyphs[d].contours)).toBe('square');
    p = setOutline(p, d, { contours: [[{ x: 0, y: 0, on: true }, { x: 50, y: 100, on: true }, { x: 100, y: 0, on: true }]] }); p = setDot(p, { size: 200 });
    expect(p.glyphs[d].contours[0]).toHaveLength(3); const b = exactBounds(p.glyphs[d].contours); expect(b.yMax - b.yMin).toBe(200);
  });
});

describe('joining forms', () => {
  it('come back when they were deleted, without a second rule', async () => {
    let p = makeJoiningForms(await drawn('بلا')).project; const name = `${at(p, 'ب').name}.init`; const rules = p.rules.length;
    p = clearGlyphs(p, [gidOf(p, name)]); p = makeJoiningForms(p).project;
    expect(gidOf(p, name)).toBeGreaterThan(0); expect(rulesTo(p, name)).toHaveLength(1); expect(p.rules).toHaveLength(rules);
  });
  it('make lam-alef again after it was deleted', async () => {
    let p = makeLamAlef(makeJoiningForms(await drawn('لا')).project).project; const made = p.rules.filter(r => r.input.length === 2).map(r => r.output);
    expect(made.length).toBeGreaterThan(0); p = clearGlyphs(p, made.map(n => gidOf(p, n))); p = makeLamAlef(p).project;
    made.forEach(n => { expect(gidOf(p, n)).toBeGreaterThan(0); expect(rulesTo(p, n)).toHaveLength(1); });
  });
  it('are not made for characters that only pass the join on', () => { [0x640, 0x7FA, 0x180A].forEach(cp => expect(joiningType(cp)).not.toBe('D')); });
  it('put a ligature together from right to left only where the script runs so', async () => {
    const p = makeJoiningForms(await drawn('بم')).project; const { project, gids } = joinedLigature(p, 'بم'); expect(gids).toHaveLength(4);
    const { components: c } = project.glyphs[project.glyphs.length - 1]; expect(c).toHaveLength(2);
    const first = c.find(x => project.glyphs[x.glyph].name.startsWith(at(p, 'ب').name)); const last = c.find(x => x !== first); expect(first.dx).toBeGreaterThan(last.dx);
  });
  it('keep a tatweel that was drawn by hand', async () => {
    const own = box(0, 30, 400, 90); let p = await drawn('بـم'); p = setOutline(p, gidOf(p, 'ـ'), { contours: [own] }); p = makeJoiningForms(p).project;
    const res = makeKashida(p, { sag: 10 }); expect(at(res.project, 'ـ').contours).toEqual([own]);
  });
});

describe('ligatures and conjuncts', () => {
  it('leave Tamil its visible pulli', () => {
    expect(kindOf('க்').feature).toBe('haln'); expect(kindOf('ர்க').feature).not.toBe('rphf'); expect(kindOf('ক্').feature).toBe('half');
  });
  it('are set in the direction of the script', async () => {
    const heb = await drawn('אב'); const p = replaceGlyphs(heb, new Map([[gidOf(heb, 'ב'), { ...at(heb, 'ב'), contours: [box(100, 0, 300, 700)] }]]));
    const res = makeLigatures(p, planLigatures(p, 'אב')); const b = res.project.glyphs[res.gids[0]].contours.map(c => exactBounds([c])).sort((x, y) => x.xMin - y.xMin);
    expect(b[0].yMax).toBe(700); // bet, the second letter, stands at the left
  });
  it('give a deleted conjunct back to its rule', async () => {
    let p = await drawn('কত্'); let res = makeLigatures(p, planLigatures(p, 'ক্ত')); const { name } = res.project.glyphs[res.gids[0]];
    p = clearGlyphs(res.project, res.gids); expect(planLigatures(p, 'ক্ত')[0].exists).toBe(false);
    res = makeLigatures(p, planLigatures(p, 'ক্ত')); expect(res.project.glyphs[res.gids[0]].name).toBe(name); expect(rulesTo(res.project, name)).toHaveLength(1);
  });
  it('work for ড় typed as one character and as two', async () => {
    const p = await drawn('\u09A1\u09BC\u09DC\u0997\u09CD'); const res = makeLigatures(p, planLigatures(p, '\u09A1\u09BC\u09CD\u0997'));
    expect(rulesTo(res.project, res.project.glyphs[res.gids[0]].name).map(r => r.input.length).sort()).toEqual([3, 4]);
  });
  it('make a deleted half form again', async () => {
    let p = makeClusterForms(await drawn('कतर्'), 'Deva').project; const name = `${at(p, 'क').name}.half`; const n = p.rules.length;
    p = clearGlyphs(p, [gidOf(p, name)]); const res = makeClusterForms(p, 'Deva');
    expect(res.added).toBe(1); expect(gidOf(res.project, name)).toBeGreaterThan(0); expect(res.project.rules).toHaveLength(n);
  });
  it('see the forms an opened font makes by itself', async () => {
    const p = makeClusterForms(await drawn('कतगपर्'), 'Deva').project; const bytes = compileProject(p); const opened = await openProject(bytes, { parseCff });
    expect(opened.rules || []).toHaveLength(0);
    const has = formsInFont(hb, bytes, opened, 'Deva'); expect(has.has(`half|${0x915}`)).toBe(true);
    expect(makeClusterForms(opened, 'Deva', { inFont: has }).rules).toBeLessThan(makeClusterForms(opened, 'Deva').rules);
    expect(testConjuncts(hb, bytes, opened, ['क्त'])[0].status).toBe('ok');
  });
  it('know the consonants of Assamese and others', () => { [['Beng', 0x9F0], ['Gujr', 0xAF9], ['Telu', 0xC58], ['Knda', 0xCDE]].forEach(([s, cp]) => expect(isConsonant(s, cp)).toBe(true)); });
});

describe('file names of drawings', () => {
  it('are only codes when they look like codes', () => {
    ['face1', 'ade2', 'add12', 'bad5'].forEach(n => expect(parseSvgName(`${n}.svg`).cp).toBeUndefined());
    expect(parseSvgName('0995.svg').cp).toBe(0x995); expect(parseSvgName('U+0061.svg').cp).toBe(0x61); expect(parseSvgName('uni0995.svg').cp).toBe(0x995); expect(parseSvgName('1f600.svg').cp).toBe(0x1F600);
    expect(parseSvgName('e\u0301.svg').cp).toBe(0xE9); expect(parseSvgName('d800.svg').cp).toBeUndefined();
  });
});

describe('Hangul and vertical forms', () => {
  it('leave a syllable whose parts were moved by hand', async () => {
    let p = await drawn('ㄱㅏ'); p = buildHangul(p, { cps: cpsOf('가') }).project; const g = gidOf(p, '가'); const c = p.glyphs[g].components;
    p = replaceGlyphs(p, new Map([[g, { ...p.glyphs[g], components: [{ ...c[0], dx: c[0].dx + 25 }, ...c.slice(1)] }]]));
    const res = buildHangul(p, { cps: cpsOf('가나') }); expect(at(res.project, '가').components[0].dx).toBe(c[0].dx + 25);
    expect(res).toMatchObject({ skipped: 2, drawn: 1 });
  });
  it('turn the colon and leave ！ upright', async () => {
    const p = makeVerticalForms(await drawn('：！ぁ、')).project; const { a, b } = at(p, `${at(p, '：').name}.vert`).components[0]; expect([a, b]).toEqual([0, -1]);
    expect(gidOf(p, `${at(p, '！').name}.vert`)).toBe(-1);
    const small = at(p, `${at(p, 'ぁ').name}.vert`).components[0]; const comma = at(p, `${at(p, '、').name}.vert`).components[0]; expect(small.dx).toBeLessThan(comma.dx);
  });
  it('leave out what the font has a vertical form of', async () => {
    const p = makeVerticalForms(await drawn('「、')).project; const opened = await openProject(compileProject(p), { parseCff }); expect(makeVerticalForms(opened).added).toBe(0);
  });
});

describe('places for marks', () => {
  it('knows the southern viramas above and the Sinhala signs below', async () => {
    const p = await blank('\u0BCD\u0C4D\u0D4D\u0DD4\u094D'); const side = (cp) => markSide(p, gidOf(p, String.fromCodePoint(cp)));
    expect([0xBCD, 0xC4D, 0xD4D].map(side)).toEqual(['above', 'above', 'above']); expect([0xDD4, 0x94D].map(side)).toEqual(['below', 'below']);
  });
  it('puts a dagesh inside its letter', async () => {
    const p = await drawn('בו\u05BC\u05B9'); const { anchors } = placeMarks(p, ['Hebr']).project; const c = anchors.find(x => x.auto?.side === 'inside');
    expect(Object.keys(c.marks)).toEqual([at(p, '\u05BC').name]); expect(c.bases[at(p, 'ב').name]).toEqual([300, 250]); expect(c.bases[at(p, 'ו').name][0]).toBeLessThan(100);
    anchors.filter(x => x !== c).forEach(x => expect(x.marks[at(p, '\u05BC').name]).toBeUndefined());
  });
  it('does not bring back a group that was removed', async () => {
    let p = await blank('ae\u0301\u0323'); p = setOutline(p, gidOf(p, 'a'), { contours: [box(100, 0, 500, 500)] }); p = placeMarks(p, ['Latn']).project; const gone = p.anchors.find(c => /below-base/.test(c.id)); expect(gone).toBeTruthy();
    const q = removeAnchorClass(p, gone.id); const next = followMarks(q, setOutline(q, gidOf(q, 'a'), { contours: [box(100, 0, 500, 600)] })); expect(next.anchors.some(c => c.id === gone.id)).toBe(false);
  });
  it('keeps accents marks when a font without a class list gets carets', async () => {
    const p = await drawn('fi\u0301'); const m = gidOf(p, '\u0301'); expect(charClasses(p).get(m)).toBe(3);
    const q = setMeta(p, [gidOf(p, 'f')], { carets: [300] }); const classes = readGdef(gdefWithDesign(q, null)).glyphClasses; expect(classes.get(m)).toBe(3); expect(classes.get(gidOf(p, 'f'))).toBe(2);
  });
});

describe('where the marks of single letters go', () => {
  const placed = async (letter) => {
    const h = recipeOf(letter.codePointAt(0)); let p = await blank(`${letter}${String.fromCodePoint(h.base)}`); p = setOutline(p, gidOf(p, String.fromCodePoint(h.base)), { contours: [box(100, 0, 500, 600)] });
    const mark = h.markCp ?? null; if (mark) { p = { ...p, glyphs: [...p.glyphs, { ...at(p, letter), name: `m${mark}`, unicodes: [mark], advance: 0, contours: [box(-300, 550, -200, 650)] }] }; }
    const res = buildLetters(p, [letter.codePointAt(0)]); expect(res.waits).toEqual([]);
    const g = at(res.project, letter); return { g, marks: g.components.slice(1).map(c => exactBounds(resolveContours(res.project, c.glyph).map(k => k.map(q => ({ ...q, x: q.x + c.dx, y: q.y + c.dy }))))) };
  };
  it('horn at the upper right, tonos of a capital at the left, dagesh inside, ogonek touching', async () => {
    const horn = (await placed('ơ')).marks[0]; expect((horn.xMin + horn.xMax) / 2).toBeGreaterThan(500);
    const tonos = await placed('Ά'); expect(tonos.g.components[0].dx).toBeGreaterThan(0); expect(tonos.marks[0].xMax).toBeLessThanOrEqual(100 + tonos.g.components[0].dx);
    const ogonek = (await placed('ą')).marks[0]; expect(ogonek.yMax).toBeGreaterThan(0); expect(ogonek.yMin).toBeLessThan(0); expect(ogonek.xMax).toBeLessThanOrEqual(502);
  });
  it('Pashto and Sindhi letters have all their marks', async () => {
    const p = await drawn('ںٮٯدرحسکگ'); const made = ['ټ', 'ڼ', 'ډ', 'ړ', 'ږ', 'ښ', 'ګ', 'ڌ', 'ڄ', 'ڇ'].map(c => c.codePointAt(0)); expect(made.every(recipeOf)).toBe(true);
    const res = buildLetters(p, made, {}); const n = (c) => at(res.project, c).components.length - 1; expect(n('ټ')).toBe(3); expect(n('ږ')).toBe(2); expect(n('ښ')).toBe(2);
  });
});

describe('headlines and masters', () => {
  it('a headline style leaves Latin alternates alone', async () => {
    const T = [{ x: 0, y: 600, on: true }, { x: 0, y: 700, on: true }, { x: 600, y: 700, on: true }, { x: 600, y: 600, on: true }, { x: 350, y: 600, on: true }, { x: 350, y: 0, on: true }, { x: 250, y: 0, on: true }, { x: 250, y: 600, on: true }];
    let p = await drawn('কতমনলa', T); p = { ...p, glyphs: [...p.glyphs, { ...at(p, 'a'), name: 'a.ss01', unicodes: [] }, { ...at(p, 'ক'), name: `${at(p, 'ক').name}.alt`, unicodes: [] }] };
    const { project } = setHeadline(p, { style: 'none' }); expect(at(project, 'a.ss01').meta?.headed).toBeUndefined(); expect(project.glyphs.at(-1).meta?.headed).toBeTruthy();
  });
  it('contours of one kind in another order are put right', () => {
    const g = (contours) => ({ glyphs: [{ name: 'i', unicodes: [], contours, components: [], advance: 600 }] }); const stem = box(0, 0, 100, 500); const dot = box(0, 600, 100, 700);
    const r = matchMasters([g([stem, dot]), g([dot, stem])]); expect(r.fixed).toEqual(['i']); expect(r.projects[1].glyphs[0].contours).toEqual([stem, dot]);
    expect(matchMasters([g([stem, dot]), g([stem, dot])]).fixed).toEqual([]);
  });
});

describe('ornaments, parts and blocks', () => {
  it('step aside for an icon of the font in the private area', async () => {
    const p = await drawn(`a${String.fromCodePoint(0xE180)}`); const it0 = { id: 'x', cp: 0xE180 }; expect(ornamentGid(p, it0)).toBe(-1);
    const { ORNAMENTS } = await import('../src/fontlab/engine/ornaments.js'); const own = ORNAMENTS.find(o => o.cp >= 0xE000); const q = await drawn(`a${String.fromCodePoint(own.cp)}`);
    const res = addOrnaments(q, [own.id]); expect(res.made).toBe(1); expect(at(res.project, `orn.${own.id}`).unicodes[0]).not.toBe(own.cp); expect(addOrnaments(res.project, [own.id]).made).toBe(0);
  });
  it('tell when a part was not stored, and can put one back', () => {
    const m = new Map(); const s = { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; const sq = [box(0, 0, 10, 10)];
    saveCurrentPart('dot', sq, 1000, s); saveCurrentPart('bar', sq, 1000, s); expect(freePartName('dot', listParts(s))).toBe('dot 2');
    const full = { ...s, setItem: () => { throw new Error('full'); } }; expect(saveCurrentPart('new', sq, 1000, full).map(p => p.name)).toEqual(['bar', 'dot']);
    const [bar, dot] = listParts(s); m.set([...m.keys()][0], JSON.stringify([bar])); expect(restorePart(dot, 1, s).map(p => p.name)).toEqual(['bar', 'dot']);
  });
  it('blocks are in order and do not overlap', () => {
    const list = UNICODE_BLOCKS; expect(list.some(b => b.name === 'Sidetic')).toBe(true);
    list.slice(1).forEach((b, i) => expect(b.start).toBeGreaterThan(list[i].end));
  });
  it('the Kolmi font still opens and shapes its conjuncts', async () => {
    const b = fs.readFileSync(new URL('../fonts/kolmi/dist/Kolmi-Regular.ttf', import.meta.url)); const bytes = b.buffer.slice(b.byteOffset, b.byteOffset + b.length); const p = await openProject(bytes, { parseCff });
    const has = formsInFont(hb, bytes, p, 'Beng'); expect(has.has(`reph|${0x9B0}`)).toBe(true);
  });
});
