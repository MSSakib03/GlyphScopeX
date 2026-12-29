// Conjuncts and joined letters where they meet layers, other masters and deleted glyphs: faults found in the deep audit, round 3, area 7.
import { describe, it, expect, beforeAll } from 'vitest';
import * as opentype from 'opentype.js';
import { createFont } from '../src/fontlab/engine/newFont.js';
import { SCRIPT_BY_ID } from '../src/fontlab/engine/scripts.js';
import { compileProject, resolveContours } from '../src/fontlab/engine/project.js';
import { exactBounds } from '../src/fontlab/engine/outline.js';
import { clearGlyphs, setOutline } from '../src/fontlab/engine/edits.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { followAll } from '../src/fontlab/engine/follow.js';
import { addLayer, layersOf, setContoursOfLayer, setLayer } from '../src/fontlab/engine/layers.js';
import { addMaster, masterProjects, setMasterGlyph } from '../src/fontlab/engine/masters.js';
import { conjunctGlyph, makeConjuncts, refreshConjuncts } from '../src/fontlab/engine/conjunctBuilder.js';
import { makeClusterForms } from '../src/fontlab/engine/conjuncts.js';
import { makeLigatures, planLigatures } from '../src/fontlab/engine/ligature.js';
import { joinedLigature, makeJoiningForms, makeLamAlef } from '../src/fontlab/engine/joining.js';
import { cursiveForms, joinDefaults, joinedLetters, joinedRules } from '../src/fontlab/engine/cursive.js';
import { placeMarks } from '../src/fontlab/engine/anchors.js';
import { applyFea, parseFea, projectToFea } from '../src/fontlab/engine/fea.js';
import { projectToUfo } from '../src/fontlab/engine/ufo.js';
import { cutAt } from '../src/studio/cutAt.js';
import { getHarfBuzz } from '../src/utils/hb.js';

