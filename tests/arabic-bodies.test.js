// One body and its dots, for every letter of the Arabic script that is made that way: checked against Unicode's ArabicShaping.txt.
import { beforeAll, describe, expect, it } from 'vitest';
import * as opentype from 'opentype.js';
import UCD from './arabic-shaping.json';
import DATA from '../src/data/languages.json';
import { METRIC_PRESETS, createFont } from '../src/fontlab/engine/newFont.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { setOutline } from '../src/fontlab/engine/edits.js';
import { resolveContours } from '../src/fontlab/engine/project.js';
import { exactBounds } from '../src/fontlab/engine/outline.js';
import { MARKS, buildLetters, moreLetters, recipeOf } from '../src/fontlab/engine/families.js';
import { joiningType } from '../src/fontlab/engine/joining.js';

beforeAll(() => loadPathOps());
const codes = (text) => text.split(' ').flatMap((x) => { const [a, b = a] = x.split('-').map(h => parseInt(h, 16)); return Array.from({ length: b - a + 1 }, (_, i) => a + i); });
const groupOf = new Map(Object.entries(UCD.groups).flatMap(([g, list]) => codes(list).map(cp => [cp, g])));
const made = () => moreLetters({ glyphs: [] });
const hex = (cp) => cp.toString(16).toUpperCase();

