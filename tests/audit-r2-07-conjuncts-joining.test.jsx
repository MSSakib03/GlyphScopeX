// Conjuncts, joining and the pages that make them: faults found in the deep audit, round 2, area 7. Results are shaped with HarfBuzz.
import { describe, it, expect, beforeAll } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import * as opentype from 'opentype.js';
import { createFont } from '../src/fontlab/engine/newFont.js';
import { SCRIPT_BY_ID } from '../src/fontlab/engine/scripts.js';
import { compileProject } from '../src/fontlab/engine/project.js';
import { renameGlyph, renameLetter } from '../src/fontlab/engine/edits.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { makeLigatures, planLigatures } from '../src/fontlab/engine/ligature.js';
import { makeJoiningForms, startForms } from '../src/fontlab/engine/joining.js';
import { formOf } from '../src/fontlab/engine/ownForms.js';
import { formState, makeClusterForms } from '../src/fontlab/engine/conjuncts.js';
import { buildConjunct, conjunctGlyph, makeConjuncts } from '../src/fontlab/engine/conjunctBuilder.js';
import { cursiveForms, joinDefaults, joinedLetters } from '../src/fontlab/engine/cursive.js';
import { addToSet } from '../src/fontlab/engine/stylisticSets.js';
import { asSet } from '../src/fontlab/engine/signOrder.js';
import { getHarfBuzz } from '../src/utils/hb.js';
import AlternatesPage from '../src/studio/AlternatesPage.jsx';

const parseCff = (b) => opentype.parse(b); const cpsOf = (s) => [...new Set([...s].map(c => c.codePointAt(0)).filter(c => c !== 32))];
const box = (x0, y0, x1, y1) => [[x0, y0], [x0, y1], [x1, y1], [x1, y0]].map(([x, y]) => ({ x, y, on: true }));
/** A font of these characters, a box for each but the invisible ones. */
const boxes = async (text) => { const p = await createFont({ family: 'T', upm: 1000, metrics: { ...SCRIPT_BY_ID.Latn.metrics }, cps: cpsOf(text), opentype, parseCff }); return { ...p, glyphs: p.glyphs.map((g, i) => (!i || !g.unicodes.length || /\p{Cf}|\s/u.test(String.fromCodePoint(g.unicodes[0])) ? g : { ...g, contours: [box(50, 0, 450, 500)], advance: 500 })) }; };
/** Every glyph without a character has a drawing of its own (those from `from` on). */
const drawn = (p, from = 1) => ({ ...p, glyphs: p.glyphs.map((g, i) => (i < from || g.unicodes.length ? g : { ...g, components: [], contours: [box(0, 0, 200 + i, 600)] })) });
let hb; const shaper = (p) => { const f = new hb.Font(new hb.Face(new hb.Blob(compileProject(p)))); return (t) => { const buf = new hb.Buffer(); buf.addText(t); buf.guessSegmentProperties(); hb.shape(f, buf); return buf.getGlyphInfos().map(g => p.glyphs[g.codepoint]?.name); }; };
const at = (p, c) => p.glyphs.findIndex(g => !g.removed && g.unicodes.includes(c.codePointAt(0)));
const names = (p, text) => [...text].map(c => p.glyphs[at(p, c)].name);
beforeAll(async () => { hb = await getHarfBuzz(); await loadPathOps(); });

