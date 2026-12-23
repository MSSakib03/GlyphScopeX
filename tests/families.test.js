import { describe, it, expect, beforeAll } from 'vitest';
import * as opentype from 'opentype.js';
import { createFont } from '../src/fontlab/engine/newFont.js';
import { compileProject, inkBounds, resolveContours, openProject } from '../src/fontlab/engine/project.js';
import { replaceGlyphs, renameGlyph, setOutline } from '../src/fontlab/engine/edits.js';
import { buildLetters, buildOwn, familiesOf, followBuilt, nudgeMarks, recipeOf, setDot, setMarkStyle, shapeFromLetter } from '../src/fontlab/engine/families.js';
import { joinedLigature, startForms, makeJoiningForms } from '../src/fontlab/engine/joining.js';
import { composeCharacter, parseIds } from '../src/fontlab/engine/compose.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { getHarfBuzz, layoutLine } from '../src/utils/hb.js';

const box = (x0, y0, x1, y1) => [{ x: x0, y: y0, on: true }, { x: x0, y: y1, on: true }, { x: x1, y: y1, on: true }, { x: x1, y: y0, on: true }];
const bowl = [[{ x: 50, y: 300, on: true }, { x: 130, y: 300, on: true }, { x: 130, y: 80, on: true }, { x: 720, y: 80, on: true }, { x: 720, y: 300, on: true }, { x: 800, y: 300, on: true }, { x: 800, y: 0, on: true }, { x: 50, y: 0, on: true }]];
const font = (text) => createFont({ family: 'T', style: 'Regular', upm: 1000, metrics: { ascender: 850, descender: -400, xHeight: 450, capHeight: 700, lineGap: 0 }, cps: [...text].map(c => c.codePointAt(0)), opentype, parseCff: b => opentype.parse(b) });
const gidOf = (p, c) => p.glyphs.findIndex(g => !g.removed && (c.length === 1 ? g.unicodes.includes(c.codePointAt(0)) : g.name === c));
const draw = (p, c, contours, advance = 850) => { const i = gidOf(p, c); return replaceGlyphs(p, new Map([[i, { ...p.glyphs[i], contours, components: [], advance, edited: true }]])); };
const cps = (s) => [...s].map(c => c.codePointAt(0));
const shape = async (p, text) => { const hb = await getHarfBuzz(); return layoutLine(hb, compileProject(p), text, { fontSize: 1000 }); };

describe('letters from a shared shape and marks', () => {
  beforeAll(() => loadPathOps());
  it('knows how letters are put together', () => {
    expect(recipeOf(0x062B)).toMatchObject({ base: 0x066E, mark: 'dot', n: 3, at: 'above' });
    expect(recipeOf(0x06CC).narrow).toEqual({ mark: 'dot', n: 2, at: 'below' });
    expect(recipeOf('á'.codePointAt(0))).toMatchObject({ base: 0x61, markCp: 0x301, at: 'above' });
    expect(recipeOf('ế'.codePointAt(0))).toMatchObject({ base: 'ê'.codePointAt(0), markCp: 0x301 });
    expect(recipeOf('ড়'.normalize('NFC').codePointAt(0))).toBe(null); expect(recipeOf(0x09DC)).toMatchObject({ base: 0x09A1, markCp: 0x09BC, at: 'below' });
    expect(recipeOf('が'.codePointAt(0))).toMatchObject({ base: 0x304B, at: 'corner' }); expect(recipeOf(0x62)).toBe(null); expect(recipeOf(0xAC00)).toBe(null);
  });
  it('makes ب ت ث پ from one bowl and one dot, in every joining form, and they follow', async () => {
    let p = draw(await font('بتثپنيٮ'), 'ٮ', bowl);
    const row = familiesOf(p, 'Arab').find(f => f.base === 0x066E); expect(row.drawn).toBe(true); expect(row.letters.map(l => l.cp)).toEqual(cps('بتثپ'));
    const res = buildLetters(p, cps('بتثپن')); p = res.project; expect(res.waits).toEqual(['ں']);
    const dots = (c) => p.glyphs[gidOf(p, c)].components.length - 1; expect(['ب', 'ت', 'ث', 'پ'].map(dots)).toEqual([1, 2, 3, 3]);
    const iso = p.glyphs[gidOf(p, 'ث')].name; ['init', 'medi', 'fina'].forEach(f => expect(p.glyphs[gidOf(p, `${iso}.${f}`)].components.length).toBe(4));
    const top = (c) => inkBounds(p, gidOf(p, c)); expect(top('ب').yMin).toBeLessThan(-40); expect(top('ت').yMin).toBe(0); expect(top('ت').yMax).toBeLessThan(400); // in the bowl, not over its ends
    expect(p.glyphs[gidOf(p, `${p.glyphs[gidOf(p, 'ن')].name}.init`)].meta.built.base).toBe(`${p.glyphs[gidOf(p, 'ٮ')].name}.init`); // noon starts like beh
    // a lower bowl and a bigger dot: the letters follow; one drawn by hand does not
    const was = p; p = followBuilt(was, draw(p, 'ٮ', [box(50, -100, 800, -20)])); expect(top('ب').yMin).toBeLessThan(-140);
    const small = top('ب').yMin; p = followBuilt(p, setDot(p, { shape: 'round', size: 200 })); expect(top('ب').yMin).toBeLessThan(small - 50);
    const mine = followBuilt(p, setOutline(p, gidOf(p, 'ت'), { contours: [box(0, 0, 10, 10)], components: [] })); expect(mine.glyphs[gidOf(mine, 'ت')].meta?.built).toBe(undefined);
    expect(buildLetters(mine, cps('ت')).kept).toContain(mine.glyphs[gidOf(mine, 'ت')].name);
    const named = followBuilt(p, renameGlyph(p, gidOf(p, 'ٮ'), 'bowl')); expect(named.glyphs[gidOf(named, 'ب')].meta.built.base).toBe('bowl');
    const back = await openProject(compileProject(p, { forStorage: true }), { parseCff: b => opentype.parse(b) }); expect(back.glyphs[gidOf(back, 'ب')].meta.built).toEqual(p.glyphs[gidOf(p, 'ب')].meta.built);
  });
  it('moves marks by hand, on one letter or all with the same shape, and keeps that', async () => {
    let p = buildLetters(draw(await font('بتثٮ'), 'ٮ', bowl), cps('بتث')).project; const x = (c) => p.glyphs[gidOf(p, c)].components[1].dx; const [t, s] = [x('ت'), x('ث')];
    p = nudgeMarks(p, gidOf(p, 'ت'), 30, 0); expect(x('ت')).toBe(t + 30); expect(x('ث')).toBe(s); p = nudgeMarks(p, gidOf(p, 'ت'), 30, 0, { all: true }); expect(x('ث')).toBe(s + 30);
    const y = p.glyphs[gidOf(p, 'ت')].components[1].dy; p = setMarkStyle(p, { gap: 2 }); expect(p.glyphs[gidOf(p, 'ت')].components[1].dy).toBeGreaterThan(y + 100); expect(x('ت')).toBe(t + 30);
  });
  it('takes the shape and the dot out of a letter drawn whole', async () => {
    const p = draw(await font('بتٮ'), 'ب', [...bowl, box(400, -150, 480, -70)]); const r = shapeFromLetter(p, 0x0628); expect(r.done).toBe(true);
    expect(resolveContours(r.project, gidOf(r.project, 'ٮ')).length).toBe(1); expect(r.project.glyphs[gidOf(r.project, 'dot.nuqta')].contours[0].length).toBe(4);
    const q = buildLetters(r.project, cps('بت')); expect(q.kept).toContain(p.glyphs[gidOf(p, 'ب')].name); expect(q.project.glyphs[gidOf(q.project, 'ت')].components.length).toBe(3);
  });
  it('sets any mark on any letter, in any script', async () => {
    let p = draw(draw(await font('aǎ\u030Cকxz'), 'a', [box(50, 0, 450, 500)], 500), '\u030C', [box(-60, 600, 60, 700)], 0);
    p = buildLetters(p, cps('ǎ')).project; expect(inkBounds(p, gidOf(p, 'ǎ')).yMax).toBeGreaterThan(600); expect(resolveContours(p, gidOf(p, 'ǎ')).length).toBe(2);
    p = draw(p, 'x', [box(0, 0, 60, 60)], 60); const own = buildOwn(p, { to: 'z', base: 'a', mark: 'x', n: 2, at: 'below' }); expect(own.error).toBe(undefined); expect(own.project.glyphs[own.gid].components.length).toBe(3); expect(buildOwn(p, { to: 'a', base: 'a', mark: 'x' }).error).toBeTruthy();
  });
});

