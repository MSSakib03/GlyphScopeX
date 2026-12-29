// Conjuncts, joining and the pages that make them: faults found in the deep audit, round 1, area 7. Results are shaped with HarfBuzz.
import fs from 'node:fs';
import { describe, it, expect, beforeAll } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import * as opentype from 'opentype.js';
import { createFont, copyDrawingsFrom } from '../src/fontlab/engine/newFont.js';
import { SCRIPT_BY_ID } from '../src/fontlab/engine/scripts.js';
import { compileProject, inkBounds, openProject } from '../src/fontlab/engine/project.js';
import { renameGlyph } from '../src/fontlab/engine/edits.js';
import { followAll } from '../src/fontlab/engine/follow.js';
import { exactBounds } from '../src/fontlab/engine/outline.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { importSvgSet, kindOf, makeLigatures, planLigatures } from '../src/fontlab/engine/ligature.js';
import { makeJoiningForms } from '../src/fontlab/engine/joining.js';
import { asShaped } from '../src/fontlab/engine/rules.js';
import { everydayClusters, formsWaiting, makeClusterForms, testConjuncts } from '../src/fontlab/engine/conjuncts.js';
import { buildConjunct, composeConjunct, conjunctGlyph, makeConjuncts, newConjunct, presetFor, resolveConjunct } from '../src/fontlab/engine/conjunctBuilder.js';
import { AS_BEFORE, setConjunctStyle, whyNoSign } from '../src/fontlab/engine/conjunctStyle.js';
import { cursiveForms, joinDefaults, joinedLetters } from '../src/fontlab/engine/cursive.js';
import { buildHangul, missingJamo } from '../src/fontlab/engine/hangul.js';
import { addPiece, strokePiece } from '../src/fontlab/engine/live.js';
import { brushOf } from '../src/fontlab/engine/brushes.js';
import { lineOfHand } from '../src/studio/toolHelpers.js';
import { targetSet } from '../src/studio/glyphSets.js';
import { getHarfBuzz } from '../src/utils/hb.js';
import ConjunctTab from '../src/studio/ConjunctTab.jsx';
import CursiveForms from '../src/studio/CursiveForms.jsx';

const parseCff = (b) => opentype.parse(b); const cpsOf = (s) => [...new Set([...s].map(c => c.codePointAt(0)).filter(c => c !== 32))];
const box = (x0, y0, x1, y1) => [[x0, y0], [x0, y1], [x1, y1], [x1, y0]].map(([x, y]) => ({ x, y, on: true }));
const blank = (cps) => createFont({ family: 'T', upm: 1000, metrics: { ...SCRIPT_BY_ID.Latn.metrics }, cps, opentype, parseCff });
/** A font of these characters, a box for each but the invisible ones. */
const boxes = async (text) => { const p = await blank(cpsOf(text)); return { ...p, glyphs: p.glyphs.map((g, i) => (!i || !g.unicodes.length || /\p{Cf}|\s/u.test(String.fromCodePoint(g.unicodes[0])) ? g : { ...g, contours: [box(50, 0, 450, 500)], advance: 500 })) }; };
let hb; const shaper = (p) => { const f = new hb.Font(new hb.Face(new hb.Blob(compileProject(p)))); return (t) => { const buf = new hb.Buffer(); buf.addText(t); buf.guessSegmentProperties(); hb.shape(f, buf); return buf.getGlyphInfos().map(g => p.glyphs[g.codepoint]?.name); }; };
const at = (p, c) => p.glyphs.findIndex(g => !g.removed && g.unicodes.includes(c.codePointAt(0)));
beforeAll(async () => { hb = await getHarfBuzz(); await loadPathOps(); });

describe('conjuncts in Khmer and Myanmar', () => {
  it('join in a font that has no below forms yet, coeng ro among them', async () => {
    for (const id of ['Khmr', 'Mymr']) {
      const list = everydayClusters(id); const p = makeConjuncts(await boxes(list.join(' ')), list).project;
      expect(testConjuncts(hb, compileProject(p), p, list).filter(x => x.status !== 'ok').map(x => `${x.text} ${x.glyphs}`)).toEqual([]);
    }
  });
  it('are left as they are typed where the below form is there, and in Telugu', async () => {
    const t = makeConjuncts(await boxes('క్త'), ['క్త']).project; expect(asShaped(t, t.rules)[0].feature).toBe('akhn');
    const k = makeConjuncts(makeClusterForms(await boxes('ក្ត'), 'Khmr').project, ['ក្ត']).project; expect(asShaped(k, k.rules).at(-1)).toMatchObject({ feature: 'blws', input: [k.glyphs[at(k, 'ក')].name, `${k.glyphs[at(k, 'ត')].name}.below`] });
  });
});