describe('a letter and a vowel sign written as one', () => {
  it('are found where the sign stands before the letter, or on both sides of it', async () => {
    const words = 'কি কে কো কৌ क्षि कि કિ କେ କୋ கெ கொ கௌ കെ കൊ ಕೀ ಕೊ ಕೋ కై කෙ කෝ កេ កើ ကေ ကြ ꦏꦺ'.split(' '); const parts = words.join('').normalize('NFD') + '\u17C1';
    const { project: p } = makeLigatures(await boxes(words.join('') + parts), planLigatures(await boxes(words.join('') + parts), words.join(' '))); const sh = shaper(p);
    words.forEach(w => expect([w, sh(w).length], w).toEqual([w, 1]));
  });
  it('is found with a conjunct under the sign, and in a font without the pieces', async () => {
    const p = await boxes('নত্িক্ষো'); const q = makeLigatures(p, planLigatures(p, 'ন্তি ক্ষো')).project; const sh = shaper(q); expect(sh('ন্তি')).toHaveLength(1); expect(sh('ক্ষো')).toHaveLength(1); expect(sh('ন্তন').length).toBeGreaterThan(1);
  });
  it('begins as they stand beside each other', async () => {
    const b = await boxes('কি'); const p = { ...b, glyphs: b.glyphs.map((g, i) => (i === at(b, 'ি') ? { ...g, contours: [box(0, 0, 100, 900)], advance: 120 } : g)) }; const { project: q, gids } = makeLigatures(p, planLigatures(p, 'কি'));
    const tall = q.glyphs[gids[0]].contours.find(c => c.some(pt => pt.y === 900)); expect(Math.max(...tall.map(pt => pt.x))).toBe(100);
  });
  it('a rule that names them in their places already stays', () => {
    const all = () => true; expect(asSet([0x9BF, 0x995], all)).toEqual([0x9BF, 0x995]); expect(asSet([0x995, 0x9CB], () => false)).toEqual([0x995, 0x9CB]); expect(asSet([0x995, 0x9CB], all)).toEqual([0x9C7, 0x995, 0x9BE]); expect(asSet([0x995, 0x9BF], all, { move: false })).toEqual([0x995, 0x9BF]);
  });
});

describe('a conjunct in a font with forms below', () => {
  it('stays when a vowel sign comes between its letter and the form below: Odia, Telugu, Kannada', async () => {
    for (const [id, conjuncts, words] of [['Orya', 'ନ୍ତ ନ୍ତ୍ର କ୍ଷ', 'ନ୍ତ ନ୍ତି ନ୍ତ୍ରି କ୍ଷି କ୍ଷେ କ୍ଷୋ କ୍ଷିଁ ର୍ନ୍ତି'], ['Telu', 'క్ష స్త్ర', 'క్ష క్షి క్షే స్త్రీ'], ['Knda', 'ಕ್ಷ ಸ್ತ್ರ', 'ಕ್ಷ ಕ್ಷಿ ಕ್ಷೇ ಸ್ತ್ರೀ']]) {
      const p = drawn(makeClusterForms(await boxes(conjuncts + words), id).project); const n = p.glyphs.length; const q = drawn(makeLigatures(p, planLigatures(p, conjuncts)).project, n); const sh = shaper(q); const made = new Set(q.glyphs.slice(n).map(g => g.name));
      words.split(' ').forEach((w) => { const g = sh(w); expect(g.filter(x => made.has(x)), w).toHaveLength(1); expect(g.some(x => /\.below$/.test(x)), w).toBe(false); });
      // what else hangs on the letter is left alone
      if (id === 'Telu') { expect(sh('కి')).toEqual(names(q, 'కి')); expect(shaper(drawn(makeClusterForms(await boxes('క్ష్మి'), id).project))('క్ష్మి')).toHaveLength(4); }
    }
  });
  it('a kinzi conjunct of Myanmar comes up with and without the form of the kinzi, and with a medial', async () => {
    for (const t of ['င်္ဂ', 'င်္ဂျ', 'င်္ဂြ', 'င်္က္ခ']) for (const forms of [(p) => p, (p) => makeClusterForms(p, 'Mymr').project, (p) => drawn(makeClusterForms(p, 'Mymr').project)]) {
      const p = drawn(makeConjuncts(forms(await boxes(t)), [t]).project); expect(shaper(p)(t), t).toEqual([p.glyphs[conjunctGlyph(p, t)].name]);
    }
  });
});

