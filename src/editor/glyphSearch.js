import { glyphOutlineProblems } from '../fontlab/engine/outlineChecks';
import { hasDrawing, needsDrawing } from '../fontlab/engine/drawn';
import { FLAGS } from './editorUtils';
import { isLink } from '../fontlab/engine/metricsExpr';
import { typedCodes } from '../utils/glyphSearch';
import { isNameQuery, namedBy, namesAnything, nameRank } from './charNames';

// One search box, like FontLab's and Glyphs' smart filters. Plain text finds characters, names
// and code points; these words narrow it down and can be combined:
//   is:empty is:drawn is:component is:changed is:unencoded is:hidden is:flagged is:linked is:problem
//   has:note has:tags   tag:done tag:"to do"   flag:red   width<500 width >= 600   *.ss01 (wildcards in names)
export const SEARCH_WORDS = [
  ['is:empty', 'No drawing yet'], ['is:drawn', 'Has a drawing'], ['is:component', 'Built from other glyphs'], ['is:changed', 'Changed in this project'],
  ['is:unencoded', 'No code point (ligatures, alternates)'], ['is:flagged', 'Has a colour flag'], ['is:hidden', 'Left out of downloads'], ['is:linked', 'Spacing linked to another glyph'], ['is:problem', 'Outline needs care (Problems)'],
  ['has:note', 'Has a note'], ['has:tags', 'Has tags'], ['flag:red', 'Red flag (or amber, green, blue, purple, grey)'], ['tag:', 'Has this tag (tag:"to do" with spaces)'], ['width<500', 'Narrower than 500 units'],
];
// whether the text is a glyph's own name: then it means that glyph, not its letters one by one
const names = new WeakMap();
const isName = (project, s) => { let set = names.get(project.glyphs); if (!set) { set = new Set(project.glyphs.filter(g => !g.removed).map(g => g.name)); names.set(project.glyphs, set); } return set.has(s); };
const typed = new WeakMap(); // the glyphs → the last text and its characters
/** The characters of a typed text as the font has them: a base and its mark (ড + ়, e + ´) are the one letter for both. */
const codesIn = (project, s) => { let had = typed.get(project.glyphs); if (had?.s !== s) { had = { s, codes: typedCodes(s, project.glyphs.flatMap(g => (g.removed ? [] : g.unicodes))) }; typed.set(project.glyphs, had); } return had.codes; };
/** The one character a text stands for, or null when it is more than one. */
export const oneCode = (project, text) => { const s = text.trim(); if ([...s].length === 1) return s.codePointAt(0); if (!/^\P{M}\p{M}+$/u.test(s)) return null; const whole = s.normalize('NFC'); if ([...whole].length === 1) return whole.codePointAt(0); const codes = codesIn(project, s); return codes.size === 1 ? [...codes][0] : null; };
/** A glyph's own name as words are looked for in it: the figures of uni09AB are a code point, not letters, unless the word begins as such a name does. */
const ownName = (low) => (/^u(ni)?[0-9a-f]/.test(low) ? (n) => n.toLowerCase() : (n) => n.replace(/(?:uni|u)[0-9A-F]{4,6}/g, '~').toLowerCase());
// the glyphs a word finds by name: by the name of their character ("acute", "ka", "alef") or by part of their own ("uni03", "ss01")
const named = new WeakMap();
const byName = (project, s) => {
  let had = named.get(project.glyphs);
  if (had?.s !== s) {
    // (the figures of a name like uni09AB are a code point, not letters: "ab" does not mean that glyph, "uni09" does)
    const low = s.toLowerCase(); const own = ownName(low);
    had = { s, set: new Set(project.glyphs.filter(g => !g.removed && (g.unicodes.some(cp => namedBy(cp, s)) || (low.length > 2 && own(g.name).includes(low))))) }; named.set(project.glyphs, had);
  }
  return had.set;
};
/**
 * Where a glyph stands among those a search found: 0 its character is called just that, 1 the words are in its name,
 * 2 they are in the glyph's own name, 3 anything else. Lists put the lower first.
 */
