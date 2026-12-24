// Bugs found in the third round, in the engine: rules that wait for drawings, conjuncts, joining
// forms and the forms other scripts need. Shaped with HarfBuzz as a browser would.
import { beforeAll, describe, expect, it } from 'vitest';
import * as opentype from 'opentype.js';
import { createFont, makeMonospaced, widthGrid } from '../src/fontlab/engine/newFont.js';
import { addGlyph } from '../src/fontlab/engine/edits.js';
import { compileProject } from '../src/fontlab/engine/project.js';
import { undrawnOutputs } from '../src/fontlab/engine/rules.js';
import { projectToFea, parseFea } from '../src/fontlab/engine/fea.js';
import { setKerning } from '../src/fontlab/engine/kerning.js';
import { checkProject } from '../src/fontlab/engine/health.js';
import { autoSides } from '../src/fontlab/engine/autoSides.js';
import { layoutPreset, newPart, makeConjuncts } from '../src/fontlab/engine/conjunctBuilder.js';
import { followAll } from '../src/fontlab/engine/follow.js';
import { setOutline } from '../src/fontlab/engine/edits.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { addMaster, glyphMasterStatus, setMasterGlyph } from '../src/fontlab/engine/masters.js';
import { addInkAxis } from '../src/fontlab/engine/inkAxis.js';
import { makeFigures, makeSmallCaps } from '../src/fontlab/engine/generators.js';
import { makeForms, makeWordForms } from '../src/fontlab/engine/variants.js';
import { traceToContours } from '../src/fontlab/engine/autotrace.js';
import { inkSpans } from '../src/fontlab/engine/stems.js';
import { parseSvgName } from '../src/fontlab/engine/ligature.js';
import { readSaved } from '../src/fontlab/engine/savedData.js';
import { getHarfBuzz } from '../src/utils/hb.js';

const box = (x0, y0, x1, y1) => [[{ x: x0, y: y0, on: true }, { x: x0, y: y1, on: true }, { x: x1, y: y1, on: true }, { x: x1, y: y0, on: true }]];
let hb; beforeAll(async () => { hb = await getHarfBuzz(); await loadPathOps(); });
/** A font of a text's characters, letters drawn as boxes, a–z and A–Z under their own names. */
const font = async (text) => {
  const p = await createFont({ family: 'T', metrics: { ascender: 800, descender: -200, lineGap: 0, xHeight: 500, capHeight: 700 }, cps: [...new Set([...text].map(c => c.codePointAt(0)))], opentype });
  return { ...p, glyphs: p.glyphs.map((g) => { const cp = g.unicodes[0]; if (!cp || cp === 0x20 || cp === 0x200D || cp === 0x200C) return g; const mark = /\p{Mn}/u.test(String.fromCodePoint(cp)); return { ...g, name: cp > 32 && cp < 127 ? String.fromCodePoint(cp) : g.name, advance: mark ? 0 : 500, contours: mark ? box(-200, 600, -100, 700) : box(50, 0, 450, 500) }; }) };
};
const shaped = (p, text) => { const b = new hb.Buffer(); b.addText(text); b.guessSegmentProperties(); hb.shape(new hb.Font(new hb.Face(new hb.Blob(compileProject(p)))), b); const at = b.getGlyphPositions(); return b.getGlyphInfos().map((x, i) => ({ name: p.glyphs[x.codepoint].name, dx: at[i].xOffset, adv: at[i].xAdvance })); };
const names = (p, text) => shaped(p, text).map(x => x.name).join(' ');
const nm = (p, ch) => p.glyphs.find(g => g.unicodes.includes(ch.codePointAt(0))).name;
const ink = (p, name) => ({ ...p, glyphs: p.glyphs.map(g => (g.name === name ? { ...g, contours: box(0, 0, 300, 300) } : g)) });

