// Which tools a script needs beyond drawing its letters. Shared shapes, ligatures and marks are
// for every script; the rest come with the script (or a Unicode block of it) that is chosen.

import { ask } from './ask';
import { sameProject } from '../fontlab/engine/equal';
import { SCRIPTS, SCRIPT_BY_ID, mainScriptOf, scriptOf } from '../fontlab/engine/scripts';
import { perFont } from '../fontlab/engine/perFont';
import { hasJoiningLetters } from '../fontlab/engine/joining';
import { CLUSTER_FORM, conjunctGlyph, formsWaiting, makeClusterForms, missingJoiners, testConjuncts } from '../fontlab/engine/conjuncts';
import { putGlyph } from '../fontlab/engine/edits';
import { keepLocked } from '../fontlab/engine/lockedLayers';
import { changePieces, setEnds } from '../fontlab/engine/live';
import { plural } from '../utils/utils';
import { compileProject } from '../fontlab/engine/project';
import { readyForFont } from '../fontlab/engine/layerOps';
import { sameOutline } from './commands';

import { familiesOf } from '../fontlab/engine/families';
import { profileOf } from '../fontlab/engine/scriptProfiles';
import { isNastaliq } from '../fontlab/engine/nastaliq';

const CJK = new Set(['Hani', 'Hira', 'Kana', 'Bopo']);
const model = (id) => SCRIPT_BY_ID[id]?.model;
export const FORM_PAGES = [
  { id: 'shapes', label: 'Shared shapes', hint: 'Draw a shape once, set dots and marks on it', when: (p, id) => id === 'Arab' || familiesOf(p, id).length > 0 },
  { id: 'joining', label: 'Joining forms', hint: 'Alone, first, middle and last', when: (p, id) => ['arabic', 'mongolian'].includes(model(id)) && hasJoiningLetters(p) },
  { id: 'nastaliq', label: 'Nastaliq', hint: 'Words that step down, forms by neighbour, dots', when: (p, id) => id === 'Arab' && isNastaliq(p) },
  { id: 'cursive', label: 'Joined writing', hint: 'Letters that run into each other', when: (p, id) => ['Latn', 'Cyrl', 'Grek', 'Armn', 'Geor', 'Copt', 'Glag'].includes(id) },
  { id: 'clusters', label: 'Conjunct forms', hint: 'Half, below, reph and others', when: (p, id) => !!SCRIPT_BY_ID[id]?.virama },
  { id: 'syllables', label: 'Syllables', hint: 'Hangul built from jamo', when: (p, id) => id === 'Hang' },
  { id: 'compose', label: 'Characters from parts', hint: '明 = ⿰日月', when: (p, id) => id === 'Hani' },
  { id: 'square', label: 'The square and strokes', hint: 'Guides for the square, and how many strokes', when: (p, id) => CJK.has(id) },
  { id: 'vertical', label: 'Vertical forms', hint: 'Marks and small kana for vertical lines', when: (p, id) => CJK.has(id) || id === 'Hang' },
  { id: 'ligatures', label: 'Ligatures', hint: 'Letters written as one', when: (p, id) => id !== 'Hang' && !CJK.has(id) },
  { id: 'marks', label: 'Places for marks', hint: 'Where vowel signs and accents sit', when: (p, id) => id !== 'Hang' && !CJK.has(id) },
];
export const pagesFor = (p, id) => (id ? FORM_PAGES.filter(x => x.when(p, id)) : []);

/** The scripts a font has letters of: the one it is made for, then those with most letters. */
export const scriptsInFont = (p) => inFont(p, mainScriptOf(p));
const inFont = perFont((p, main) => {
  const n = new Map(); p.glyphs.forEach(g => !g.removed && g.unicodes.forEach((cp) => { const id = scriptOf(cp); if (SCRIPT_BY_ID[id] && id !== 'Zsym') n.set(id, (n.get(id) || 0) + 1); }));
  return [...n].sort((a, b) => (b[0] === main) - (a[0] === main) || b[1] - a[1]).map(([id]) => id);
});
/** The script a group of the font table stands for ("script:Arabic", a Unicode block), or null. */
export const scriptOfGroup = (group, blockByName) => {
  if (group?.startsWith('script:')) return SCRIPTS.find(s => s.name === group.slice(7))?.id || null;
  const b = group?.startsWith('block:') ? blockByName(group.slice(6)) : null; if (!b) return null;
  for (let cp = b.start; cp <= Math.min(b.end, b.start + 200); cp++) { const id = scriptOf(cp); if (SCRIPT_BY_ID[id] && id !== 'Zsym') return id; }
  return null;
};