describe('a conjunct shown with its sign', () => {
  it('comes back after it, or one of its letters, got another name', async () => {
    const t = 'ক্ষ'; const p = setConjunctStyle(makeConjuncts(await boxes(t), [t]).project, 'visible').project; const gid = conjunctGlyph(p, t); expect(shaper(p)(t)).toHaveLength(3);
    [renameGlyph(p, gid, 'kssa'), renameGlyph(p, at(p, 'ক'), 'ka')].forEach((q) => { const back = setConjunctStyle(q, 'usual').project; expect(shaper(back)(t)).toEqual([back.glyphs[gid].name]); });
  });
  it('has the shape that was picked for it when it is joined again', async () => {
    const t = 'ক্ষ'; const p = makeConjuncts(await boxes(t), [t]).project; const gid = conjunctGlyph(p, t);
    ['shared', 'below', 'side'].forEach((preset) => {
      const q = buildConjunct(p, gid, { ...p.glyphs[gid].meta.conjunct, preset }); const back = setConjunctStyle(setConjunctStyle(q, 'visible', [gid]).project, AS_BEFORE, [gid]).project;
      expect(back.glyphs[gid].meta.conjunct).toMatchObject({ preset, auto: true }); expect(back.glyphs[gid].meta.conjunct.aside).toBeUndefined(); expect(back.glyphs[gid].contours, preset).toEqual(q.glyphs[gid].contours); expect(shaper(back)(t)).toHaveLength(1);
    });
  });
  it('is offered only where it does something', async () => {
    const p = makeConjuncts(await boxes('কষতর্'), ['ক্ষ', 'র্ক', 'ক্র']).project; const why = (t) => whyNoSign(p, conjunctGlyph(p, t));
    expect(['ক্ষ', 'র্ক', 'ক্র', 'ক্ত'].map(why)).toEqual([null, 'fixed', 'fixed', 'none']);
    ['ক্ষ', 'র্ক', 'ক্র', 'ক্ত'].forEach(t => expect(setConjunctStyle(p, 'visible', [conjunctGlyph(p, t)]).changed > 0, t).toBe(why(t) === null));
    expect(whyNoSign(setConjunctStyle(p, 'visible').project, conjunctGlyph(p, 'ক্ষ'))).toBeNull();
  });
});

describe('the rule a typed form gets', () => {
  it('is the one its script asks for, and the one the forms of the script use', async () => {
    const want = [['్క', 'blwf'], ['್ಕ', 'blwf'], ['୍କ', 'blwf'], ['୍ୟ', 'pstf'], ['്ര', 'pref'], ['്യ', 'pstf'], ['്ക', 'blwf'], ['੍ਵ', 'blwf'], ['੍ਯ', 'pstf'], ['្រ', 'pref'], ['ర్', 'half'], ['ര്', 'half'], ['ರ್', 'rphf'], ['්\u200Dර', 'blwf'], ['ර්\u200D', 'rphf'], ['්\u200Dය', 'pstf']];
    expect(want.map(([t]) => [t, kindOf(t).feature])).toEqual(want);
    for (const [id, t] of [['Telu', '్క'], ['Knda', '್ಕ'], ['Orya', '୍ୟ'], ['Mlym', '്ര'], ['Guru', '੍ਵ'], ['Khmr', '្រ'], ['Sinh', 'ර්\u200D']]) expect(planLigatures(makeClusterForms(await boxes(t), id).project, t)[0].exists, id).toBe(true);
  });
  it('puts it where it belongs', async () => {
    const first = async (sign, word) => { const p = await boxes(word + sign); const { project, gids } = makeLigatures(p, planLigatures(p, sign)); return shaper(project)(word).indexOf(project.glyphs[gids[0]].name); };
    expect(await first('്ര', 'ക്ര')).toBe(0); // the sign of ra stands before its letter in Malayalam
    expect(await first('్క', 'క్కి')).toBe(2); // the vowel stays on the first letter
    expect(await first('ర్', 'ర్')).toBe(0); expect(await first('ര്', 'ര്')).toBe(0); // no reph: the letter with its virama
    expect(await first('ර්\u200D', 'ර්\u200Dක')).toBe(1); // the reph of Sinhala goes over the next letter
  });
});

it('drawings named for joined letters are what the text shows', async () => {
  const svg = '<svg viewBox="0 0 100 100"><rect x="10" y="10" width="80" height="80"/></svg>'; const files = ['لمح', 'لا', 'بم'].map(n => ({ name: `${n}.svg`, text: svg }));
  const begun = await boxes('لمحاب'); for (const p of [begun, makeJoiningForms(begun).project]) {
    const res = importSvgSet(p, files); expect(res).toMatchObject({ done: 3, skipped: [] }); const q = makeJoiningForms(res.project).project; const sh = shaper(q);
    files.forEach(({ name }) => { const run = sh(name.slice(0, -4)); expect(run).toHaveLength(1); expect(q.glyphs.find(g => g.name === run[0]).contours.length, name).toBe(1); });
  }
  // without joining forms the letters are replaced as they are typed
  const res = importSvgSet(begun, files, { joins: false }); expect(res.project.glyphs.some(g => /\.init$/.test(g.name))).toBe(false); expect(shaper(res.project)('لمح')).toHaveLength(1);
});

