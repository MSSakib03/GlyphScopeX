// What the writer (fea.js) and the reader (feaRead.js) of feature code share: names, and what code has no way to say.

import { feaGlyph } from './ufo';
import { uniName } from './project';
import { sourceOf } from './source';
import { rightToLeftPairs } from './layoutMerge';
import { ruleHere } from './rules';

export const KERN1 = '@kern1.'; export const KERN2 = '@kern2.';
export const isKernGroup = (n) => n.startsWith(KERN1) || n.startsWith(KERN2);
/** The name each class has in code: only plain letters there, and no two alike (group name → @name). */
export const classNames = (groups) => {
  const out = new Map(); const used = new Set();
  const plain = (n) => /^@?[A-Za-z0-9_.]+$/.test(n);
  // names that can stay as they are choose first
  Object.keys(groups).sort((a, b) => plain(b) - plain(a) || (a < b ? -1 : 1)).forEach((n) => {
    const want = `@${[...n.replace(/^@/, '')].map(c => (/[A-Za-z0-9_.]/.test(c) ? c : c.codePointAt(0) > 126 ? uniName(c.codePointAt(0)) : '_')).join('')}`;
    let name = want; for (let k = 2; used.has(name); k++) name = `${want}_${k}`;
    used.add(name); out.set(n, name);
  });
  return out;
};
export const DESIGNED = ['cycle', 'edge', 'fit']; // made on the Design page
/** A glyph's name in the code of a font; null for one that code can't hold, or that is not in the font (any more): another app refuses code with such a name. */
export const glyphSaid = (p) => { const here = new Set(p.glyphs.flatMap(g => (g.removed ? [] : [g.name]))); return (n) => (here.has(n) ? feaGlyph(n) : null); };
/** What the code has no way to say: rules, pairs and groups with glyphs it can't name. */
export const leftOut = (p) => {
  const src = sourceOf(p); const groups = src.groups || {}; const said = glyphSaid(p); const no = (n) => !said(n); const here = ruleHere(p);
  const dropped = new Set(Object.keys(groups).filter(n => groups[n].length && groups[n].every(no)));
  const unsaid = (o) => Object.fromEntries(Object.entries(o || {}).filter(([k]) => k.split('|').some(n => (n.startsWith('@') ? !groups[n] || dropped.has(n) : no(n)))));
  return {
    rules: (p.rules || []).filter((w) => { if (DESIGNED.includes(w.kind)) return false; const r = here(w); return !r || [r.input, r.output, r.outputs, r.alternates, r.backtrack, r.lookahead].flat(3).some(n => n && no(n)); }),
    kerning: unsaid(src.kerning), kernIn: unsaid(src.kernIn),
    members: Object.fromEntries(Object.entries(groups).map(([n, m]) => [n, m.filter(no)]).filter(([, m]) => m.length)),
    dropped,
  };
};
/** Tells the pairs (by glyph or class name) of right-to-left text: a class goes by its first glyph. */
export const rtlPairs = (p, groups = {}) => {
  const at = new Map(); p.glyphs.forEach((g, i) => { if (!g.removed && !at.has(g.name)) at.set(g.name, i); });
  const rtl = rightToLeftPairs(p.glyphs); const id = (n) => at.get(n.startsWith('@') ? groups[n]?.find(x => at.has(x)) : n);
  return (l, r) => rtl(id(l), id(r));
};
/** A pair's value: in right-to-left text the first glyph moves as well as its advance. */
export const kernValue = (v, rtl) => (rtl ? `<${Math.round(v)} 0 ${Math.round(v)} 0>` : Math.round(v));

export const sameRule = (r) => JSON.stringify([r.feature, r.input, r.kind === 'ctx' ? [r.backtrack, r.lookahead, [].concat(r.output)] : r.output, r.flag || 0, (r.lang || '').trim()]);

/** The class each group of marks has in code (group → '@TOP'): plain letters, no two alike. */
export const markNames = (groups) => {
  const out = new Map(); const used = new Set();
  groups.forEach((c) => {
    const want = `@mark_${[...(c.name || 'marks').replace(/^mark_/, '')].map(x => (/[A-Za-z0-9_.]/.test(x) ? x : x.codePointAt(0) > 126 ? uniName(x.codePointAt(0)) : '_')).join('')}`; let n = want; for (let k = 2; used.has(n); k++) n = `${want}_${k}`;
    used.add(n); out.set(c, n);
  });
  return out;
};