/** Ligatures worth having in a script. */
export const LIGATURES = {
  Latn: 'fi fl ff ffi ffl fj tt ft ct st Th', Arab: 'لا لأ لإ لآ لله الله لم لج لح لخ لمح لمج محمد بج بح نج نح تج تح في كا كل كم', Armn: 'մն մե մի վն մխ', Hebr: 'אל', Thai: 'ฤๅ ฦๅ',
  Grek: 'αι ει ου', Cyrl: 'тт гг', Taml: 'கு கூ சு சூ டு டூ', Mlym: 'ക്ക ങ്ക', Syrc: 'ܬܐ', Geor: 'და', Beng: 'রু রূ শু গু হু হৃ ন্তু স্তু', Deva: 'रु रू हृ दृ', Gujr: 'રુ રૂ જી હૃ',
};
/**
 * Which of these conjuncts the font has no way to write yet. One that comes out joined by the reph, ra-phala and the
 * like the maker drew is not made again from whole letters: its glyph would push those forms out of every word.
 * @returns {Promise<{ texts: string[], shaped: Map<string, object> }>} `shaped`: how the font sets each now (testConjuncts)
 */
export const conjunctsToMake = async (p, texts) => {
  const { getHarfBuzz } = await import('../utils/hb');
  await readyForFont(p);
  // forms that still wait for their drawing (an empty reph) count as there: they come before a glyph for the pair
  const waits = new Set(formsWaiting(p).map(f => f.gid)); const block = [[[0, 0], [0, 100], [100, 100], [100, 0]].map(([x, y]) => ({ x, y, on: true }))];
  const q = waits.size ? { ...p, glyphs: p.glyphs.map((g, i) => (waits.has(i) && !g.components?.length ? { ...g, contours: block } : g)) } : p;
  const shaped = new Map(testConjuncts(await getHarfBuzz(), compileProject(q), q, texts).map(x => [x.text, x]));
  return { shaped, texts: texts.filter((x) => { const s = shaped.get(x); return conjunctGlyph(p, x) >= 0 || !(s?.joined && s.glyphs.length > 1); }) };
};

/**
 * Whether what a tool would make (`made`: the project it gives) may take the place of what is there. A glyph that knows
 * how it was made is left alone by the tool once it is redrawn; one from an older project can't tell, so the person is asked.
 */
export const mayReplace = async (t, p, made) => {
  const gone = p.glyphs.flatMap((g, i) => (!g.removed && g.contours?.length && g.meta?.madeAs === undefined && made.glyphs[i] && !sameOutline(g.contours, made.glyphs[i].contours) ? [g.name] : []));
  return !gone.length || ask({ title: t(gone.length === 1 ? 'Make it again?' : 'Make them again?'), text: t(gone.length === 1 ? '{list} is there already. If you redrew it, your drawing is lost; Undo brings it back.' : '{list} are there already. If you redrew any, your drawings are lost; Undo brings them back.', { list: `${gone.slice(0, 6).join(', ')}${gone.length > 6 ? '…' : ''}` }), yes: t('Make again'), danger: true });
};
/** What a script calls the way it joins consonants. */
export const clusterKind = (id) => CLUSTER_FORM[id] || 'below';
/** The forms consonants take in clusters (makeClusterForms), with the signs they are typed with where the font lacks them: without those no rule could be written. */
export const clusterForms = (p, script, o) => makeClusterForms(missingJoiners(p, script).reduce((q, cp) => putGlyph(q, { unicodes: [cp], advance: 0 }).project, p), script, o);
/** What was made, in words: some forms begin as copies of their letters, the others are empty. `res`: the answer of clusterForms for `p`. */
export const formsMade = (p, res) => {
  const made = res.project.glyphs.filter((g, i) => !g.removed && !g.unicodes.length && (!p.glyphs[i] || p.glyphs[i].removed)); const bare = made.filter(g => !g.components?.length && !g.contours?.length).length; const copies = made.length - bare;
  if (!made.length) return `${plural(res.rules, 'rule')} made for forms that were there. Test again.`;
  const what = !bare ? (copies === 1 ? 'a copy of its letter, to be redrawn' : 'each a copy of its letter, to be redrawn') : !copies ? 'empty, to be drawn' : `${copies} ${copies === 1 ? 'copy of a letter' : 'copies of letters'}, to be redrawn, and ${bare} empty, to be drawn`;
  return `${plural(made.length, 'form')} made: ${what}. Then test again.`;
};