describe('rules that wait for a drawing', () => {
  it('goes on to a drawn conjunct past a step that is not drawn (2052)', async () => {
    let p = await font('কষ্'); p = addGlyph(addGlyph(p, { name: 'ka.half', advance: 300 }), { name: 'k_ssa', advance: 700, contours: box(0, 0, 600, 500) });
    p = { ...p, rules: [{ kind: 'sub', feature: 'half', input: [nm(p, 'ক'), nm(p, '্')], output: 'ka.half' }, { kind: 'sub', feature: 'pres', input: ['ka.half', nm(p, 'ষ')], output: 'k_ssa' }] };
    expect(names(p, 'ক্ষ')).toBe('k_ssa'); expect(names(ink(p, 'ka.half'), 'ক্ষ')).toBe('k_ssa');
    expect(names(p, 'ক্ক')).not.toContain('half');
    let q = await font('fi'); q = addGlyph(addGlyph(q, { name: 'f_f' }), { name: 'f_f_i', advance: 700, contours: box(0, 0, 600, 500) });
    q = { ...q, rules: [{ kind: 'sub', feature: 'liga', input: ['f', 'f'], output: 'f_f' }, { kind: 'sub', feature: 'liga', input: ['f_f', 'i'], output: 'f_f_i' }] };
    expect(names(q, 'ffi')).toBe('f_f_i'); expect(names(q, 'ff')).toBe('f f');
    // a step that acts only when asked for is not skipped over
    q = { ...q, rules: [{ kind: 'sub', feature: 'smcp', input: ['f'], output: 'f_f' }, { kind: 'sub', feature: 'calt', input: ['f_f'], output: 'f_f_i' }] };
    expect(names(q, 'f')).toBe('f');
  });
  it('keeps the letters in every other kind of rule too (2055)', async () => {
    let p = await font('abc '); p = ['a.x', 'a.y', 'b.end', 'a.2', 'a.3'].reduce((q, name) => addGlyph(q, { name, advance: 500 }), p);
    const edge = { kind: 'edge', where: 'end', feature: 'calt', pairs: [['b', 'b.end']], input: ['b'], output: '' };
    const cycle = { kind: 'cycle', feature: 'calt', sets: [['a', 'a.2', 'a.3']], input: ['a'], output: '' };
    const ctx = { kind: 'ctx', feature: 'calt', backtrack: [], input: [['a', 'c']], lookahead: [['b']], output: ['a.x', 'b'] };
    const many = { kind: 'sub', feature: 'ccmp', input: ['a'], output: 'a.x', outputs: ['a.x', 'a.y'] };
    const alt = { kind: 'alt', feature: 'salt', input: ['a'], alternates: ['a.2', 'a.3'] };
    const go = (rules, text) => names({ ...p, rules }, text);
    expect(go([edge], 'ab')).toBe('a b'); expect(go([cycle], 'aa')).toBe('a a'); expect(go([ctx], 'ab')).toBe('a b'); expect(go([ctx], 'cb')).toBe('b b'); expect(go([many], 'a')).toBe('a');
    expect([...undrawnOutputs({ ...p, rules: [edge, cycle, ctx, many, alt] })].sort()).toEqual(['a.2', 'a.3', 'a.x', 'a.y', 'b.end']);
    p = ink(ink(ink(p, 'b.end'), 'a.3'), 'a.y');
    expect(go([edge], 'ab')).toBe('a b.end'); expect(go([cycle], 'aa')).toBe('a a.3'); expect(go([many], 'a')).toBe('a.x a.y');
  });
});

describe('fonts on a grid', () => {
  it('keeps the half and full widths of a monospaced font for ideographs (2053)', async () => {
    const kanji = Array.from({ length: 60 }, (_, i) => String.fromCodePoint(0x4E00 + i)).join('');
    let p = makeMonospaced(await font(`${kanji}abcdefghijklmno`), 1000);
    p = { ...p, glyphs: p.glyphs.map(g => (g.unicodes[0] >= 0x61 && g.unicodes[0] <= 0x7A ? { ...g, advance: 500 } : g)) };
    expect(widthGrid(p).fit(500)).toBe(500); expect(widthGrid(p).fit(480)).toBe(1000);
    expect(checkProject(p).some(x => x.id === 'mono-width')).toBe(false);
    const a = p.glyphs.findIndex(g => g.name === 'a'); expect(autoSides(p, [a]).project.glyphs[a].advance).toBe(500);
  });
});

