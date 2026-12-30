// Kerning of three glyphs: a room two letters need when a sign stands between them (contextKern.js), as HarfBuzz sets it.
import { beforeAll, describe, expect, it } from 'vitest';
import * as opentype from 'opentype.js';
import { compileProject, openProject } from '../src/fontlab/engine/project.js';
import { createFont } from '../src/fontlab/engine/newFont.js';
import { applyFea, parseFea, projectToFea } from '../src/fontlab/engine/fea.js';
import { contextLookups, dropContext, kernInFor, roomsIn, setKernIn } from '../src/fontlab/engine/contextKern.js';
import { dropKernGroup, flattenKerning, setKern } from '../src/fontlab/engine/kerning.js';
import { renameInSource, setKernGroup } from '../src/fontlab/engine/source.js';
import { addMaster, buildFromMasters, masterAsProject, placesResized } from '../src/fontlab/engine/masters.js';
import { projectToUfo, ufoToProject } from '../src/fontlab/engine/ufo.js';
import { getHarfBuzz } from '../src/utils/hb.js';
import { layoutThree, threeOf, threeRows } from '../src/studio/kernThree.js';
import { layoutWord } from '../src/studio/kernPairs.js';
import { boxFont, shaperOf } from './fea-font.helper.js';

const parseCff = (b) => opentype.parse(b); const fonts = {}; let hb;
beforeAll(async () => { hb = await getHarfBuzz(); for (const s of ['latn', 'beng', 'arab']) fonts[s] = await boxFont(s); });
const shape = (p, text, ...how) => shaperOf(hb, compileProject(p))(text, ...how); const id = (p, n) => p.glyphs.findIndex(g => g.name === n);
/** How much further or nearer each glyph is than in the font without: by advance. */
const more = (p, bare, text) => { const a = shape(p, text); const b = shape(bare, text); expect(a.map(g => g[0])).toEqual(b.map(g => g[0])); return a.map((g, i) => g[1] - b[i][1]); };

