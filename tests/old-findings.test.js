// Findings of the first two rounds that had no note of a fix, asked again of today's engine.
import { beforeAll, describe, expect, it } from 'vitest';
import * as opentype from 'opentype.js';
import { createFont, METRIC_PRESETS } from '../src/fontlab/engine/newFont.js';
import { addGlyph, clearGlyphs, decompose, putGlyph, renameFamily, renameGlyph, setOutline, setSpacing } from '../src/fontlab/engine/edits.js';
import { compileProject, inkBounds, openProject, partsFirst } from '../src/fontlab/engine/project.js';
import { addMaster, masterAsProject } from '../src/fontlab/engine/masters.js';
import { getName, setName } from '../src/fontlab/engine/tables/name.js';
import { applyBatch } from '../src/fontlab/engine/batch.js';
import { actionById, runAction, settingOk } from '../src/fontlab/engine/effects.js';
import { colorLayersOf, ensurePalette, palettesOf, removePaletteColor, setColorLayers, setLayerPaint, setPalettes } from '../src/fontlab/engine/color.js';
import { buildLetters } from '../src/fontlab/engine/families.js';
import { checkProject } from '../src/fontlab/engine/health.js';
import { parseGlyphList } from '../src/studio/glyphSets.js';
import { shownFont } from '../src/fontlab/labUtils.js';
import { withoutHidden } from '../src/fontlab/labExport.js';
import { getHarfBuzz, layoutLine } from '../src/utils/hb.js';

const parseCff = (b) => opentype.parse(b); const on = (x, y) => ({ x, y, on: true }); const box = (x0, y0, x1, y1) => [on(x0, y0), on(x0, y1), on(x1, y1), on(x1, y0)];
const at = (p, n) => p.glyphs.findIndex(g => !g.removed && (g.name === n || g.unicodes.includes(typeof n === 'number' ? n : -1)));
const make = (cps, o = {}) => createFont({ family: 'T', upm: 1000, metrics: METRIC_PRESETS.latin, cps, opentype, parseCff, ...o });
let hb; beforeAll(async () => { hb = await getHarfBuzz(); });
/** A, an acute and Á made of the two; `first`: Á has the lower number. */
const accented = async () => { let p = await make([0x41, 0x301]); p = setOutline(p, at(p, 0x41), { contours: [box(50, 0, 450, 700)] }); p = setOutline(p, at(p, 0x301), { contours: [box(0, 750, 100, 850)] }); return addGlyph(p, { name: 'Aacute', unicodes: [0xC1], advance: 500, components: [{ glyph: at(p, 0x41), a: 1, b: 0, c: 0, d: 1, dx: 0, dy: 0 }, { glyph: at(p, 0x301), a: 1, b: 0, c: 0, d: 1, dx: 200, dy: 0 }] }); };