describe('conjuncts from their letters', () => {
  it('stacks what stands before a small last letter (2056)', () => {
    const b = { xMin: 0, xMax: 500, yMin: 0, yMax: 700 }; const at = layoutPreset(['a', 'b', 'c'].map(newPart), [b, b, b], 'after');
    expect(Math.abs(at[0].x - at[1].x)).toBeLessThan(2); expect(at[0].y).toBeGreaterThan(at[1].y + 200); expect(at[2].x).toBeGreaterThan(at[0].x + 300);
  });
  it('builds a letter’s conjuncts again without measuring every other letter (2051)', async () => {
    const letters = 'কখগঘচছজঝটঠডণতথদধনপফবভমযরলশষসহ'; const p = await font(`${letters}্`);
    const { project } = makeConjuncts(p, [...letters].map(c => `ক্${c}`)); const ka = project.glyphs.findIndex(g => g.unicodes.includes(0x995));
    const moved = setOutline(project, ka, { contours: box(40, 0, 450, 500) }); const t = performance.now(); const q = followAll(project, moved);
    expect(q.glyphs.filter((g, i) => g !== project.glyphs[i]).length).toBeGreaterThan(25); expect(performance.now() - t).toBeLessThan(1500);
  });
});

describe('kerning in right-to-left text (2041)', () => {
  it('moves the first letter in the font and says so in feature code, which reads back', async () => {
    let p = await font('ראAV'); const [r, a] = ['ר', 'א'].map(c => nm(p, c)); p = setKerning(p, { [`${r}|${a}`]: -60, 'A|V': -40 });
    expect(shaped(p, 'רא').find(x => x.name === r)).toMatchObject({ dx: -60, adv: 440 }); expect(shaped(p, 'AV')[0]).toMatchObject({ dx: 0, adv: 460 });
    const code = projectToFea(p); expect(code).toContain(`pos ${r} ${a} <-60 0 -60 0>;`); expect(code).toContain('pos A V -40;');
    const back = parseFea(code, p); expect(back.problems).toEqual([]); expect(back.kerning).toEqual({ [`${r}|${a}`]: -60, 'A|V': -40 });
  });
});

