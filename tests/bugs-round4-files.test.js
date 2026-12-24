import { beforeAll, describe, it, expect } from 'vitest';
import { autoSides } from '../src/fontlab/engine/autoSides.js';
import * as opentype from 'opentype.js';
import { roundedRectContour } from '../src/fontlab/engine/canvasOps.js';
import { placedAlike } from '../src/fontlab/engine/layoutMerge.js';
import { readKerning } from '../src/fontlab/engine/varLayout.js';
import { designspaceToProject } from '../src/fontlab/engine/glyphsFile.js';
import { addMaster, buildFromMasters, masterAsProject, mastersOf, setMasterGlyph } from '../src/fontlab/engine/masters.js';
import { addShadowLayer, colorLayersOf, setColorLayers, splitIntoColorLayers } from '../src/fontlab/engine/color.js';
import { duplicateGlyphs, renameGlyph, setNames, setOutline } from '../src/fontlab/engine/edits.js';
import { setAnchors } from '../src/fontlab/engine/anchors.js';
import { setKern, setKerning } from '../src/fontlab/engine/kerning.js';
import { compileProject, familyName, openProject } from '../src/fontlab/engine/project.js';
import { setSource } from '../src/fontlab/engine/source.js';
import { buildFontFile, defaultFileStem } from '../src/fontlab/labExport.js';
import { getHarfBuzz, layoutLine } from '../src/utils/hb.js';
import { followAll } from '../src/fontlab/engine/follow.js';
import { ufoToProject, writePlist } from '../src/fontlab/engine/ufo.js';
import { createFont } from '../src/fontlab/engine/newFont.js';

const rect = (x0, y0, x1, y1) => roundedRectContour({ x: x0, y: y0 }, { x: x1, y: y1 });

describe('automatic side bearings (3007)', () => {
  const glyph = (name, cp, contours, advance) => ({ name, unicodes: cp ? [cp] : [], contours, components: [], advance, meta: {} });
  const p = { upm: 1000, raw: {}, hhea: { ascender: 800, descender: -200 }, os2: { sxHeight: 500, sCapHeight: 700 }, source: {}, design: {},
    anchors: [{ id: 'c1', name: 'nukta', kind: 'base', marks: { dot: [0, 0] }, bases: {} }],
    glyphs: [glyph('ka', 0x995, [rect(60, 0, 440, 500)], 500), glyph('uni09B0.reph', 0, [rect(-100, 600, 0, 800)], 0), glyph('uni09B0.below', 0, [rect(-400, -200, 0, 40)], 0), glyph('dot', 0, [rect(-50, -100, 0, -50)], 0),
      glyph('uni09BF', 0x9BF, [rect(60, 0, 130, 600), rect(60, 600, 530, 700)], 190), glyph('uni09C0', 0x9C0, [rect(60, 0, 130, 600), rect(-300, 600, 130, 700)], 190), glyph('uni09C0.alt', 0, [rect(20, 0, 90, 600), rect(-340, 600, 90, 700)], 190),
      glyph('uni0995.wide', 0, [rect(0, 0, 400, 500)], 0)] };
  const ids = p.glyphs.map((_, i) => i); const x = (q, i) => [q.glyphs[i].advance, Math.min(...q.glyphs[i].contours.flat().map(o => o.x)), Math.max(...q.glyphs[i].contours.flat().map(o => o.x))];
  it('leaves a reph, a letter below and placed marks on their letters', () => {
    const { project, changed } = autoSides(p, ids);
    [1, 2, 3].forEach(i => expect(project.glyphs[i]).toBe(p.glyphs[i])); expect(changed.sort()).toEqual([4, 5, 6, 7]);
  });
  it('keeps the arch of a vowel sign over its letter, also when it runs again', () => {
    const { project } = autoSides(p, ids);
    expect([4, 5, 6].map(i => x(project, i))).toEqual([[190, 60, 530], [190, -300, 130], [190, -300, 130]]);
    expect(ids.map(i => x(autoSides(project, ids).project, i))).toEqual(ids.map(i => x(project, i)));
  });
});

