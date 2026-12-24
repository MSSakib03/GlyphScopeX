import { glyphOutlineProblems } from '../fontlab/engine/outlineChecks';
import { hasDrawing, needsDrawing } from '../fontlab/engine/drawn';
import { FLAGS } from './editorUtils';
import { isLink } from '../fontlab/engine/metricsExpr';
import { typedCodes } from '../utils/glyphSearch';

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
const plainMatch = (project, g, s) => {
  const said = /^(?:u\+|0x)([0-9a-f]{1,6})$/i.exec(s); if (said && !isName(project, s)) return g.unicodes.includes(parseInt(said[1], 16)); // written as a code point, it is one
  const u = /^([0-9a-f]{4,6})$/i.exec(s);
  if (u && g.unicodes.includes(parseInt(u[1], 16))) return true;
  // one character means that character (or a glyph named just that)
  if ([...s].length === 1) return g.unicodes.includes(s.codePointAt(0)) || g.name === s;
  if ([...s].length > 1 && !/[*?]/.test(s) && !isName(project, s) && (/\p{M}/u.test(s) ? [...codesIn(project, s)].some(cp => g.unicodes.includes(cp)) : g.unicodes.some(cp => s.includes(String.fromCodePoint(cp))))) return true;
  if (/[*?]/.test(s)) return new RegExp(`^${s.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.')}$`, 'i').test(g.name);
  return g.name.toLowerCase().includes(s.toLowerCase());
};
const wordMatch = (project, gid, w) => {
  const g = project.glyphs[gid];
  const meta = g.meta || {};
  const [, k, said] = /^([^:]*):?(.*)$/s.exec(w.toLowerCase()); // a tag may have colons and, in quotes, spaces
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

