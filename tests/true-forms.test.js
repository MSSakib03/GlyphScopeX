// What a form begins with (empty, over its pale letter, or a copy where it is the letter made smaller), letters with a dot below typed
// as two characters while the dot is not drawn, and the Greek letters with breathings among the pale letters.
import { describe, it, expect } from 'vitest';
import { startFont, seedsFor } from '../src/studio/startFont.js';
import { METRIC_PRESETS } from '../src/fontlab/engine/newFont.js';
import { setOutline } from '../src/fontlab/engine/edits.js';
import { compileProject } from '../src/fontlab/engine/project.js';
import { formState, formsWaiting, makeClusterForms } from '../src/fontlab/engine/conjuncts.js';
import { blankDots } from '../src/fontlab/engine/rules.js';
import { getHarfBuzz, layoutLine } from '../src/utils/hb.js';
import { withoutUndrawn } from '../src/studio/exportTools.js';
import FILES from '../src/data/modelFiles.json';

const start = async (lang, script) => (await startFont({ family: 'T', metrics: METRIC_PRESETS.latin, picks: [`lang:${lang}`], clusters: seedsFor([script]) })).project;
const gidOf = (p, ch) => p.glyphs.findIndex(g => !g.removed && g.unicodes.includes(ch.codePointAt(0))); const nameOf = (p, ch) => p.glyphs[gidOf(p, ch)].name;
const draw = (p, chars) => [...chars].reduce((q, ch, i) => setOutline(q, gidOf(q, ch), { contours: [[[0, 0], [0, 400], [300 + i, 400], [300 + i, 0]].map(([x, y]) => ({ x, y, on: true }))] }), p);
const shape = async (p, text) => { const b = compileProject(p); return layoutLine(await getHarfBuzz(), b.buffer || b, text, { fontSize: 1000 }).glyphs.map(g => p.glyphs[g.id]?.name); };
const state = (p, name) => formState(p, p.glyphs.findIndex(g => !g.removed && g.name === name));

describe('forms begin as what they are', () => {
  it.each([['bn', 'Beng', 'রযক', ['র.reph', 'র.below', 'য.post'], []], ['te', 'Telu', 'మజక', ['మ.below', 'క.below'], ['జ.below']], ['my', 'Mymr', 'တနင', ['န.below', 'င.kinzi'], ['တ.below']], ['km', 'Khmr', 'កមរ', ['ក.below', 'ម.below', 'រ.pre'], []], ['hi', 'Deva', 'रक', ['र.reph', 'र.below'], ['क.half']]])('%s: signs of their own are empty, letters made smaller are copies', async (lang, script, letters, empty, copies) => {
    const p = draw(await start(lang, script), letters); const name = (x) => x.replace(/^./u, c => nameOf(p, c));
    empty.forEach(x => expect(state(p, name(x)), x).toBe('empty')); copies.forEach(x => expect(state(p, name(x)), x).toBe('copy'));
    const left = formsWaiting(p).map(f => f.name); [...empty, ...copies].forEach(x => expect(left).toContain(name(x)));
  });
  it('an empty form is not put in the text; a font that has the copy keeps it', async () => {
    let p = draw(await start('bn', 'Beng'), 'রক্'); const reph = `${nameOf(p, 'র')}.reph`; expect(await shape(p, 'র্ক')).not.toContain(reph);
    const hi = makeClusterForms(draw(await start('hi', 'Deva'), 'रक\u094D'), 'Deva').project; expect(state(hi, `${nameOf(hi, 'र')}.half`)).toBe('empty'); expect(await shape(hi, 'र्क')).toEqual(['र', '\u094D', 'क'].map(c => nameOf(hi, c)));
    const gid = p.glyphs.findIndex(g => g.name === reph); const old = { ...p, glyphs: p.glyphs.map((g, i) => (i === gid ? { ...g, components: [{ glyph: gidOf(p, 'র'), a: 0.45, b: 0, c: 0, d: 0.45, dx: 0, dy: 550 }] } : g)) };
    const again = makeClusterForms(old, 'Beng', { essential: true }).project; expect(formState(again, gid)).toBe('copy'); expect(await shape(again, 'র্ক')).toContain(reph);
  });
});

describe('a letter with a dot below, typed as two characters', () => {
  it.each([['bn', 'Beng', 'ড', '\u09BC', '\u09DC'], ['bn', 'Beng', 'য', '\u09BC', '\u09DF'], ['hi', 'Deva', 'क', '\u093C', '\u0958'], ['hi', 'Deva', 'ज', '\u093C', '\u095B'], ['pa', 'Guru', 'ਸ', '\u0A3C', '\u0A36'], ['or', 'Orya', 'ଡ', '\u0B3C', '\u0B5C']])('%s %s %s: the drawn letter comes, in the project and in the file, without a drawn dot', async (lang, script, base, dot, whole) => {
    let p = await start(lang, script); p = { ...p, glyphs: p.glyphs.map((g, i) => (i === gidOf(p, whole) ? { ...g, components: [], meta: { ...g.meta, built: undefined } } : g)) };
    p = draw(p, base + whole); expect([...blankDots(p)]).toEqual([nameOf(p, dot)]); const out = withoutUndrawn(p); expect(out.glyphs[gidOf(out, dot)].advance).toBe(0);
    for (const q of [p, out]) for (const text of [base + dot, whole]) expect(await shape(q, text)).toEqual([nameOf(p, whole)]);
    expect(await shape(out, base)).toEqual([nameOf(p, base)]);
  });
  it('comes also when the dot is drawn and the plain letter is not yet', async () => {
    const p = draw(await start('bn', 'Beng'), '\u09BC\u09DD'); for (const text of ['ঢ\u09BC', '\u09DD']) expect(await shape(p, text)).toEqual([nameOf(p, '\u09DD')]); expect(await shape(withoutUndrawn(p), '\u09DD')).toEqual([nameOf(p, '\u09DD')]);
  });
  it('a font with a drawn dot, or without the whole letter, does not change', async () => {
    const p = await start('bn', 'Beng'); const both = draw(p, 'ড\u09BC\u09DC'); expect(blankDots(both).size).toBe(0); expect(await shape(withoutUndrawn(both), 'ড\u09BC')).toEqual([nameOf(p, '\u09DC')]);
    const plain = draw(p, 'ক'); expect(blankDots(plain).size).toBe(0); expect(gidOf(withoutUndrawn(plain), '\u09BC')).toBe(-1);
  });
});

it('four Greek models have the letters with breathings, in a file of their own', () => {
  const inFile = (has, cp) => has.split(',').some((r) => { const [a, b = a] = r.split('-').map(x => parseInt(x, 36)); return cp >= a && cp <= b; });
  ['noto-sans|greek', 'gfs-didot|greek', 'noto-serif|greek', 'gfs-neohellenic|greek'].forEach((k) => { expect(FILES[k].more).toHaveLength(1); [...'ἀἈῆᾳΐ'].forEach(ch => expect(inFile(FILES[k].has, ch.codePointAt(0)) || inFile(FILES[k].more[0].has, ch.codePointAt(0)), k + ch).toBe(true)); expect(FILES[k].lacks?.['el-polyton']).toBeUndefined(); });
});