describe('forms of letters in a font with much class kerning (3024)', () => {
  const u16 = (...v) => v.flatMap(x => [(x >> 8) & 255, x & 255]);
  const N1 = 130; const N2 = 240; const value = (l, r) => -((l * 7 + r) % 90) - 1; // glyphs 1…130 are kerned with 200…439
  const table = () => {
    const matrix = Array.from({ length: N1 * N2 }, (_, k) => (k % N2 ? value(Math.floor(k / N2) + 1, (k % N2) + 200) : 0));
    const cover = u16(2, 1, 1, N1, 0); const c1 = u16(2, N1 - 1, ...Array.from({ length: N1 - 1 }, (_, k) => [k + 2, k + 2, k + 1]).flat()); const c2 = u16(2, N2 - 1, ...Array.from({ length: N2 - 1 }, (_, k) => [k + 201, k + 201, k + 1]).flat());
    const at = 16 + matrix.length * 2; const pairs = [...u16(2, at, 4, 0, at + cover.length, at + cover.length + c1.length, N1, N2), ...u16(...matrix), ...cover, ...c1, ...c2];
    return new Uint8Array([...u16(1, 0, 10, 30, 44), ...u16(1, 0x4446, 0x4C54, 8), ...u16(4, 0), ...u16(0, 0xFFFF, 1, 0), ...u16(1, 0x6B65, 0x726E, 8), ...u16(0, 1, 0), ...u16(1, 4), ...u16(2, 0, 1, 8), ...pairs]);
  };
  it('kerns them as their letters, on the left and on the right', () => {
    const glyphs = Array.from({ length: 503 }, (_, i) => ({ name: `g${i}`, unicodes: [] })); const kern = (GPOS) => readKerning({ glyphs, raw: { GPOS } }, { limit: Infinity });
    const was = kern(table()); expect(was.get('g5 g300')).toBe(value(5, 300));
    const q = kern(placedAlike(table(), new Map([[500, 5], [501, 300], [502, 1]])));
    expect([q.get('g500 g300'), q.get('g5 g501'), q.get('g500 g501'), q.get('g502 g250')]).toEqual([value(5, 300), value(5, 300), value(5, 300), value(1, 250)]);
    was.forEach((v, key) => { if (q.get(key) !== v) throw new Error(key); });
  });
});

describe('a designspace with uprights and italics (3017)', () => {
  const bytes = (t) => new TextEncoder().encode(t); const deps = { createFont, opentype, parseCff: (b) => opentype.parse(b) };
  const ufo = (dir) => Object.entries({ 'metainfo.plist': writePlist({ creator: 'x', formatVersion: 3 }), 'fontinfo.plist': writePlist({ familyName: 'T', styleName: dir, unitsPerEm: 1000, ascender: 800, descender: -200 }), 'glyphs/contents.plist': writePlist({ A: 'a.glif' }), 'glyphs/a.glif': '<glyph name="A" format="2"><advance width="500"/><unicode hex="0041"/><outline/></glyph>' }).map(([k, v]) => [`${dir}.ufo/${k}`, bytes(v)]);
  it('opens the masters of one and names the others', async () => {
    const styles = [['Light', 300, 0], ['Bold', 700, 0], ['LightItalic', 300, 1], ['BoldItalic', 700, 1]]; const at = ([, w, i]) => `<location><dimension name="Weight" xvalue="${w}"/><dimension name="Italic" xvalue="${i}"/></location>`;
    const files = new Map(styles.flatMap(s => ufo(s[0])));
    files.set('T.designspace', bytes(`<designspace format="5.0"><axes><axis tag="wght" name="Weight" minimum="300" maximum="700" default="300"/><axis tag="ital" name="Italic" values="0 1" default="0"/></axes><sources>${styles.map(s => `<source filename="${s[0]}.ufo" stylename="${s[0]}">${at(s)}</source>`).join('')}</sources><instances>${styles.map(s => `<instance stylename="${s[0]}">${at(s)}</instance>`).join('')}</instances></designspace>`));
    const { project, notes } = await designspaceToProject(files, ufoToProject, deps); const { axes, all } = mastersOf(project);
    expect([axes.map(a => a.tag), all.map(m => m.name), project.design.styles.map(i => i.name)]).toEqual([['wght'], ['Light', 'Bold'], ['Light', 'Bold']]);
    expect(notes[0]).toMatch(/steps of Italic.*LightItalic, BoldItalic were left out/);
  });
});