describe('files', () => {
  it('cubic curves come back as they were from a saved project', async () => {
    let p = await make([0x61]); const i = at(p, 0x61); const c = [on(0, 0), { x: 0, y: 200, on: false, cubic: true }, { x: 200, y: 300, on: false, cubic: true }, on(300, 300), on(300, 0)]; p = setOutline(p, i, { contours: [c] });
    const q = await openProject(compileProject(p, { forStorage: true }), { parseCff }); expect(q.glyphs[i].contours[0].map(k => [k.x, k.y, !!k.cubic])).toEqual(p.glyphs[i].contours[0].map(k => [k.x, k.y, !!k.cubic]));
  });
  it('a letter deleted and added again has its own name', async () => { const p = await make([0x41]); const n = p.glyphs[at(p, 0x41)].name; const r = putGlyph(clearGlyphs(p, [at(p, 0x41)]), { unicodes: [0x41], advance: 500 }); expect(r.project.glyphs[r.gid].name).toBe(n); });
  it('a new font says one version', async () => { const p = await make([0x41]); expect(getName(p.names, 5)).toBe(`Version ${p.head.fontRevision.toFixed(3)}`); });
  it('a deleted ligature is no blank in the preview', async () => {
    let p = await make([0x66, 0x69]); p = setOutline(setOutline(p, at(p, 0x66), { contours: [box(0, 0, 100, 700)] }), at(p, 0x69), { contours: [box(0, 0, 100, 500)] }); p = addGlyph(p, { name: 'f_i', advance: 600, contours: [box(0, 0, 500, 700)] });
    p = { ...p, rules: [{ kind: 'sub', feature: 'liga', input: [p.glyphs[at(p, 0x66)].name, p.glyphs[at(p, 0x69)].name], output: 'f_i' }] }; const file = compileProject(p); const q0 = await openProject(file, { parseCff }); const lig = layoutLine(hb, file, 'fi', { fontSize: 100 }).glyphs.map(g => g.id); expect(lig).toHaveLength(1);
    const q = clearGlyphs(q0, lig); const ids = layoutLine(hb, await shownFont(q, compileProject(q)), 'fi', { fontSize: 100 }).glyphs.map(g => g.id); expect(ids).toEqual([at(q, 0x66), at(q, 0x69)]);
  });
});
describe('lists of characters', () => {
  it('a range with spaces, a long one and surrogates', async () => {
    const p = await make([0x41]); const cps = (t) => parseGlyphList(t, p).glyphs?.flatMap(g => g.unicodes || []) ?? parseGlyphList(t, p); const a = JSON.stringify(cps('U+0995 - U+09A0')); expect(a).toContain(String(0x996)); expect(a).not.toContain('45,');
    expect(cps('U+4E00-U+9FFF')).toHaveLength(0x9FFF - 0x4E00 + 1); expect(JSON.stringify(cps('U+D800'))).not.toContain(String(0xD800));
  });
});
describe('names', () => {
  const names = (sty) => { const q = renameFamily({ names: [], os2: { fsSelection: 0, achVendID: 'NONE' }, head: { macStyle: 0, fontRevision: 1 } }, 'Fam', sty); return [getName(q.names, 1), getName(q.names, 2), q.os2.fsSelection & 32, q.head.macStyle & 1]; };
  it('Oblique has no space at the end; Bold Condensed is no plain bold', () => { expect(names('Oblique')[0]).toBe(names('Oblique')[0].trim()); const [, sub, sel, mac] = names('Bold Condensed'); expect([sub, sel, mac]).toEqual(sub === 'Bold' ? ['Bold', 32, 1] : ['Regular', 0, 0]); });
  it('the unique name follows the version and the vendor of a batch', async () => { const { project: q } = applyBatch(await make([0x41]), { family: 'New', version: '2.5', vendor: 'ABCD' }); expect(getName(q.names, 3)).toMatch(/^2\.500;ABCD;New/); });
  it('a cleared field is gone in every language', () => { const r = [[0x409, 'a'], [0x40C, 'b']].map(([languageID, value]) => ({ platformID: 3, encodingID: 1, languageID, nameID: 0, value })); expect(setName(r, 0, '')).toEqual([]); });
});
describe('actions', () => {
  it('a letter and its accented one in one run change once', async () => { const p = await accented(); const q = runAction(p, 'scale', { x: 50, y: 50, percent: 50 }, [at(p, 0x41), at(p, 0xC1)]).project; const [a, b] = [0x41, 0xC1].map(cp => inkBounds(q, at(q, cp))); expect(b.xMin).toBe(a.xMin); expect(b.yMin).toBe(a.yMin); expect(b.yMax).toBeGreaterThan(a.yMax); });
  it('a decimal comma is read, words and an empty width are refused', async () => {
    const lsb = actionById('sides').settings[0]; expect([settingOk(lsb, '1,5'), settingOk(lsb, 'abc'), settingOk(lsb, '')]).toEqual([true, false, true]); expect(settingOk(actionById('width').settings[0], '')).toBe(false);
    const p = await accented(); const q = runAction(p, 'sides', { lsb: '1,5', rsb: '' }, [at(p, 0x41)]).project; expect(q.glyphs[at(q, 0x41)].contours.flat().every(k => Number.isFinite(k.x))).toBe(true);
  });
});
describe('masters and parts', () => {
  const bold = async () => { const p = await accented(); return addMaster(p, { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', default: 400 } }) };
  it('a letter taken apart, or one that loses a hidden part, keeps its other master', async () => {
    const r = await bold(); let p = r.project || r; const m = masterAsProject(p, 'Bold'); expect(inkBounds(m, at(m, 0xC1))).not.toBeNull();
    const want = inkBounds(m, at(m, 0xC1)); const q = masterAsProject(decompose(p, at(p, 0xC1)), 'Bold'); expect(inkBounds(q, at(q, 0xC1))).toEqual(want); const c = masterAsProject(clearGlyphs(p, [at(p, 0x301)]), 'Bold'); expect(inkBounds(c, at(c, 0xC1))).not.toBeNull();
    p = { ...p, glyphs: p.glyphs.map((g, i) => (i === at(p, 0x301) ? { ...g, meta: { ...g.meta, noExport: true } } : g)) }; const h = masterAsProject(withoutHidden(p), 'Bold'); expect(inkBounds(h, at(h, 0xC1))).not.toBeNull();
  });
  it('a letter and its accented one centred in one go are both centred', async () => {
    let p = await accented(); p = setSpacing(p, at(p, 0x41), { lsb: 10, advance: 500 }); const ids = [at(p, 0xC1), at(p, 0x41)]; expect(partsFirst(p, ids)).toEqual([at(p, 0x41), at(p, 0xC1)]);
    const q = partsFirst(p, ids).reduce((a, i) => { const b = inkBounds(a, i); return setSpacing(a, i, { lsb: Math.round((a.glyphs[i].advance - b.xMax + b.xMin) / 2), advance: a.glyphs[i].advance }); }, p); ids.forEach((i) => { const b = inkBounds(q, i); expect(Math.abs(b.xMin - (q.glyphs[i].advance - b.xMax))).toBeLessThanOrEqual(1); });
  });
  it('a ring that is renamed stays with the letters that carry it', async () => {
    const TTEH = 0x67C; let p = await make([0x66E, TTEH]); p = setOutline(p, at(p, 0x66E), { contours: [box(50, 0, 550, 200)] }); p = buildLetters(p, [TTEH]).project; const n = p.glyphs[at(p, TTEH)].meta?.built?.also?.mark ?? 'ring.mark'; ['dot.mark', n].forEach((k) => { const i = at(p, k); if (i >= 0) p = setOutline(p, i, { contours: [box(0, 0, 60, 60)] }); }); p = buildLetters(p, [TTEH], { redo: true }).project;
    expect(p.glyphs[at(p, TTEH)].meta.built.also.mark).toBe(n); const q = renameGlyph(p, at(p, n), 'myring'); expect(q.glyphs[at(q, TTEH)].meta.built.also.mark).toBe('myring');
  });
});
describe('colours', () => {
  const colours = async () => { let p = ensurePalette(await make([0x41])); p = setPalettes(p, [['#111111FF', '#222222FF', '#333333FF', '#444444FF']]); const i = at(p, 0x41); p = setOutline(p, i, { contours: [box(0, 0, 100, 100)] }); const n = p.glyphs[i].name; return { p: setColorLayers(p, i, [{ glyph: n, color: 0 }, { glyph: n, color: 2 }]), i, n }; };
  it('a gradient belongs to its layer, also when two show the same glyph, and keeps its end colour', async () => {
    const { p, i, n } = await colours(); const q = setLayerPaint(p, i, n, { kind: 'linear', to: 3, angle: 0 }, 0); const [a, b] = colorLayersOf(q, i); expect(a.paint.to).toBe(3); expect(b.paint?.to).toBeUndefined();
    const r = removePaletteColor(q, 1); expect(palettesOf(r)[0][colorLayersOf(r, i)[0].paint.to].slice(0, 7)).toBe('#444444');
  });
});
it('one glyph gets cut, two get cut', async () => {
  const say = async (k) => { let p = await make([0x41, 0x42]); [0x41, 0x42].slice(0, k).forEach((cp) => { p = setOutline(p, at(p, cp), { contours: [box(0, 0, 300, p.hhea.ascender - 1)] }); }); p = { ...p, hhea: { ...p.hhea, ascender: 1000, descender: -300 }, os2: { ...p.os2, usWinAscent: 1000, usWinDescent: 300, sTypoAscender: 1000, sTypoDescender: -300 } }; [0x41, 0x42].slice(0, k).forEach((cp) => { p = setOutline(p, at(p, cp), { contours: [box(0, 0, 300, 990)] }); }); return checkProject(p).find(x => x.id === 'lh1-clip')?.title; };
  expect(await say(1)).toBe('1 glyph gets cut with line-height: 1'); expect(await say(2)).toBe('2 glyphs get cut with line-height: 1');
});