const parseCff = (b) => opentype.parse(b); const cpsOf = (s) => [...new Set([...s].map(c => c.codePointAt(0)).filter(c => c !== 32))];
const box = (x0, y0, x1, y1) => [[x0, y0], [x0, y1], [x1, y1], [x1, y0]].map(([x, y]) => ({ x, y, on: true }));
/** A font of these characters, a box for each; marks have no width. */
const boxes = async (text) => { const p = await createFont({ family: 'T', upm: 1000, metrics: { ...SCRIPT_BY_ID.Latn.metrics }, cps: cpsOf(text), opentype, parseCff }); return { ...p, glyphs: p.glyphs.map((g, i) => (!i || !g.unicodes.length ? g : { ...g, contours: [box(50, 0, 450, 500)], advance: /\p{Mn}/u.test(String.fromCodePoint(g.unicodes[0])) ? 0 : 500 })) }; };
const at = (p, c) => p.glyphs.findIndex(g => !g.removed && g.unicodes.includes(c.codePointAt(0))); const named = (p, n) => p.glyphs.findIndex(g => !g.removed && g.name === n);
const change = (p, i, fn) => followAll(p, { ...p, glyphs: p.glyphs.map((g, k) => (k === i ? fn(g) : g)) });
const withLayer = (g, shape, look = {}) => { const x = addLayer(g, { kind: 'ink' }); const { id } = layersOf(x).filter(l => l.kind === 'ink').at(-1); return setLayer(setContoursOfLayer(x, id, [shape]), id, look); };
const lookOfTop = (g, look) => setLayer(g, layersOf(g).filter(l => l.kind === 'ink').at(-1).id, look);
const BOLD = { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', name: 'Weight', default: 400 } };
/** The same font with a Bold whose letters are 700 wide. */
const withBold = (p) => p.glyphs.reduce((q, g, i) => (i && g.unicodes.length && g.contours.length ? setMasterGlyph(q, i, 'Bold', { contours: [box(20, 0, 680, 500)], advance: 700 }) : q), addMaster(p, BOLD).project);
/** The width of a glyph in the Bold and where the ink of its shapes begins. */
const inBold = (p, gid) => { const m = masterProjects(p)[1]; return [m.glyphs[gid].advance, ...resolveContours(m, gid).map(c => exactBounds([c]).xMin)]; };
let hb; const shaper = (p) => { const f = new hb.Font(new hb.Face(new hb.Blob(compileProject(p)))); return (t) => { const buf = new hb.Buffer(); buf.addText(t); buf.guessSegmentProperties(); hb.shape(f, buf); return buf.getGlyphInfos().map(g => p.glyphs[g.codepoint]?.name); }; };
beforeAll(async () => { hb = await getHarfBuzz(); await loadPathOps(); });

describe('letters with layers', () => {
  it('a conjunct is made of them as the font has them, and follows when a layer is cut out or left out', async () => {
    const b = await boxes('কত্'); const t = at(b, 'ত'); const p0 = change(b, t, g => withLayer(g, box(600, 0, 1000, 200))); const p = makeConjuncts(p0, ['ক্ত'], { preset: 'side' }).project; const id = conjunctGlyph(p, 'ক্ত'); const right = (q) => exactBounds(q.glyphs[id].contours).xMax;
    const out = change(p, t, g => lookOfTop(g, { out: false })); expect(right(out)).toBeLessThan(right(p) - 300); expect(right(makeConjuncts(out, ['ক্ত'], { preset: 'side', force: true }).project)).toBe(right(out)); expect(right(change(out, t, g => lookOfTop(g, { out: true })))).toBe(right(p));
    const holed = change(makeConjuncts(b, ['ক্ত'], { preset: 'side' }).project, t, g => withLayer(g, box(150, 100, 350, 400), { mode: 'cut' })); const cs = holed.glyphs[conjunctGlyph(holed, 'ক্ত')].contours; expect(cs).toHaveLength(2);
    const x = Math.round((exactBounds([cs[1]]).xMin + exactBounds([cs[1]]).xMax) / 2); expect(x).toBeGreaterThan(500); // the hole of the second letter
  });
  it('so do the places of marks', async () => {
    const b = await boxes('a\u0301'); const a = at(b, 'a'); const p = change(followAll(b, placeMarks(b, ['Latn']).project), a, g => withLayer(g, box(150, 600, 350, 800))); const top = (q) => Math.max(...q.anchors.map(c => c.bases?.[q.glyphs[a].name]?.[1] ?? 0));
    expect(top(p)).toBeGreaterThan(800); expect(top(change(p, a, g => lookOfTop(g, { out: false })))).toBeLessThan(600);
  });
});

describe('glyphs that were deleted', () => {
  it('one letter that is deleted does not stop the others from joining, in the font and in the code of a UFO', async () => {
    let p = await boxes('abcde'); p = makeLigatures(p, planLigatures(p, 'ab ce')).project; p = cursiveForms(p, joinedLetters(p), joinDefaults(p)).project; const want = ['uni0061.init', 'uni0062.medi', 'uni0064.medi', 'uni0065.fina'];
    const q = followAll(p, clearGlyphs(p, [at(p, 'c')])); expect(shaper(q)('abde')).toEqual(want); expect(shaper(followAll(p, clearGlyphs(p, [named(p, 'uni0063.medi')])))('abde')).toEqual(want);
    const { data } = projectToUfo(q).files.find(f => f.path.endsWith('features.fea')); expect(data).toContain('uni0061_uni0062'); expect(data).toContain("sub [uni0061 uni0062 uni0064 uni0065 "); expect(data).not.toMatch(/uni0063(?!\.)|uni0063_/);
  });
  it('a letter of Myanmar without its form below does not stop the tall sign and the short tail', async () => {
    const f = makeClusterForms(await boxes('ကခနပု္'), 'Mymr').project; const p = { ...f, glyphs: f.glyphs.map((g, i) => (i && !g.unicodes.length ? { ...g, components: [], contours: [box(0, -300, 200, 0)] } : g)) }; const q = clearGlyphs(p, [named(p, `${p.glyphs[at(p, 'ပ')].name}.below`)]);
    ['န္က', 'က္ခု'].forEach(t => expect(shaper(q)(t), t).toEqual(shaper(p)(t))); expect(shaper(q)('က္ခု').at(-1)).toMatch(/\.tall$/);
  });
  it('a reph that is cleared goes from its conjuncts', async () => {
    const f = makeClusterForms(await boxes('করত্'), 'Beng', { essential: true }).project; const reph = f.glyphs.findIndex(g => /\.reph$/.test(g.name)); const p0 = change(f, reph, g => ({ ...g, components: [], contours: [box(-300, 700, -100, 850)] })); const p = makeConjuncts(p0, ['র্ক']).project; const id = conjunctGlyph(p, 'র্ক');
    const q = change(p, reph, g => ({ ...g, contours: [] })); expect(q.glyphs[id].contours).not.toEqual(p.glyphs[id].contours); expect(refreshConjuncts(q).glyphs[id].contours).toEqual(q.glyphs[id].contours);
  });
});

describe('joined writing', () => {
  it('goes on under an accent that is typed after its letter', async () => {
    let p = await boxes('abc\u0301'); p = cursiveForms(p, joinedLetters(p), joinDefaults(p)).project; expect(shaper(p)('ab\u0301c')).toEqual(['uni0061.init', 'uni0062.medi', 'uni0301', 'uni0063.fina']);
  });
  it('is still known as joined writing after its features were applied as code', async () => {
    let p = await boxes('abc'); p = cursiveForms(p, joinedLetters(p), joinDefaults(p)).project; const q = applyFea(p, parseFea(projectToFea(p), p)); expect(joinedRules(q)).toEqual(joinedRules(p));
  });
});

describe('widths of what is made of other letters', () => {
  it('a joining form that is still a copy gets the width of its letter, and a ligature on it follows', async () => {
    const b = await boxes('بلا'); const p = makeLamAlef(makeJoiningForms(b).project).project; const beh = at(p, 'ب'); const lam = at(p, 'ل'); const wide = (g) => ({ ...g, contours: [box(50, 0, 750, 500)], advance: 800 });
    const q = change(p, beh, wide); ['init', 'medi', 'fina'].forEach(f => expect(q.glyphs[named(q, `uni0628.${f}`)].advance).toBe(800));
    const pair = change(p, lam, wide); expect(pair.glyphs[named(pair, 'uni0644_uni0627')].advance).toBe(1300);
    const own = change(p, named(p, 'uni0628.init'), g => ({ ...g, advance: 620 })); const r = change(own, beh, wide); expect(r.glyphs[named(r, 'uni0628.init')].advance).toBe(620); expect(r.glyphs[named(r, 'uni0628.medi')].advance).toBe(800); // (set by hand: it stays)
  });
  it('a half form and a form below keep their share of it', async () => {
    const p = makeClusterForms(await boxes('कत्'), 'Deva').project; const q = change(p, at(p, 'क'), g => ({ ...g, advance: 800 })); expect(q.glyphs[named(q, 'uni0915.half')].advance).toBe(560);
    const k = makeClusterForms(await boxes('ကခ္'), 'Mymr').project; const l = change(k, at(k, 'က'), g => ({ ...g, advance: 800 })); expect(l.glyphs[named(l, 'uni1000.below')].components[0].dx).toBe(-640);
  });
  it('new forms and ligatures stand right in the other masters too, and follow the letters there', async () => {
    const l = withBold(await boxes('fi')); const { project: fi, gids } = makeLigatures(l, planLigatures(l, 'fi')); expect(inBold(fi, gids[0])).toEqual([1400, 20, 720]);
    const b = withBold(await boxes('بلام')); const p = joinedLigature(makeLamAlef(makeJoiningForms(b).project).project, 'بم').project; expect(inBold(p, named(p, 'uni0628.init'))).toEqual([700, 20]);
    ['uni0644_uni0627', 'uni0644_uni0627.fina', 'uni0628_uni0645'].forEach(n => expect(inBold(p, named(p, n)), n).toEqual([1400, 20, 720]));
    const q = followAll(p, setMasterGlyph(p, at(p, 'ا'), 'Bold', { contours: [box(20, 0, 280, 500)], advance: 300 })); expect(inBold(q, named(q, 'uni0644_uni0627'))).toEqual([1000, 20, 320]); expect(q.glyphs[named(q, 'uni0644_uni0627')].advance).toBe(1000);
  });
  it('a form that is drawn at last is not empty in a Bold that was made from the letters', async () => {
    const p = makeJoiningForms(await boxes('ب')).project; const source = { ...p, glyphs: p.glyphs.map(g => ({ ...g, ...(g.contours.length && { contours: [box(20, 0, 680, 500)] }), advance: 700 })) }; const q = addMaster(p, { ...BOLD, source }).project; const init = named(q, 'uni0628.init'); expect(inBold(q, init)).toEqual([700, 20]);
    const r = followAll(q, setOutline(q, init, { contours: [box(0, 0, 333, 500)], components: [] })); expect(inBold(r, init)).toEqual([700, 0].map((v, i) => (i ? v : r.glyphs[init].advance)));
  });
});

it('what is cut from two sides of a part never meets', () => { expect(cutAt({ b: 0.6 }, 't', 80)).toBe(0.35); expect(cutAt({ b: 0.1 }, 't', 80)).toBe(0.8); expect(cutAt(null, 'l', 30)).toBe(0.3); });
