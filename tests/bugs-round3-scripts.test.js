// How a new font made in the Studio writes other scripts, shaped with HarfBuzz as browsers do.
import { beforeAll, describe, expect, it } from 'vitest';
import * as opentype from 'opentype.js';
import { createFont } from '../src/fontlab/engine/newFont.js';
import { compileProject, inkBounds } from '../src/fontlab/engine/project.js';
import { makeClusterForms, testConjuncts, clusterList, formsWaiting, formState, makeConjunct } from '../src/fontlab/engine/conjuncts.js';
import { makeConjuncts } from '../src/fontlab/engine/conjunctBuilder.js';
import { COMMON_BANGLA_CONJUNCTS, planLigatures, makeLigatures } from '../src/fontlab/engine/ligature.js';
import { makeJoiningForms } from '../src/fontlab/engine/joining.js';
import { placeMarks, scriptsWithMarks, markReach } from '../src/fontlab/engine/anchors.js';
import { checkProject } from '../src/fontlab/engine/health.js';
import { CLUSTER_SEEDS, SCRIPT_BY_ID } from '../src/fontlab/engine/scripts.js';
import { targetSet } from '../src/studio/glyphSets.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { getHarfBuzz } from '../src/utils/hb.js';
import { ghostText } from '../src/studio/ghost.js';

const box = (x0, y0, x1, y1) => [[{ x: x0, y: y0, on: true }, { x: x0, y: y1, on: true }, { x: x1, y: y1, on: true }, { x: x1, y: y0, on: true }]];
const BELOW = /[\u0E38-\u0E3A\u102F\u1030\u103D\u103E\u17BB-\u17BD\u0F74\u0650]/;
let hb; beforeAll(async () => { hb = await getHarfBuzz(); await loadPathOps(); });
/** A new font for a language as the wizard makes it, with boxes for drawings. */
const make = async (lang, script, { empty = '', forms = true } = {}) => {
  let p = await createFont({ family: 'T', metrics: SCRIPT_BY_ID[script].metrics, cps: targetSet(`lang:${lang}`).cps, opentype });
  p = { ...p, glyphs: p.glyphs.map((g) => { const cp = g.unicodes[0]; const ch = cp && String.fromCodePoint(cp); if (!cp || g.contours.length || /[\p{Z}\p{Cf}]/u.test(ch) || empty.includes(ch)) return g; const mark = /\p{Mn}/u.test(ch); return { ...g, advance: mark ? 0 : 500, contours: mark ? (BELOW.test(ch) ? box(-300, -160, -200, -60) : box(-300, 620, -200, 720)) : box(50, 0, 450, 500) }; }) };
  if (['arabic', 'mongolian'].includes(SCRIPT_BY_ID[script].model)) p = makeJoiningForms(p).project;
  const seeds = script === 'Beng' ? COMMON_BANGLA_CONJUNCTS : CLUSTER_SEEDS[script];
  if (seeds) p = makeConjuncts(p, seeds.split(' ')).project;
  if (SCRIPT_BY_ID[script].virama) p = makeClusterForms(p, script, { essential: true }).project;
  // (forms that are signs of their own begin empty: they are drawn here)
  const waits = forms ? new Set(formsWaiting(p).map(f => f.gid)) : new Set(); p = { ...p, glyphs: p.glyphs.map((g, i) => (waits.has(i) && !g.components?.length ? { ...g, contours: /\.(post|pre)$/.test(g.name) ? box(50, 0, 250, 500) : box(-300, -260, -200, -160) } : g)) };
  return placeMarks(p, scriptsWithMarks(p)).project;
};
const shaped = (p, text) => { const b = new hb.Buffer(); b.addText(text); b.guessSegmentProperties(); hb.shape(new hb.Font(new hb.Face(new hb.Blob(compileProject(p)))), b); const at = b.getGlyphPositions(); let x = 0; return b.getGlyphInfos().map((g, i) => { const q = { name: p.glyphs[g.codepoint].name, gid: g.codepoint, x: x + at[i].xOffset, y: at[i].yOffset }; x += at[i].xAdvance; return q; }); };
const names = (p, text) => shaped(p, text).map(q => q.name.replace(/uni/g, '')).join(' ');
// (a conjunct still made of its letters side by side leaves the below form in its place)
const redrawn = ({ project, gids }) => ({ ...project, glyphs: project.glyphs.map((g, i) => (gids.includes(i) ? { ...g, contours: box(40, -200, 460, 500), advance: 500 } : g)) });
const broken = (p, list) => testConjuncts(hb, compileProject(p), p, list).filter(r => r.status !== 'ok').map(r => `${r.text}: ${r.reason}`);

