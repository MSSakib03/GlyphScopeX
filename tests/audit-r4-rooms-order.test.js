// A master from a font whose glyphs stand in another order keeps all of its own table in its static font: rooms of three letters, contexts, marks, joins.
import { beforeAll, describe, expect, it } from 'vitest';
import { compileProject } from '../src/fontlab/engine/project.js';
import { setKernIn } from '../src/fontlab/engine/contextKern.js';
import { applyFea, parseFea } from '../src/fontlab/engine/fea.js';
import { addMaster, masterAsProject } from '../src/fontlab/engine/masters.js';
import { layoutInOrder } from '../src/fontlab/engine/layoutOrder.js';
import { mergeLayout, readLayout } from '../src/fontlab/engine/layoutMerge.js';
import { getHarfBuzz } from '../src/utils/hb.js';
import { boxFont, shaperOf, spelled } from './fea-font.helper.js';

let hb; let f; beforeAll(async () => { hb = await getHarfBuzz(); f = await boxFont('latn'); });
/** The same font with its glyphs in another order (.notdef stays first). */
const turned = (p) => ({ ...p, glyphs: [p.glyphs[0], ...p.glyphs.slice(1).reverse()] });
const axis = { tag: 'wght', default: 400 }; const bold = (base, source) => masterAsProject(addMaster(base, { name: 'Bold', location: { wght: 700 }, source, axis }).project, 'Bold', { layout: true });
const texts = ['T.A', 'TVA', 'T\u0301A', 'T\u0323A', 'ABA', 'aba', 'abc', 'a\u0301', 'A\u0301\u0300', 'V.T.A'];
/** What each text moves by, by glyph name. */
const moves = (p) => { const s = shaperOf(hb, compileProject(p)); return texts.map(t => s(t).map(([g, ...at]) => [p.glyphs[g].name, ...at])); };

describe('a master whose font has its glyphs in another order', () => {
  it('keeps its own room of three letters', () => {
    const [base, own] = [[-40, -16], [-100, -30]].map(v => setKernIn(f, 'T', 'period', 'A', v)); const by = (p) => shaperOf(hb, compileProject(p))('T.A').map(g => g[1]); const plain = by(f);
    expect(by(bold(base, own)).map((v, i) => v - plain[i])).toEqual([-100, -30, 0]); expect(by(bold(base, turned(own))).map((v, i) => v - plain[i])).toEqual([-100, -30, 0]);
  });
  it('keeps what the project changed since on top', () => {
    const [base, own] = [[-40, -16], [-100, -30]].map(v => setKernIn(f, 'T', 'period', 'A', v)); const p = setKernIn(addMaster(base, { name: 'Bold', location: { wght: 700 }, source: turned(own), axis }).project, 'T', 'period', 'A', [-50, -16]);
    const by = (q) => shaperOf(hb, compileProject(q))('T.A').map(g => g[1]); const plain = by(f); expect(by(masterAsProject(p, 'Bold', { layout: true })).map((v, i) => v - plain[i])).toEqual([-110, -30, 0]);
  });
  it('has every kind of rule the font has, and its own sets of marks', () => {
    const fea = `markClass [acutecomb gravecomb] <anchor 100 500> @TOP; markClass dotbelowcomb <anchor 100 0> @LOW;
      lookup far { pos A <-7 11 -20 0>; pos B <0 0 -9 0>; } far;
      feature kern { pos T A -50; pos [T V] [A B] -30; enum pos a [b c] 12; } kern;
      feature kern { lookup seen { lookupflag UseMarkFilteringSet [dotbelowcomb]; pos T' -33 dotbelowcomb A; } seen; } kern;
      feature kern { lookup past { lookupflag IgnoreMarks; ignore pos A B' A; pos [A T] B' lookup far A' lookup far; pos V period' 21 T; } past; } kern;
      feature cpsp { pos [A B T V] <5 0 10 0>; } cpsp;
      feature mark { pos base [a A] <anchor 250 520> mark @TOP <anchor 250 -10> mark @LOW; } mark;
      feature mkmk { pos mark [acutecomb gravecomb] <anchor 100 700> mark @TOP; } mkmk;`;
    const parsed = parseFea(spelled(fea), f); expect(parsed.problems || []).toEqual([]); const own = applyFea(f, parsed); const want = moves(own);
    expect(want).not.toEqual(moves(f)); expect(moves(bold(f, own))).toEqual(want); expect(moves(bold(f, turned(own)))).toEqual(want);
  });
  it('writes rules by glyph and by class again as they were', () => {
    // GPOS with a chain of format 1 and one of format 2, each calling a single adjustment
    const bytes = (...x) => Uint8Array.from(x.flatMap(n => [n >> 8 & 255, n & 255])); const id = (n) => f.glyphs.findIndex(g => g.name === n); const [T, dot, A, V, B] = ['T', 'period', 'A', 'V', 'B'].map(id);
    const by1 = bytes(1, 8, 1, 14, 1, 1, T, 1, 4, 0, 1, 2, dot, A, 1, 0, 1); // coverage at 8, the set at 14
    const at = (list) => list.slice().sort((a, b) => a - b); const cls = (list) => [2, list.length, ...at(list.map(([g]) => g)).flatMap(g => [g, g, list.find(x => x[0] === g)[1]])];
    const one = cls([[V, 1], [B, 1]]); const two = cls([[dot, 1], [T, 2]]); const cov = [1, 2, ...at([V, B])]; const c0 = 16; const c1 = c0 + cov.length * 2; const c2 = c1 + one.length * 2; const c3 = c2 + two.length * 2;
    const by2 = bytes(2, c0, c2, c1, c2, 2, 0, c3, ...cov, ...one, ...two, 1, 4, 0, 1, 1, 1, 1, 0, 1);
    const adj = bytes(1, 8, 4, 65536 - 77, 1, 3, ...at([T, V, B]));
    const base = applyFea(f, parseFea(spelled('feature kern { pos T\' -1 period A; } kern;'), f)); const raw = readBack(base); const L = readLayout(raw, 'GPOS'); const ctx = L.lookups.findIndex(l => l.type === 8); const single = L.lookups.findIndex(l => l.type === 1);
    const fix = (b) => { const c = b.slice(); c[c.length - 1] = single; return c; };
    const GPOS = mergeLayout('GPOS', null, raw, { glyphOffset: 0, expand: (type, s, li, k) => (li === ctx ? (k ? [] : [fix(by1), fix(by2)]) : li === single ? (k ? [] : [adj]) : null) });
    const own = { ...f, raw: { ...f.raw, GPOS } }; const plain = moves(f); const want = moves(own); expect(want[0][0][1] - plain[0][0][1]).toBe(-77); expect(want[9][0][1] - plain[9][0][1]).toBe(-77);
    const other = turned(f); const to = f.glyphs.map(g => other.glyphs.findIndex(x => x.name === g.name)); expect(moves({ ...other, raw: { ...other.raw, GPOS: layoutInOrder(GPOS, to) } })).toEqual(want);
  });
});
/** The GPOS table a project is written with. */
const readBack = (p) => { const b = new Uint8Array(compileProject(p)); const v = new DataView(b.buffer, b.byteOffset); for (let i = 0; i < v.getUint16(4); i++) { const r = 12 + i * 16; if (String.fromCharCode(...b.slice(r, r + 4)) === 'GPOS') return b.slice(v.getUint32(r + 8), v.getUint32(r + 8) + v.getUint32(r + 12)); } return null; };