describe('fonts with other masters', () => {
  const withBold = async (text) => { const p = await font(text); const at = addMaster(p, { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', name: 'Weight', default: 400 } }).project; return at.glyphs.reduce((q, g, i) => (g.contours.length && g.unicodes.length ? setMasterGlyph(q, i, 'Bold', { contours: g.contours.map(c => c.map(pt => ({ ...pt, x: pt.x > 200 ? pt.x + 60 : pt.x }))), advance: 560 }) : q), at); };
  it('keeps them varying when an expressive axis is added (2070)', async () => {
    let p = await withBold('ab'); const a = p.glyphs.findIndex(g => g.name === 'a');
    // a round of curves without the points between them
    const ring = (k) => [[[0, 0], [0, 400], [k, 400], [k, 0]].map(([x, y]) => ({ x, y, on: false }))];
    p = setMasterGlyph(setOutline(p, a, { contours: ring(400) }), a, 'Bold', { contours: ring(460), advance: 560 });
    const q = addInkAxis(p, 'flourish').project; expect(glyphMasterStatus(q, a)).toEqual({ Bold: 'same', Flourish: 'same' });
  });
  it('draws generated forms in every master (2072)', async () => {
    const p = await withBold('HABab01'); const all = p.glyphs.flatMap((g, i) => (/^[ab]$/.test(g.name) ? [i] : []));
    [makeSmallCaps(p), makeFigures(p), makeForms(p, all, { count: 1 }), makeWordForms(p, all, 'end')].forEach(({ project }) => {
      const added = project.glyphs.map((g, i) => i).slice(p.glyphs.length); expect(added.length).toBeGreaterThan(1);
      added.forEach((i) => { expect(glyphMasterStatus(project, i)).toEqual({ Bold: 'same' }); expect(project.glyphs[i].meta.masters.Bold.advance).toBeGreaterThan(project.glyphs[i].advance); });
    });
  });
});

describe('a damaged project (2126)', () => {
  const rules = Array.from({ length: 9 }, (_, i) => ({ kind: 'sub', feature: 'liga', input: ['a', `b${i}`], output: `c${i}` }));
  const saved = { v: 3, rules, anchors: [{ id: 't', name: 'top', kind: 'base', marks: { x: [1, 2] }, bases: { a: [3, 4] } }], design: { version: 3, groups: { '@kern1.A': ['A'] }, notes: 'hello', kerning: { 'A|V': -40, 'A|W': -30, 'T|o': -50 } }, meta: { a: { note: 'one' }, b: { metrics: { l: 'a' } } }, state: { n: 3, names: { 1: 'ক', 2: 'খ' }, removed: [2], had: {}, edited: [1], outlines: {} } };
  const read = (from, to) => readSaved(new TextEncoder().encode(JSON.stringify(saved).replace(from, to)));
  it('keeps what is whole and says what is lost', () => {
    expect(read('', '')).toEqual({ data: saved, lost: [] });
    const a = read('"b3"', '{{b3"'); expect(a.data.rules).toEqual(rules.filter((r, i) => i !== 3)); expect(a.data.design).toEqual(saved.design); expect(a.data.state).toEqual(saved.state); expect(a.lost).toEqual(['1 rule or more']);
    const b = read('"A|W":-30', '"A|W":-{0'); expect(b.data.design).toEqual({ ...saved.design, kerning: { 'A|V': -40, 'T|o': -50 } }); expect(b.lost.join()).toContain('kerning'); expect(b.data.meta).toEqual(saved.meta);
    const c = read('{"note":"one"}', '{"note:"one"}'); expect(c.data.meta).toEqual({ b: saved.meta.b }); expect(c.data.rules).toHaveLength(9); expect(c.lost).toHaveLength(1);
    expect(readSaved(new Uint8Array([1, 2, 3])).lost.length).toBeGreaterThan(1);
  });
});

describe('tracing (2057)', () => {
  it('keeps a long side straight that begins at a corner and ends in a round', () => {
    // a stem of 60 × 420 pixels: sharp at the foot, rounded at the top, with an arm that leaves it at an acute angle
    const w = 260; const h = 440; const mask = new Uint8Array(w * h); const R = 14;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const inStem = x >= 150 && x < 210 && y >= 10 && y < 430; const dx = x < 150 + R ? 150 + R - x : x > 209 - R ? x - (209 - R) : 0; const dy = y < 10 + R ? 10 + R - y : 0;
      const arm = y < 430 && y > 60 && x < 180 && Math.abs((x - 20) * 2.6 - (y - 60)) < 60 && x > 10;
      if ((inStem && (!dx || !dy || dx * dx + dy * dy <= R * R)) || arm) mask[y * w + x] = 1;
    }
    const cs = traceToContours(mask, w, h, { x: 0, y: 0, width: w * 2, height: h * 2 });
    for (let y = 80; y < 800; y += 40) { const spans = inkSpans(cs, 'x', y); expect(Math.abs(spans[spans.length - 1][1] - 420)).toBeLessThan(3); }
  });
});

describe('names of picture files (2122)', () => {
  it('tells capitals beside small letters, and signs by name', () => {
    const cp = (n) => String.fromCodePoint(parseSvgName(n).cp ?? 0x3F3F);
    expect(['A_.jpg', 'A (1).jpg', 'capital a.jpg', 'small_B.png', 'question.jpg', 'Full stop.png', 'ক (1).jpg', 'at.svg'].map(cp).join('')).toBe('AAAb?.ক@');
    expect(parseSvgName('constructor.svg')).toEqual({ name: 'constructor' }); expect(parseSvgName('f_i.svg')).toEqual({ name: 'f_i' });
  });
});