describe('kerning with a sign between', () => {
  it('is on top of the pairs, on either side of the sign, and only where the three stand together', () => {
    const base = setKern(fonts.latn, 'T', 'period', -20); const p = setKernIn(base, 'T', 'period', 'A', [-40, -15]);
    expect(more(p, base, 'T.A')).toEqual([-40, -15, 0]); expect(more(p, base, 'T.V.A TA')).toEqual([0, 0, 0, 0, 0, 0, 0, 0]); expect(more(p, fonts.latn, 'T.A')).toEqual([-60, -15, 0]);
    // the letter that ends one is the first of the next
    const q = setKernIn(p, 'A', 'period', 'V', [-7, 9]); expect(more(q, base, 'T.A.V')).toEqual([-40, -15, -7, 9, 0]);
    const over = setKernIn(q, 'period', 'A', 'period', [5, 6]); expect(more(over, base, 'T.A.V')).toEqual([-40, -15 + 5, -7 + 6, 9, 0]);
  });

  it('goes to the kerning groups of the letters, with exceptions, and 0 keeps a wider one out', () => {
    let p = setKernGroup(setKernGroup(fonts.latn, 'T', 'left', 'T'), 'V', 'left', 'T'); p = setKernGroup(setKernGroup(p, 'A', 'right', 'A'), 'a', 'right', 'A');
    p = setKernIn(p, 'T', 'period', 'A', [-40, -20]); expect(Object.keys(p.design.kernIn)).toEqual(['@kern1.T|period|@kern2.A']);
    const bare = dropContext(p, '@kern1.T|period|@kern2.A'); expect(bare.design.kernIn).toBeUndefined();
    expect(more(p, bare, 'V.a')).toEqual([-40, -20, 0]); const one = setKernIn(p, 'V', 'period', 'a', [-5, 0], { exception: true }); expect(more(one, bare, 'V.a')).toEqual([-5, 0, 0]); expect(more(one, bare, 'V.A')).toEqual([-40, -20, 0]);
    const none = setKernIn(p, 'V', 'period', 'a', [0, 0], { exception: true }); expect(more(none, bare, 'V.a')).toEqual([0, 0, 0]); expect(more(none, bare, 'T.a')).toEqual([-40, -20, 0]);
    // changed where it comes from; taken away with 0
    expect(setKernIn(p, 'V', 'period', 'a', [-1, -2]).design.kernIn).toEqual({ '@kern1.T|period|@kern2.A': [-1, -2] }); expect(setKernIn(p, 'V', 'period', 'a', [0, 0]).design.kernIn).toBeUndefined();
    expect(dropKernGroup(p, '@kern1.T').design.kernIn).toEqual({});
  });

  it('kerns two Bengali letters by the vowel sign on the first, all of it between the letters', () => {
    const base = setKern(fonts.beng, 'uni0995', 'uni099F', 0); const p = setKernIn(setKern(base, 'uni0995', 'uni09A4', -10), 'uni0995', 'uni09C1', 'uni09A4', [-30, -5]); const bare = setKern(base, 'uni0995', 'uni09A4', -10);
    expect(p.glyphs[id(p, 'uni09C1')].advance).toBe(0); expect(more(p, bare, 'কুত').reduce((a, b) => a + b, 0)).toBe(-35); expect(more(p, bare, 'কত')).toEqual([0, 0]); expect(more(p, bare, 'কুখ').every(v => !v)).toBe(true);
    // the vowel sign stays under its letter: another mark on the letter does not hide the room
    expect(more(p, bare, 'কুত').at(-1)).toBe(0); expect(layoutThree(p, ['uni0995', 'uni09C1', 'uni09A4'].map(n => id(p, n)))).toMatchObject({ mark: true, value: [-35, 0], gaps: [{ at: 0, value: -35, pair: -10 }] });
  });

  it('kerns Arabic from right to left: the first letter moves with its room', () => {
    const p = setKernIn(fonts.arab, 'uni0627', 'uni060C', 'uni0644', [-50, 12]); const at = shape(p, 'ا،ل'); const was = shape(fonts.arab, 'ا،ل');
    // (HarfBuzz gives the glyphs as they stand on the page: the last letter first)
    expect(at.map(g => g[0])).toEqual(was.map(g => g[0])); expect(at.map((g, i) => g[1] - was[i][1])).toEqual([0, 12, -50]); expect(at.map((g, i) => g[3] - was[i][3])).toEqual([0, 12, -50]);
    const lay = layoutThree(p, ['uni0627', 'uni060C', 'uni0644'].map(n => id(p, n))); let x = 0; const drawn = at.map((g) => { const to = x + g[3]; x += g[1]; return [g[0], to]; }); expect(lay.rtl).toBe(true); expect(lay.items.map(i => [i.gid, i.x]).reverse()).toEqual(drawn); expect(lay.width).toBe(x);
  });

  it('is drawn on the page as HarfBuzz sets it, in a longer word too', () => {
    const p = setKernIn(setKern(setKern(fonts.latn, 'T', 'period', -20), 'period', 'A', 7), 'T', 'period', 'A', [-40, -15]); const gids = [...'aT.Ab'].map(c => p.glyphs.findIndex(g => g.unicodes.includes(c.codePointAt(0))));
    const at = shape(p, 'aT.Ab'); let x = 0; const drawn = at.map((g) => { const to = x + g[3]; x += g[1]; return to; }); const word = layoutWord(p, gids); expect(word.items.map(i => i.x)).toEqual(drawn); expect(word.width).toBe(x); expect(word.gaps[1].value).toBe(-20); expect(roomsIn(p, gids)).toEqual([0, -40, -15, 0]);
    const lay = layoutThree(p, gids.slice(1, 4)); expect(lay.items.map(i => i.x)).toEqual(drawn.slice(1, 4).map(v => v - drawn[1])); expect(lay.gaps.map(g => [g.value, g.pair])).toEqual([[-40, -20], [-15, 7]]);
  });
});