export const searchRank = (project, gid, q) => {
  const s = (q || '').trim(); const g = project.glyphs[gid]; if (!isNameQuery(s) || !g) return 3;
  const ranks = g.unicodes.filter(cp => namedBy(cp, s)).map(cp => nameRank(cp, s)); return ranks.length ? Math.min(...ranks) : byName(project, s).has(g) ? 2 : 3;
};
const plainMatch = (project, g, s) => {
  const said = /^(?:u\+|0x)([0-9a-f]{1,6})$/i.exec(s); if (said && !isName(project, s)) return g.unicodes.includes(parseInt(said[1], 16)); // written as a code point, it is one
  const u = /^([0-9a-f]{4,6})$/i.exec(s);
  if (u && g.unicodes.includes(parseInt(u[1], 16))) return true;
  // one character means that character (or a glyph named just that)
  if ([...s].length === 1) return g.unicodes.includes(s.codePointAt(0)) || g.name === s;
  // a word of two letters or more is a name first: only when it names nothing in the font is it its letters one by one
  // (and a word that names characters the font does not have finds none: "acute" is not a, c, e, t and u)
  if (isNameQuery(s) && !isName(project, s)) { const found = byName(project, s); if (found.size || (s.length > 3 && namesAnything(s))) return found.has(g); } // (three letters are as likely letters: "the" is also a syllable of Cherokee)
  if ([...s].length > 1 && !/[*?]/.test(s) && !isName(project, s) && (/\p{M}/u.test(s) ? [...codesIn(project, s)].some(cp => g.unicodes.includes(cp)) : g.unicodes.some(cp => s.includes(String.fromCodePoint(cp))))) return true;
  if (/[*?]/.test(s)) return new RegExp(`^${s.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*+/g, '.*').replace(/\?/g, '.')}$`, 'i').test(g.name);
  return (isNameQuery(s) ? ownName(s.toLowerCase())(g.name) : g.name.toLowerCase()).includes(s.toLowerCase());
};
const wordMatch = (project, gid, w) => {
  const g = project.glyphs[gid];
  const meta = g.meta || {};
  const [, k = '', said = ''] = /^([^:]*):(.*)$/s.exec(w.toLowerCase()) || []; // (without the colon it is a word like any other: a glyph called "flag"); a tag may have colons and, in quotes, spaces
  const v = said.replace(/^"([^"]*)"?$/, '$1');
  if (k === 'is') {
    if (v === 'empty') return needsDrawing(g, project);
    if (v === 'drawn') return hasDrawing(project, g);
    if (v === 'component' || v === 'composite') return !!g.components?.length;
    if (v === 'changed' || v === 'edited') return !!g.edited;
    if (v === 'problem' || v === 'problems') return glyphOutlineProblems(g).length > 0;
    if (v === 'unencoded') return !g.unicodes.length;
    if (v === 'flagged') return !!meta.flag;
    if (v === 'hidden') return !!meta.noExport;
    if (v === 'linked') return !!(meta.metrics && Object.values(meta.metrics).some(isLink));
    return false;
  }
  if (k === 'has') return v === 'note' ? !!meta.note : v === 'tags' ? !!meta.tags?.length : v === 'flag' ? !!meta.flag : false;
  if (k === 'tag') return (meta.tags || []).some(t => t.toLowerCase() === v);
  if (k === 'flag') return !!meta.flag && (FLAGS.find(f => f.value === meta.flag)?.label.toLowerCase() === v || meta.flag.toLowerCase() === v);
  const m = /^(width|w)\s*(<=|>=|<|>|=)\s*(-?\d+)$/.exec(w.toLowerCase());
  if (m) { const a = g.advance; const n = +m[3]; return m[2] === '<' ? a < n : m[2] === '>' ? a > n : m[2] === '<=' ? a <= n : m[2] === '>=' ? a >= n : a === n; }
  return null; // not a filter word
};
export const matches = (project, gid, q) => {
  const s = (q || '').trim();
  if (!s) return true;
  const g = project.glyphs[gid];
  const words = s.replace(/(^|\s)(width|w)\s*(<=|>=|<|>|=)\s*(?=-?\d)/gi, '$1$2$3').match(/tag:"[^"]*"?|\S+/gi);
  const special = words.map(w => wordMatch(project, gid, w));
  if (special.every(x => x === null)) return plainMatch(project, g, s);
  return words.every((w, i) => (special[i] === null ? plainMatch(project, g, w) : special[i]));
};
/** The characters of a list that a search finds: by themselves, their code points and names. They have no glyph yet, so filter words (is:drawn) find none. */
export const matchingChars = (cps, q, nameOf) => {
  const s = (q || '').trim(); if (!s) return cps;
  const p = { glyphs: cps.map(cp => ({ unicodes: [cp], name: nameOf(cp), meta: {} })) }; const words = s.match(/\S+/g).some(w => /^(is|has|tag|flag):|^(width|w)\s*[<>=]/i.test(w));
  return words ? [] : cps.filter((_, i) => plainMatch(p, p.glyphs[i], s));
};
/** Whether a glyph is asked for: a word such as "extremes" means a command, not its letters. One character, a code point, text beyond Latin letters, or a name that holds the word. */
const glyphWanted = (g, s) => [...s].length === 1 || /^u\+/i.test(s) || /[^\u0020-\u024F\s]/.test(s) || g.name.toLowerCase().includes(s.toLowerCase());
/** The glyphs the box of commands lists for a text (/name: only by their names), at most so many: those called just that first, then as the lists put them (searchRank), else in the order of the font. */
export const glyphsFor = (project, q, most = 30) => {
  const typed = (q || '').trim(); const slashed = /^\/./.test(typed); const s = slashed ? typed.slice(1) : typed; if (!s) return [];
  const found = []; project.glyphs.forEach((g, i) => { if (!g.removed && (slashed ? g.name.toLowerCase().includes(s.toLowerCase()) : glyphWanted(g, s) && matches(project, i, s))) found.push(i); });
  const rank = new Map(found.map(i => [i, project.glyphs[i].name === s ? -1 : searchRank(project, i, s)]));
  return found.sort((a, b) => rank.get(a) - rank.get(b)).slice(0, most);
};