describe('a letter that gets another name', () => {
  it('keeps its joining forms: they are found, and drawn, and not made a second time', async () => {
    const p = makeJoiningForms(await boxes('بلا')).project; const init = p.glyphs.findIndex(g => g.name === 'uni0628.init');
    for (const q of [renameLetter(p, at(p, 'ب'), 'beh'), renameGlyph(p, at(p, 'ب'), 'beh'), renameGlyph(p, init, 'beh-ar.init')]) {
      expect(['init', 'medi', 'fina'].every(f => formOf(q, at(q, 'ب'), f) !== undefined)).toBe(true); expect(makeJoiningForms(q).added).toBe(0);
      const begun = startForms(q, [0x628], { height: 50, thick: 60 }); expect(begun.made).toBe(3); expect(begun.project.glyphs).toHaveLength(q.glyphs.length);
      shaper(begun.project)('ببب').forEach(n => expect(begun.project.glyphs.find(g => g.name === n).contours.length).toBeGreaterThan(0));
    }
    expect(renameLetter(p, at(p, 'ب'), 'beh').glyphs[init].name).toBe('beh.init');
  });
  it('goes on joining in joined writing when only some forms are made again, and what was drawn stays', async () => {
    let p = await boxes('abcde'); p = cursiveForms(p, joinedLetters(p), joinDefaults(p)).project; p = renameLetter(p, at(p, 'b'), 'bee'); const want = ['uni0061.init', 'bee.medi', 'uni0063.medi', 'uni0064.medi', 'uni0065.fina'];
    expect(shaper(cursiveForms(p, [at(p, 'a'), at(p, 'c')], joinDefaults(p)).project)('abcde')).toEqual(want); const all = cursiveForms(p, joinedLetters(p), joinDefaults(p)).project; expect(shaper(all)('abcde')).toEqual(want); expect(all.glyphs).toHaveLength(p.glyphs.length);
  });
  it('a form that is still a copy of it is one after that too, and glyphs of other letters keep their names', async () => {
    const p = makeClusterForms(await boxes('কত্'), 'Beng').project; const q = renameLetter(p, at(p, 'ক'), 'ka'); const half = q.glyphs.findIndex(g => g.name === 'ka.half');
    expect(formState(q, half)).toBe('copy'); expect(shaper(q)('ক্ত')).toEqual(['ka.half', 'uni09A4']); expect(q.glyphs.some(g => g.name === 'uni09A4.half')).toBe(true); expect(renameLetter(p, at(p, 'ক'), 'uni09A4')).toBe(p);
  });
});

it('the glyph picked for a part of a conjunct stays, a form of the letter too', async () => {
  const t = 'ক্য'; const p = makeConjuncts(drawn(makeClusterForms(await boxes('কয্র'), 'Beng', { essential: true }).project), [t]).project; const gid = conjunctGlyph(p, t); const side = buildConjunct(p, gid, { ...p.glyphs[gid].meta.conjunct, preset: 'side' }); const c = side.glyphs[gid].meta.conjunct;
  const q = buildConjunct(side, gid, { ...c, parts: [c.parts[0], { ...c.parts[1], glyph: 'uni09AF.post' }] }); expect(q.glyphs[gid].meta.conjunct.parts[1].glyph).toBe('uni09AF.post'); expect(q.glyphs[gid].contours).not.toEqual(side.glyphs[gid].contours);
});

it('another shape made of parts that were moved is not called a copy', async () => {
  let p = await boxes('eé\u0301'); const e = at(p, 'é'); const parts = [{ glyph: at(p, 'e'), a: 1, b: 0, c: 0, d: 1, dx: 0, dy: 0 }, { glyph: at(p, '\u0301'), a: 1, b: 0, c: 0, d: 1, dx: 40, dy: 200 }];
  p = { ...p, glyphs: p.glyphs.map((g, i) => (i === e ? { ...g, contours: [], components: parts } : g)) }; const { project, made } = addToSet(p, [e], 'ss01'); const html = (x) => renderToString(<AlternatesPage project={x} apply={() => {}} family="x" onOpenGlyph={() => {}} />);
  expect(html(project)).toContain('still a copy'); expect(html({ ...project, glyphs: project.glyphs.map((g, i) => (i === made[0] ? { ...g, components: [parts[0], { ...parts[1], dx: 90 }] } : g)) })).toContain('in the set');
});