describe('the table of bodies and dots', () => {
  it('puts each letter on a body of its own joining group', () => {
    const SAME = { 'FARSI YEH': 'YEH', NYA: 'NOON', 'AFRICAN FEH': 'FEH', 'AFRICAN QAF': 'QAF', 'AFRICAN NOON': 'NOON', 'TEH MARBUTA': 'HEH', 'TEH MARBUTA GOAL': 'HEH GOAL' }; const plain = (g) => SAME[g] || g;
    const wrong = made().filter(cp => groupOf.has(cp)).filter((cp) => { const h = recipeOf(cp); return plain(groupOf.get(cp)) !== plain(groupOf.get(h.base)); }); expect(wrong.map(hex)).toEqual(['6AD']); // (ڭ is drawn on ک, as Uyghur and Moroccan fonts have it)
    expect(made().length).toBeGreaterThan(185);
  });
  it('has every letter of a language of the data that is a body with marks', () => {
    const bodies = new Set(made().map(cp => recipeOf(cp).base)); const used = new Set(Object.values(DATA).flatMap(r => [...r[0]].map(c => c.codePointAt(0))).filter(cp => groupOf.has(cp)));
    const own = [...used].filter(cp => !recipeOf(cp) && !bodies.has(cp)).sort((a, b) => a - b).map(hex);
    expect(own).toEqual(['620', '672', '676', '6AA', '6C5', '6CD', '6D5', '8AA', '8AC']); // shapes of their own, and hamzas that stand at the side
  });
  it('knows how every letter joins, as Unicode has it', () => {
    const all = Object.entries(UCD.types).flatMap(([t, list]) => codes(list).map(cp => [cp, t])); const wrong = all.filter(([cp, t]) => /\p{L}/u.test(String.fromCodePoint(cp)) && joiningType(cp) !== (t === 'C' ? 'U' : t)); expect(wrong.map(([cp, t]) => `${hex(cp)} ${t}`)).toEqual([]);
  });
  it('builds them all from the bodies and the marks: dots beside the body, other signs outside the dots, nothing on top of another', async () => {
    const cps = made(); const box = (x0, y0, x1, y1) => [[x0, y0], [x0, y1], [x1, y1], [x1, y0]].map(([x, y]) => ({ x, y, on: true }));
    let p = await createFont({ family: 'B', upm: 1000, metrics: METRIC_PRESETS.latin, cps: [...new Set(cps.map(cp => recipeOf(cp).base))], opentype, parseCff: b => opentype.parse(b) });
    p.glyphs.forEach((g, i) => { if (g.unicodes.length) p = setOutline(p, i, { contours: [box(50, 0, 450, 300)] }); });
    const first = buildLetters(p, cps); expect(first.waits.sort()).toEqual([MARKS.hamza, MARKS.hamzabelow, MARKS.madda, MARKS.bar, MARKS.damma, MARKS.alefabove, MARKS.wasla, MARKS.cross, MARKS.tah].map(m => m.label).filter(l => l !== MARKS.tah.label).sort());
    p = first.project; p.glyphs.forEach((g, i) => { if (!g.removed && !resolveContours(p, i).length && Object.values(MARKS).some(m => m.name === g.name || (m.cp && g.unicodes.includes(m.cp)))) p = setOutline(p, i, { contours: [box(0, 0, 90, 90)] }); });
    const res = buildLetters(p, cps); expect(res.waits).toEqual([]); const q = res.project; const at = (n) => q.glyphs.findIndex(g => !g.removed && g.name === n);
    const clash = []; q.glyphs.forEach((g, i) => { if (!g.meta?.built || g.meta.built.at === 'on' || g.meta.built.also?.at === 'on') return; const marks = q.glyphs[i].components.slice(1).map(c => exactBounds(resolveContours(q, c.glyph).map(l => l.map(o => ({ ...o, x: o.x + c.dx, y: o.y + c.dy }))))); marks.forEach((a, k) => marks.slice(k + 1).forEach((b) => { if (Math.min(a.xMax, b.xMax) - Math.max(a.xMin, b.xMin) > 1 && Math.min(a.yMax, b.yMax) - Math.max(a.yMin, b.yMin) > 1) clash.push(g.name); })); }); expect([...new Set(clash)]).toEqual([]);
    const marksOf = (n) => q.glyphs[at(n)].components.slice(1).map(c => ({ name: q.glyphs[c.glyph].name, y: c.dy })); const [d1, d2, t] = marksOf('uni0770.init'); expect([d1.name, d2.name, t.name]).toEqual(['dot.nuqta', 'dot.nuqta', 'smalltah.mark']); expect(t.y).toBeGreaterThan(d1.y);
    expect(marksOf('uni06CE').map(m => m.name)).toEqual(['vee.mark']); expect(marksOf('uni06CE.medi').map(m => m.name)).toEqual(['vee.mark', 'dot.nuqta', 'dot.nuqta']); expect(q.glyphs[at('uni06CE.medi')].meta.built.base).toBe('uni066E.medi');
    expect(marksOf('uni08BD')).toEqual([]); expect(marksOf('uni08BD.init')).toHaveLength(1); expect(marksOf('uni06BD').every(m => m.y > 0)).toBe(true); expect(marksOf('uni06BD.init').every(m => m.y < 0)).toBe(true);
    expect(marksOf('uni08C7.medi').map(m => m.name)).toEqual(['smalltah.mark']); expect(marksOf('uni0768').map(m => m.name)).toEqual(['dot.nuqta', 'smalltah.mark']);
  }, 60000);
});
describe('marks on real letterforms', () => {
  it('a ring hangs from the arm of kaf and gaf; a tah clears the rim of a deep bowl, and goes into the bowl of hah with two dots', async () => {
    const { default: wawoff2 } = await import('wawoff2'); const { readFileSync } = await import('node:fs'); const { openProject } = await import('../src/fontlab/engine/project.js'); const opentype = await import('opentype.js');
    const raw = new Uint8Array(await wawoff2.decompress(readFileSync('public/models/vazirmatn-arabic-400-normal.woff2'))); const p0 = await openProject(raw.buffer, { opentype, fileName: 'v' });
    const cps = [...'ګڰڻݨݯ'].map(c => c.codePointAt(0)); const p = buildLetters(p0, cps, { redo: true }).project;
    const boxes = (c) => { const g = p.glyphs.find(x => x.unicodes.includes(c.codePointAt(0))); return g.components.map(k => { const b = exactBounds(resolveContours(p, k.glyph)); return { y0: b.yMin + k.dy, y1: b.yMax + k.dy, x1: b.xMax + k.dx }; }); };
    for (const c of 'ګڰ') { const [base, ring] = boxes(c); expect((ring.y0 + ring.y1) / 2, c).toBeGreaterThan((base.y0 + base.y1) / 2); expect(ring.y1, c).toBeLessThan(base.y1); }
    const [noon, tah] = boxes('ڻ'); expect(tah.y0).toBeGreaterThan(noon.y1); const [bowl, dot, small] = boxes('ݨ'); expect(dot.y1).toBeLessThan(bowl.y1); expect(small.y0).toBeGreaterThan(bowl.y1);
    const hah = boxes('ݯ'); expect(Math.min(...hah.map(b => b.y0))).toBe(hah[0].y0); expect(hah[3].y0).toBeGreaterThan(hah[1].y1);
  }, 60000);
});