describe('new fonts of other scripts', () => {
  it('Sinhala: yansaya, not a half form', async () => {
    const p = await make('si', 'Sinh'); expect(names(p, 'සත්‍ය')).toBe('0DC3 0DAD 0DBA.post'); expect(p.glyphs.some(g => g.name.endsWith('.half'))).toBe(false); expect(broken(p, clusterList(p, 'Sinh'))).toEqual([]);
  });
  it('Telugu and Kannada: clusters of three with a vowel sign', async () => {
    const te = await make('te', 'Telu'); expect(names(te, 'స్త్రీ')).toBe('0C38 0C40 0C24.below 0C30.below'); expect(broken(await make('kn', 'Knda'), ['ಸ್ತ್ರೀ', 'ಕ್ಷಿ'])).toEqual([]);
    // a conjunct of an older project takes a letter and its below form, never the end of a longer cluster
    const old = redrawn(makeLigatures(te, planLigatures(te, 'క్ష త్ర'))); expect(names(old, 'క్షమ')).toBe('0C15_0C37 0C2E'); expect(names(old, 'స్త్రీ')).toBe('0C38 0C40 0C24.below 0C30.below');
  });
  it('Hindi: conjuncts have half forms, also one that is added later', async () => {
    const p = await make('hi', 'Deva'); expect(names(p, 'लक्ष्मी')).toBe('0932 0915_0937.half 092E 0940'); expect(broken(p, clusterList(p, 'Deva').slice(-20))).toEqual([]);
    const q = makeLigatures(p, planLigatures(p, 'ब्द')).project; expect(names(q, 'ब्द्य')).toBe('092C_0926.half 092F');
  });
  it('Khmer: the right part of a divided vowel, and ៊ under a vowel sign', async () => {
    const p = await make('km', 'Khmr'); expect(names(p, 'កោះ')).toBe('17C1 1780 17B6 17C7'); expect(names(p, 'ទៅ')).toBe('17C1 1791 17C5.right'); expect(names(p, 'កើ')).toBe('17C1 1780 17B8'); expect(names(p, 'ស៊ី')).toBe('179F 17BB 17B8'); expect(names(p, 'ហ៊ាន')).toContain('17CA');
    const q = redrawn(makeLigatures(p, planLigatures(p, 'ស្ត'))); expect(names(q, 'ស្ត')).toBe('179F_178F');
  });
  it('Myanmar: the tall vowel after a sign below', async () => {
    const p = await make('my', 'Mymr'); expect(names(p, 'မှု')).toBe('1019 103E 102F.tall'); expect(names(p, 'မှို')).toContain('102F.tall'); expect(names(p, 'ပြု')).toBe('103C 1015 102F.tall'); expect(names(p, 'ဝတ္ထု')).toContain('102F.tall'); expect(names(p, 'ကု')).toBe('1000 102F');
  });
  it('Myanmar: န gives up its tail over a letter below, and only there; the mark above stays over it', async () => {
    const p = await make('my', 'Mymr'); expect(names(p, 'န္တ')).toBe('1014.short 1010.below'); expect(names(p, 'အန္တရာယ်')).toContain('1014.short 1010.below'); expect(names(p, 'နတ')).toBe('1014 1010'); expect(names(p, 'န္ဒု')).toMatch(/^1014\.short 1012\.below 102F\.tall$/); expect(names(p, 'တ္န')).toBe('1010 1014.below');
    const over = (t) => { const l = shaped(p, t); const m = l.find(q => q.name === 'uni102D'); return [m.x - l[0].x, m.y]; }; expect(over('န္တိ')).toEqual(over('နိ'));
    expect(formsWaiting(p).some(f => f.suffix === 'short' && f.cp === 0x1014)).toBe(true); expect(ghostText(p, p.glyphs.find(g => g.name === 'uni1014.short'))).toBe('န္တ'); expect(makeClusterForms(p, 'Mymr', { essential: true }).added).toBe(0);
  });
  it('Bangla: every everyday conjunct joins', async () => {
    const drawn = await make('bn', 'Beng'); expect(broken(drawn, clusterList(drawn, 'Beng'))).toEqual([]); expect(formsWaiting(drawn)).toEqual([]);
    const p = await make('bn', 'Beng', { forms: false }); expect(formsWaiting(p).map(f => f.name).sort()).toEqual(['uni09AF.post', 'uni09B0.below', 'uni09B0.reph']); expect(formState(p, formsWaiting(p)[0].gid)).toBe('empty');
  });
  it('Arabic: lam-alef with vowel marks, each over its own letter; Kurdish and Kashmiri ones', async () => {
    const p = await make('ar', 'Arab'); const run = shaped(p, 'لِأَ'); const lig = run.find(q => q.name === 'uni0644_uni0623'); const at = (n) => { const q = run.find(x => x.name === n); return q.x - 250 - lig.x; };
    expect(run).toHaveLength(3); expect(at('uni0650')).toBeGreaterThan(p.glyphs[lig.gid].advance / 2); expect(at('uni064E')).toBeLessThan(p.glyphs[lig.gid].advance / 2);
    expect(names({ ...p, rules: p.rules.map(({ flag, ...r }) => r) }, 'لَّا')).toContain('0644_0627');
    expect(names(await make('ckb', 'Arab'), 'سڵاو')).toContain('06B5_0627.fina'); expect(names(await make('ks', 'Arab'), 'لٲ')).toBe('0644_0672');
  });
  it('measures marks where they stand, as the shaper puts them', async () => {
    const p = await make('th', 'Thai'); const top = (word) => Math.max(...shaped(p, word).map(q => (inkBounds(p, q.gid)?.yMax ?? -1e9) + q.y));
    expect(Math.max(...markReach(p, i => inkBounds(p, i)).map(m => m.yMax))).toBe(top('ปิ๊'));
    const low = { ...p, os2: { ...p.os2, usWinAscent: 730 } }; expect(checkProject(low).some(x => x.id === 'win-clip')).toBe(true);
  });
});

describe('the shaping test', () => {
  it('tells what waits for a drawing, and makes no second glyph for it (2105, 2106)', async () => {
    const p = await make('bn', 'Beng', { empty: 'টণ' }); const test = (t, q = p) => testConjuncts(hb, compileProject(q), q, [t])[0];
    expect(test('ক্ট')).toMatchObject({ status: 'missing', reason: 'ট is not drawn yet' }); expect(test('ণ্ড').status).toBe('missing'); expect(test('ক্ত').status).toBe('ok');
    const gid = p.glyphs.findIndex(g => g.meta?.conjunct?.text === 'ক্ত'); const q = { ...p, glyphs: p.glyphs.map((g, i) => (i === gid ? { ...g, contours: [], meta: { conjunct: { ...g.meta.conjunct, live: false } } } : g)) };
    const r = test('ক্ত', q); expect(r.status).toBe('broken'); expect(r.reason).toContain('has no drawing yet'); const made = makeConjunct(q, r); expect(made.gid).toBe(gid); expect(made.project.glyphs).toHaveLength(p.glyphs.length);
  });
});