/**
 * Change the project with a tool that gives { project, … }, and tell the page what it did (`then`
 * gets the tool's answer). When the tool fails, or what it made was given back (a locked layer), apply has said why and `then` is left out.
 * A `changed` that is a number is told without the letters that were given back.
 */
export const runTool = (apply, tool, label, then, opts) => {
  let r; let was; const done = apply((p) => { r = undefined; was = p; r = tool(p); return r.project; }, label, opts);
  setTimeout(() => { if (r && (done !== false || sameProject(was, r.project))) then?.(typeof r.changed === 'number' && done !== false ? { ...r, changed: Math.max(0, r.changed - keepLocked(was, r.project).kept.length) } : r); }, 0);
};

/** Of the letters a tool changed, those that stay changed: `apply` gives the ones with a locked layer back, and says so. */
export const staying = (p, made, gids) => { const back = new Set(keepLocked(p, made).kept.map(k => k.gid)); return gids.filter(i => !back.has(i)); };
/** Ends or corners (`how`, as setEnds takes it) on many letters, where `spotsOf(glyph)` finds a place for one. { project, n }: `n` letters have them now. */
export const endsOnMany = (p, gids, spotsOf, how) => { const got = []; const project = gids.reduce((q, i) => { const list = spotsOf(q.glyphs[i]); if (!list.length) return q; got.push(i); return setEnds(q, i, list, how); }, p); return { project, n: staying(p, project, got).length }; };

/** The strokes of many letters changed by `fn` (as changePieces takes it). { project, n }: `n` letters have it now. */
export const strokesOfMany = (p, gids, fn) => { const project = changePieces(p, gids, fn); return { project, n: staying(p, project, gids.filter(i => project.glyphs[i] !== p.glyphs[i])).length }; };

// Commands that belong to some scripts only: offered in a font that has letters of one of them
const VIRAMA_SCRIPTS = SCRIPTS.filter(s => s.virama).map(s => s.id);
export const COMMAND_SCRIPTS = { 'build-hangul': ['Hang'], 'vert-forms': ['Hani', 'Hira', 'Kana', 'Hang', 'Bopo'], conjuncts: VIRAMA_SCRIPTS };
/** Whether a command is for this font: one made for Hangul or for Chinese characters is not listed in a Latin or Bangla font. */
export const commandOffered = (p, id) => { const only = COMMAND_SCRIPTS[id]; if (!only) return true; const has = scriptsInFont(p); return only.some(s => has.includes(s)); };
/** The example a hint gives for naming picture files, in the font's own script: "ক.jpg" in a Bangla font, "a.jpg" in a Latin one. */
export const pictureNameFor = (p) => `${[...profileOf(mainScriptOf(p)).first][0] || 'a'}.jpg`;

/**
 * What the rules of a font of these scripts do, for the step of Progress and its page: conjuncts only
 * where consonants join, joining forms only in joined writing, vertical forms for the scripts set in columns.
 * @returns {{ title: string, text: string }}
 */
export const rulesStepFor = (p) => {
  const profs = scriptsInFont(p).map(id => profileOf(id)); const any = (f) => profs.some(f);
  const boxed = profs.length > 0 && profs.every(x => x.family === 'boxed');
  const parts = [any(x => x.conjuncts) && 'conjuncts', any(x => x.family === 'joined') && 'joining forms', !boxed && 'ligatures', !boxed && 'marks', any(x => x.vertical) && 'vertical forms', boxed && 'alternates'].filter(Boolean);
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts[0] || 'ligatures';
  return { title: list[0].toUpperCase() + list.slice(1), text: `Rules make ${list.replace(/ and marks$/, ' and alternates').replace(/^marks$/, 'alternates')} appear while typing.` };
};

/** Letters to show the styles with: some the font really has. */
export const sampleFor = (project) => {
  const has = new Set(project.glyphs.filter(g => !g.removed && g.contours?.length).flatMap(g => g.unicodes));
  const known = ['বাংলা ক্ষমা', 'आकाश क्ष', 'Hamburg', 'العربية', 'Привет', 'ελληνικά'].find(t => [...t].every(ch => ch === ' ' || has.has(ch.codePointAt(0))));
  // else a word of the font's own script that it can set, from the script's profile
  const own = scriptsInFont(project).flatMap(id => profileOf(id).words || []).find(t => [...t].every(ch => has.has(ch.codePointAt(0))));
  return known || own || [...has].filter(cp => /\p{L}/u.test(String.fromCodePoint(cp))).slice(0, 8).map(cp => String.fromCodePoint(cp)).join('');
};
