import { glyphOutlineProblems } from '../fontlab/engine/outlineChecks';
import { FLAGS } from './editorUtils';
import { isLink } from '../fontlab/engine/metricsExpr';

// One search box, like FontLab's and Glyphs' smart filters. Plain text finds characters, names
// and code points; these words narrow it down and can be combined:
//   is:empty is:drawn is:component is:changed is:unencoded is:hidden is:flagged is:linked is:problem
//   has:note has:tags   tag:done   flag:red   width<500 width>=600   *.ss01 (wildcards in names)
export const SEARCH_WORDS = [
  ['is:empty', 'No drawing yet'], ['is:drawn', 'Has a drawing'], ['is:component', 'Built from other glyphs'], ['is:changed', 'Changed in this project'],
  ['is:unencoded', 'No code point (ligatures, alternates)'], ['is:flagged', 'Has a colour flag'], ['is:hidden', 'Left out of downloads'], ['is:linked', 'Spacing linked to another glyph'], ['is:problem', 'Outline needs care (Problems)'],
  ['has:note', 'Has a note'], ['has:tags', 'Has tags'], ['flag:red', 'Red flag (or amber, green, blue, purple, grey)'], ['tag:', 'Has this tag'], ['width<500', 'Narrower than 500 units'],
];
const plainMatch = (g, s) => {
  const u = /^(?:u\+|0x)?([0-9a-f]{4,6})$/i.exec(s);
  if (u && g.unicodes.includes(parseInt(u[1], 16))) return true;
  // one character means that character (or a glyph named just that)
  if ([...s].length === 1) return g.unicodes.includes(s.codePointAt(0)) || g.name === s;
  if ([...s].length > 1 && !/[*?]/.test(s) && g.unicodes.some(cp => s.includes(String.fromCodePoint(cp)))) return true;
  if (/[*?]/.test(s)) return new RegExp(`^${s.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.')}$`, 'i').test(g.name);
  return g.name.toLowerCase().includes(s.toLowerCase());
};
const wordMatch = (project, gid, w) => {
  const g = project.glyphs[gid];
  const meta = g.meta || {};
  const [k, v = ''] = w.toLowerCase().split(':');
  if (k === 'is') {
    if (v === 'empty') return !g.contours?.length && !g.components?.length;
    if (v === 'drawn') return !!(g.contours?.length || g.components?.length);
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
  const words = s.split(/\s+/);
  const special = words.map(w => wordMatch(project, gid, w));
  if (special.every(x => x === null)) return plainMatch(g, s);
  return words.every((w, i) => (special[i] === null ? plainMatch(g, w) : special[i]));
};