describe('what stays with it', () => {
  const made = () => setKernIn(setKernIn(fonts.latn, 'T', 'period', 'A', [-40, -16]), 'T', 'comma', 'V', [0, 30]);
  it('goes by new names, through saving and opening, and grows with the letters', async () => {
    const p = made(); const at = id(p, 'T'); const q = renameInSource({ ...p, glyphs: p.glyphs.map((g, i) => (i === at ? { ...g, name: 'Tee' } : g)) }, 'T', 'Tee');
    expect(Object.keys(q.design.kernIn).sort()).toEqual(['Tee|comma|V', 'Tee|period|A']); expect(more(q, fonts.latn, 'T.A')).toEqual([-40, -16, 0]);
    const back = await openProject(compileProject(p, { forStorage: true }), { parseCff }); expect(back.design.kernIn).toEqual(p.design.kernIn); expect(more(back, fonts.latn, 'T.A T,V')).toEqual([-40, -16, 0, 0, 0, 30, 0]);
    expect(placesResized(p, 2).design.kernIn).toEqual({ 'T|period|A': [-80, -32], 'T|comma|V': [0, 60] });
  });
  it('leaves a font whose glyph was deleted whole, and adds nothing when there is none', () => {
    const p = made(); const gone = { ...p, glyphs: p.glyphs.map(g => (g.name === 'A' ? { ...g, removed: true, unicodes: [] } : g)) }; expect(more(gone, fonts.latn, 'T,V')).toEqual([0, 30, 0]); expect(contextLookups(fonts.latn)).toEqual([]);
    expect(flattenKerning(p).size).toBe(0);
  });
  it('is written as code and read back as the same rooms', () => {
    let p = setKernGroup(setKernGroup(made(), 'V', 'left', 'V'), 'a', 'right', 'a'); p = setKernIn(setKernIn(p, 'V', 'period', 'a', [-9, 4]), 'V', 'acutecomb', 'a', [-11, 0]); const code = projectToFea(p); expect(code).toMatch(/pos T' -40 period A;/);
    const parsed = parseFea(code, p); expect(parsed.problems).toEqual([]); const q = applyFea(p, parsed); expect(q.design.kernIn).toEqual(p.design.kernIn); expect(q.design.lookups).toBeUndefined(); expect(projectToFea(q)).toBe(code);
    // changed in the code
    expect(applyFea(p, parseFea(code.replace("T' -40", "T' -44"), p)).design.kernIn['T|period|A']).toEqual([-44, -16]);
    // what says more than a room of three stays code, and acts
    const wide = applyFea(fonts.latn, parseFea("feature kern { lookupflag IgnoreMarks; pos T' -40 period A V; } kern;", fonts.latn)); expect(wide.design.kernIn).toBeUndefined(); expect(wide.design.lookups).toHaveLength(1); expect(more(wide, fonts.latn, 'T.AV T.A')).toEqual([-40, 0, 0, 0, 0, 0, 0, 0]);
    // rooms of a glyph the font lacks are in no code, and stay
    const away = { ...p, glyphs: p.glyphs.map(g => (g.name === 'comma' ? { ...g, removed: true, unicodes: [] } : g)) }; expect(applyFea(away, parseFea(projectToFea(away), away)).design.kernIn).toEqual(p.design.kernIn);
  });
  it('goes into a UFO and comes back from one that another app changed', async () => {
    const p = made(); const { files } = projectToUfo(p); const open = async (list) => (await ufoToProject(new Map(list.map(f => [f.path, typeof f.data === 'string' ? new TextEncoder().encode(f.data) : f.data])), { createFont, opentype, parseCff })).project;
    expect((await open(files)).design.kernIn).toEqual(p.design.kernIn); const at = files.findIndex(f => f.path.endsWith('features.fea')); expect(files[at].data).toMatch(/pos T' -40 period A;/);
    const q = await open(files.map((f, i) => (i === at ? { ...f, data: f.data.replace("T' -40", "T' -41") } : f))); expect(q.design.kernIn).toEqual({ 'T|period|A': [-41, -16], 'T|comma|V': [0, 30] }); expect(more(q, fonts.latn, 'T.A')).toEqual([-41, -16, 0]);
  });
  it('is in every master and in the variable font', () => {
    const p = made(); const axis = { tag: 'wght', default: 400 }; const at = (font, wght, text) => { font.setVariations([new hb.Variation('wght', wght)]); const u = new hb.Buffer(); u.addText(text); u.guessSegmentProperties(); hb.shape(font, u); return u.getGlyphPositions().map(x => x.xAdvance); };
    const wide = (q) => ({ ...q, glyphs: q.glyphs.map(g => (g.advance ? { ...g, advance: g.advance + 100 } : g)) }); const plain = (n) => p.glyphs[id(p, n)].advance;
    // a master drawn here has the kerning of the project; so has one brought from another font, with what it had there
    [undefined, wide(fonts.latn), setKern(wide(fonts.latn), 'T', 'A', -60)].forEach((source) => {
      const two = addMaster(p, { name: 'Bold', location: { wght: 700 }, axis, ...(source && { source }) }).project; const plus = source ? 100 : 0; const later = setKernIn(two, 'T', 'period', 'V', [-22, 0]);
      const { project, report } = buildFromMasters(later, { family: 'T' }); const font = new hb.Font(new hb.Face(new hb.Blob(compileProject(project)))); expect(report.layout.skipped).toEqual([]);
      [[400, 0], [550, plus / 2], [700, plus]].forEach(([w, d]) => { expect(at(font, w, 'T.V').slice(0, 1)).toEqual([plain('T') + d - 22]); });
      expect(shape(masterAsProject(later, 'Bold', { layout: true }), 'T.V')[0][1]).toBe(plain('T') + plus - 22); expect(at(font, 400, 'T.A')[0]).toBe(plain('T') - 40);
    });
  });
  it('stays as it is in a master that brought rooms of its own, and moves there by as much as here', () => {
    const p = made(); const axis = { tag: 'wght', default: 400 }; const theirs = setKernIn(setKernIn(fonts.latn, 'T', 'period', 'A', [-100, -16]), 'T', 'comma', 'V', [0, 30]); const two = addMaster(p, { name: 'Bold', location: { wght: 700 }, axis, source: theirs }).project; const T = p.glyphs[id(p, 'T')].advance;
    const wide = (q, wght, text) => { const { project, report } = buildFromMasters(q, { family: 'T' }); const font = new hb.Font(new hb.Face(new hb.Blob(compileProject(project)))); font.setVariations([new hb.Variation('wght', wght)]); const u = new hb.Buffer(); u.addText(text); u.guessSegmentProperties(); hb.shape(font, u); return [u.getGlyphPositions()[0].xAdvance - T, report.layout.skipped.length]; };
    expect(wide(two, 700, 'T.A')).toEqual([-100, 0]); expect(wide(two, 550, 'T.A')).toEqual([-70, 0]); expect(shape(masterAsProject(two, 'Bold', { layout: true }), 'T.A').map(g => g[1])[0] - T).toBe(-100);
    const later = setKernIn(two, 'T', 'period', 'A', [-45, -16]); expect(shape(masterAsProject(later, 'Bold', { layout: true }), 'T.A')[0][1] - T).toBe(-105); expect(shape(masterAsProject(later, 'Bold', { layout: true }), 'T,V').map(g => g[1])).toEqual(shape(theirs, 'T,V').map(g => g[1]));
  });
  it('lists the rooms and finds the three letters of each', () => {
    let p = setKernGroup(setKernGroup(made(), 'T', 'left', 'T'), 'V', 'left', 'T'); p = setKernIn(p, 'V', 'period', 'A', [-1, 0]); const ids = new Map(p.glyphs.map((g, i) => [g.name, i])); const rows = threeRows(p); expect(rows.map(r => r.key)).toEqual(['@kern1.T|period|A', 'T|comma|V', 'T|period|A']);
    // (T has a room of its own, so the class is shown by V)
    expect(threeOf(p, rows[0], ids).map(i => p.glyphs[i].name)).toEqual(['V', 'period', 'A']); expect(kernInFor(p, 'T', 'period', 'A').value).toEqual([-40, -16]);
  });
});