describe('joining forms and joined ligatures', () => {
  beforeAll(() => loadPathOps());
  it('begins the forms from the letter so that neighbours meet', async () => {
    const p = startForms(draw(await font('سل'), 'س', bowl), cps('س'), { height: 40, thick: 80 }); expect(p.made).toBe(3); const q = p.project; const n = q.glyphs[gidOf(q, 'س')].name;
    const side = (f) => { const i = gidOf(q, `${n}.${f}`); const b = inkBounds(q, i); return [b.xMin, q.glyphs[i].advance - b.xMax]; };
    expect(side('init')[0]).toBe(0); expect(side('medi')).toEqual([0, 0]); expect(side('fina')[1]).toBe(0); expect(startForms(q, cps('س'), { height: 40, thick: 80 }).made).toBe(0); // what is there stays
  });
  it('shapes a typed ligature alone, after a join and before one', async () => {
    let p = await font('لمحب'); [...'لمحب'].forEach((c) => { p = draw(p, c, [box(0, 0, 400, 300)], 400); }); p = makeJoiningForms(p).project; const res = joinedLigature(p, 'لمح'); p = res.project; expect(res.gids.length).toBe(4);
    const names = async (t) => (await shape(p, t)).glyphs.map(g => p.glyphs[g.gid ?? g.id ?? g.g]?.name); const l = p.glyphs[res.gids[0]].name;
    expect(await names('لمح')).toEqual([l]); expect(await names('بلمح')).toContain(`${l}.fina`); expect(await names('لمحب')).toContain(`${l}.init`); expect(await names('بلمحب')).toContain(`${l}.medi`);
  });
});

describe('Chinese characters from parts', () => {
  it('reads a description and builds it', async () => {
    expect(parseIds('明=⿰日月')).toEqual({ char: '明', layout: '⿰', parts: ['日', '月'] }); expect(parseIds('⿰日')).toBe(null);
    let p = await font('日月明'); expect(composeCharacter(p, '明', '⿰', ['日', '月']).error).toContain('日'); ['日', '月'].forEach((c) => { p = draw(p, c, [box(100, -20, 900, 780)], 1000); });
    const r = composeCharacter(p, '明', '⿰', ['日', '月'], { share: 0.4 }); const b = r.project.glyphs[r.gid].components; expect(b.length).toBe(2); const all = inkBounds(r.project, r.gid); expect(all.xMin).toBe(40); expect(all.xMax).toBe(940); expect(all.yMin).toBe(-20);
  });
});