describe('colour layers made from a letter', () => {
  const parts = (...xs) => xs.map(x => rect(x, 0, x + 80, 100)); const A = 1;
  const blank = () => createFont({ family: 'T', upm: 1000, metrics: { ascender: 800, descender: -200, xHeight: 500, capHeight: 700, lineGap: 0 }, cps: [65, 66], opentype, parseCff: (b) => opentype.parse(b) });
  const draw = (p, i, contours) => followAll(p, setOutline(p, i, { contours })); const left = (cs) => cs.map(c => Math.min(...c.map(o => o.x)));
  const layers = (p, i = A, of = (g) => g.contours) => Object.fromEntries(colorLayersOf(p, i).map(l => [l.color, left(of(p.glyphs.find(g => g.name === l.glyph)))]));
  const split = async () => splitIntoColorLayers(setOutline(await blank(), A, { contours: parts(0, 200, 400) }), A).project;
  it('are its copy’s own when the letter is duplicated (3026)', async () => {
    const p = addShadowLayer(await split(), A).project; const n = p.glyphs.length; const was = layers(p);
    const q = duplicateGlyphs(p, [A]); expect(layers(q, n)).toEqual(was);
    const moved = draw(q, n, parts(1000, 1200, 1400)); expect(layers(moved)).toEqual(was); expect(layers(moved, n)).toMatchObject({ 0: [1000], 1: [1200], 2: [1400] });
    // a project saved when both still named the same layers
    const old = { ...p, glyphs: [...p.glyphs, { ...p.glyphs[A], name: 'A.copy', unicodes: [] }] };
    const first = draw(old, A, parts(10, 210, 410)); expect(layers(first)).toMatchObject({ 0: [10] }); expect(layers(first, n)).toEqual(was);
  });
  it('go with their shapes (3027)', async () => {
    const p = await split(); const after = (...xs) => layers(draw(p, A, parts(...xs)));
    expect(after(200, 400)).toEqual({ 0: [], 1: [200], 2: [400] }); expect(after(210, 410)).toEqual({ 0: [], 1: [210], 2: [410] });
    expect(after(400, 0, 200)).toEqual({ 0: [0], 1: [200], 2: [400] }); expect(after(200, 400, 600)).toEqual({ 0: [200], 1: [400], 2: [600] });
    expect(after(-200, 0, 200, 400)).toEqual({ 0: [0], 1: [200], 2: [400], 3: [-200] });
    // a shape drawn again takes the layer left empty; a layer taken out does not come back
    expect(layers(draw(draw(p, A, parts(0, 400)), A, parts(0, 400, 220)))).toEqual({ 0: [0], 1: [220], 2: [400] });
    expect(layers(draw(setColorLayers(p, A, colorLayersOf(p, A).slice(0, 2)), A, parts(0, 200, 420)))).toEqual({ 0: [0], 1: [200] });
  });
  it('are drawn in the other masters too', async () => {
    const p = await split(); const bold = (g) => g.meta.masters.Bold.contours;
    const m = followAll(p, addMaster(p, { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', name: 'Weight', default: 400 } }).project);
    const q = followAll(m, setMasterGlyph(m, A, 'Bold', { contours: parts(5, 205, 405), advance: 600 }));
    expect(layers(q, A, bold)).toEqual({ 0: [5], 1: [205], 2: [405] }); expect(layers(q)).toEqual(layers(p));
  });
});

describe('a master from another font', () => {
  let hb; beforeAll(async () => { hb = await getHarfBuzz(); }); const parseCff = (b) => opentype.parse(b);
  const WGHT = { tag: 'wght', name: 'Weight', default: 400 }; const at = (p, c) => p.glyphs.findIndex(g => g.unicodes.includes(c.codePointAt(0)));
  const font = async (kerning, anchors) => {
    let p = await createFont({ family: 'T', upm: 1000, metrics: { ascender: 800, descender: -200, xHeight: 500, capHeight: 700, lineGap: 0 }, cps: [...'AVTab\u0301'].map(c => c.codePointAt(0)), opentype, parseCff });
    p = { ...p, glyphs: p.glyphs.map(g => (!g.unicodes.length ? g : g.unicodes[0] === 0x301 ? { ...g, name: 'acute', advance: 0, contours: [rect(-200, 600, -100, 700)] } : { ...g, name: String.fromCodePoint(g.unicodes[0]), advance: 500, contours: [rect(50, 0, 450, 500)] })) };
    return { ...setKerning(p, kerning), anchors };
  };
  const top = (acute, bases) => [{ id: 'c1', name: 'top', kind: 'base', marks: { acute }, bases }];
  const regular = () => font({ 'A|V': -50, 'A|T': -40 }, top([-150, 600], { a: [250, 520], b: [250, 720] }));
  const bold = () => font({ 'A|V': -70, 'A|T': -60 }, top([-140, 610], { a: [270, 530], b: [280, 740] }));
  /** Kerning of AV and AT, the acute on a and on b: in Bold on its own, which must be what the variable font has there. */
  const inBold = (p) => {
    const read = (buf, coords) => { const x = (t, k) => { const g = layoutLine(hb, buf, t, { fontSize: 1000, coords }).glyphs[1]; return k ? [Math.round(g.x), Math.round(-g.y) || 0] : Math.round(g.x) - 500; }; return [x('AV'), x('AT'), x('a\u0301', 1), x('b\u0301', 1)]; };
    const alone = read(compileProject(masterAsProject(p, 'Bold', { layout: true }))); const vf = compileProject(buildFromMasters(p).project);
    expect(read(vf, { wght: 700 })).toEqual(alone); expect(read(vf, { wght: 400 })).toEqual(read(compileProject(p))); return alone;
  };
  /** The project as it was saved when what was made later was not told apart. */
  const before = (p) => setSource(p, { masters: p.design.masters.map(m => ({ ...m, layout: { glyphs: m.layout.glyphs, GPOS: m.layout.GPOS } })) });
  const add = (p, source) => addMaster(p, { name: 'Bold', location: { wght: 700 }, source, axis: WGHT }).project;

  it('gets the kerning and mark places made after it came (3021)', async () => {
    let p = add(await font({}, []), await font({}, [])); p = { ...setKern(p, 'A', 'V', -80), anchors: top([-150, 600], { a: [250, 520], b: [250, 720] }) };
    const want = [-80, 0, [400, -80], [400, 120]]; expect(inBold(p)).toEqual(want);
    expect(inBold(await openProject(compileProject(p, { forStorage: true }), { parseCff }))).toEqual(want);
    // saved when that was not kept: what the master has nothing for
    expect(inBold(before(p))).toEqual(want);
  });
  it('keeps its own where nothing was changed since', async () => {
    const p = add(await regular(), await bold()); const own = [-70, -60, [410, -80], [420, 130]]; expect(inBold(p)).toEqual(own);
    const moved = setAnchors(setKern(p, 'A', 'V', -80), 'c1', 'bases', [['a', [250, 600]]]); const want = [-80, -60, [410, 0], [420, 130]];
    expect(inBold(moved)).toEqual(want); expect(inBold(setAnchors(p, 'c1', 'marks', [['acute', [-150, 560]]]))).toEqual([-70, -60, [410, -40], [420, 170]]);
    const none = setAnchors(setKern(p, 'A', 'V', 0), 'c1', 'bases', [['b', null]]); expect(inBold(none)).toEqual([0, -60, [410, -80], [500, 0]]);
    // renamed glyphs, and a font with its glyphs in another order
    expect(inBold(renameGlyph(renameGlyph(moved, at(moved, 'a'), 'alpha'), at(moved, 'V'), 'Vee'))).toEqual(want);
    const b = await bold(); const turned = { ...b, glyphs: [b.glyphs[0], ...b.glyphs.slice(1).reverse()] };
    expect(inBold(setAnchors(setKern(add(await regular(), turned), 'A', 'V', -80), 'c1', 'bases', [['a', [250, 600]]]))).toEqual(want);
  });
  it('is not kept beside the tables of the variable font (3010)', async () => {
    const p = add(await regular(), await bold()); const { project: vf } = buildFromMasters(p);
    expect(mastersOf(vf).masters).toEqual([]); expect(vf.glyphs.some(g => g.meta?.masters)).toBe(false);
    // projects made before that hold both: the masters are what is drawn on
    const both = { ...vf, design: before(p).design, glyphs: vf.glyphs.map((g, i) => ({ ...g, meta: p.glyphs[i].meta })) }; const A1 = at(both, 'A');
    const edited = setMasterGlyph(await openProject(compileProject(both, { forStorage: true }), { parseCff }), A1, 'Bold', { contours: [rect(50, 200, 450, 700)], advance: 560 });
    const file = await buildFontFile(edited); const width = (buf, wght) => Math.round(layoutLine(hb, buf, 'A', { fontSize: 1000, coords: { wght } }).width);
    expect([width(file, 400), width(file, 700)]).toEqual([500, 560]); expect(inBold(edited).slice(2)).toEqual([[410, -80], [420, 130]]);
  });
  it('makes a variable font that can stand beside the static one (3011)', async () => {
    const p = add(setNames(await regular(), { 1: 'Bahn Test', 6: 'BahnTest-Regular' }), await bold()); const vf = buildFromMasters(p).project;
    expect([familyName(vf), defaultFileStem(p), defaultFileStem(vf)]).toEqual(['Bahn Test Variable', 'BahnTest-Regular', 'Bahn-Test-Variable']);
    expect(defaultFileStem(buildFromMasters(p, { family: 'Bahn Test' }).project)).toBe('Bahn-Test-Variable');
  });
});