describe('the usual shape of a conjunct', () => {
  it('has a reph only where shapers make one', () => {
    expect(['র্ক', 'ৰ্ক', 'र्क', 'ರ್ಕ', 'ర్\u200Dక'].map(t => presetFor(t))).toEqual(Array(5).fill('reph'));
    expect(['ర్క', 'ര്ക', 'र्\u200Dक'].map(t => presetFor(t))).toEqual(Array(3).fill('stack')); expect(presetFor('র্\u200Dয')).toBe('after');
  });
  it('takes the reph and the phalas as they are drawn again after its parts were placed by hand', async () => {
    const b = fs.readFileSync('fonts/kolmi/dist/Kolmi-Regular.ttf'); const kolmi = await openProject(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), { parseCff }); const own = { 'uni09B0.reph': 'reph', 'uni09B0.below': 'raphala', 'uni09AF.post': 'yaphala' };
    let p = makeClusterForms(copyDrawingsFrom(await blank(targetSet('lang:bn').cps), kolmi).project, 'Beng', { essential: true }).project;
    p = followAll(p, { ...p, glyphs: p.glyphs.map((g) => { const o = kolmi.glyphs.find(x => x.name === own[g.name]); return o ? { ...g, contours: o.contours, components: [], advance: o.advance, edited: true } : g; }) });
    ['র্ক', 'ক্র', 'ক্য'].forEach((t) => {
      const usual = newConjunct(p, t); const q = makeConjuncts(p, [t]).project; const gid = conjunctGlyph(q, t); const parts = resolveConjunct(p, usual).items.map(it => it.part); expect(parts.some(x => own[x.glyph])).toBe(true);
      const hand = buildConjunct(q, gid, { ...usual, auto: false, parts }); expect(hand.glyphs[gid].meta.conjunct.parts).toEqual(parts);
      const back = buildConjunct(hand, gid, { ...hand.glyphs[gid].meta.conjunct, auto: true, preset: usual.preset }); const made = composeConjunct(p, usual);
      expect([exactBounds(back.glyphs[gid].contours), back.glyphs[gid].advance], t).toEqual([exactBounds(made.contours), made.advance]); expect(back.glyphs[gid].meta.conjunct.parts.map(x => x.glyph)).toEqual(usual.parts.map(x => x.glyph));
    });
  });
});

it('a syllable put into a glyph that was there counts as changed, and loses what belonged to the old drawing', async () => {
  const p = await boxes('ㄱㅏ가'); expect(missingJamo(p).l).toHaveLength(18); const gid = at(p, '가'); const old = { ...p, glyphs: p.glyphs.map((g, i) => (i === gid ? { ...g, contours: [], edited: false, instructions: new Uint8Array([1]), vars: [{}] } : g)) };
  const g = buildHangul(old, { cps: [0xAC00] }).project.glyphs[gid]; expect(g.components).toHaveLength(2); expect(g).toMatchObject({ edited: true, instructions: null, vars: null });
});

describe('the pages', () => {
  it('each conjunct of the list says which it is, drawn or not', async () => {
    const p = makeConjuncts(await boxes('কষত্'), ['ক্ষ']).project; const html = renderToString(<ConjunctTab project={p} apply={() => {}} buffer={null} text="ক্ষ" setText={() => {}} onOpenGlyph={() => {}} onFiles={() => {}} />);
    expect(html).toContain('aria-label="ক্ষ: In the font'); expect(html).toContain('aria-label="ক্ত: Not made yet"');
  });
  it('a long list of joining forms can be seen whole', async () => {
    const p = await boxes(Array.from({ length: 100 }, (_, i) => String.fromCodePoint(0x430 + i)).filter(c => /\p{Ll}/u.test(c)).join('') + 'abcdefghijklmnopqrstuvwxyz'); const all = joinedLetters(p); const q = cursiveForms(p, all, joinDefaults(p)).project;
    const html = renderToString(<CursiveForms project={q} apply={() => {}} script="Cyrl" family="x" buffer={null} onOpen={() => {}} ready gridNames={[]} />).replace(/<!-- -->/g, ''); const n = all.filter(i => q.glyphs[i].unicodes[0] >= 0x430).length; expect(n).toBeGreaterThan(60); expect(html).toContain(`Show all ${n}`);
  });
  it('a tap in a cell is a dot, a line keeps its times', async () => {
    const p = await boxes('i'); const gid = p.glyphs.findIndex(g => g.unicodes[0] === 0x69); const { brush, size } = brushOf({}, p.upm); const tap = lineOfHand([{ x: 200, y: 600, t: 50 }, { x: 201, y: 601, t: 90 }], size); expect(tap).toEqual([{ x: 200, y: 600, t: 0 }]);
    const empty = { ...p, glyphs: p.glyphs.map((g, i) => (i === gid ? { ...g, contours: [] } : g)) }; const b = inkBounds(addPiece(empty, gid, strokePiece({ line: tap, size, brush })), gid); expect((b.xMin + b.xMax) / 2).toBeCloseTo(200, -1); expect(b.xMax - b.xMin).toBeGreaterThan(size * 0.3);
    expect(lineOfHand([{ x: 0, y: 0, t: 5 }, { x: 300, y: 0, t: 25 }], size).map(q => q.t)).toEqual([0, 20]);
  });
});
