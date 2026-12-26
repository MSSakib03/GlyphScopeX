// The list of problems as work to be done (Q10): how much of a text each problem touches, so that the ones a reader meets come
// first, and how many are solved since the list was first looked at.

import { scriptOf } from './scripts';
import { exactBounds } from './outline';
import { resolveContours } from './project';

const RANK = { error: 0, warning: 1, info: 2 };
/** How often each character comes in some words: character → share of the words it is in (0 to 1). */
export const sharesIn = (words) => { const n = new Map(); words.forEach(w => new Set(w).forEach(c => n.set(c, (n.get(c) || 0) + 1))); return new Map([...n].map(([c, k]) => [c, k / Math.max(1, words.length)])); };
/**
 * Of a hundred words of a text, how many show a problem: those with one of its letters. null for a problem of the whole font.
 * @param {{ glyphs?: number[] }} issue  @param {string[]} words
 */
export const wordsTouched = (p, issue, words) => {
  if (!issue.glyphs?.length || !words.length) return null; const chars = new Set(); let forms = 0;
  issue.glyphs.forEach((i) => { const g = p.glyphs[i]; if (!g) return; if (g.unicodes?.length) g.unicodes.forEach(c => chars.add(String.fromCodePoint(c))); else if (g.meta?.conjunct?.text) chars.add(g.meta.conjunct.text); else forms++; });
  const hit = words.filter(w => [...chars].some(c => w.includes(c))).length; return Math.min(100, Math.round((hit / words.length) * 100) || (chars.size || forms ? 0 : 0));
};
/** Problems first by how grave they are, then by how much of a text shows them; those of the whole font before those of a few letters. */
export const inOrder = (p, issues, words) => issues.map(i => ({ ...i, seen: wordsTouched(p, i, words) })).sort((a, b) => RANK[a.severity] - RANK[b.severity] || (b.seen ?? 101) - (a.seen ?? 101));

/**
 * What was found so far and what is left. `was`: what this gave last time (null at first).
 * @returns {{ found: Map<string, string>, solved: string[], done: number, total: number }}  found: id → title of every problem there was, notes left out
 */
export const progressOf = (was, issues) => { const found = new Map(was?.found || []); const now = issues.filter(i => i.severity !== 'info'); now.forEach(i => found.set(i.id, i.title)); const open = new Set(now.map(i => i.id)); const solved = [...found].filter(([id]) => !open.has(id)).map(([, title]) => title); return { found, solved, done: solved.length, total: found.size }; };
/** The scripts a list of words is wanted for: those of the letters of the font, the one with most letters first. */
export const scriptsWithLetters = (p) => { const n = new Map(); p.glyphs.forEach(g => !g.removed && g.unicodes.forEach((c) => { if (/\p{L}/u.test(String.fromCodePoint(c))) { const s = scriptOf(c); n.set(s, (n.get(s) || 0) + 1); } })); return [...n].sort((a, b) => b[1] - a[1]).map(([s]) => s); };

/**
 * Letters built from a letter and its accent that want a look (C17): the accent touches the letter, hangs far off it, or reaches out of the line.
 * @returns {{ gid: number, why: 'touch'|'far'|'line' }[]}
 */
export const accentsToLook = (p) => {
  const top = Math.max(p.hhea.ascender, p.os2.sTypoAscender || 0); const low = Math.min(p.hhea.descender, p.os2.sTypoDescender || 0);
  return p.glyphs.flatMap((g, gid) => {
    const ch = g.unicodes?.length ? String.fromCodePoint(g.unicodes[0]) : ''; if (g.removed || !(g.components?.length > 1) || !ch || ch.normalize('NFD').length < 2 || !/\p{L}/u.test(ch)) return [];
    const at = (c) => { const b = exactBounds(resolveContours(p, c.glyph)); return b && { x0: b.xMin + c.dx, x1: b.xMax + c.dx, y0: b.yMin + c.dy, y1: b.yMax + c.dy }; }; const [base, ...marks] = g.components.map(at); if (!base) return [];
    for (const m of marks) { if (!m) continue; const gap = m.y0 >= (base.y0 + base.y1) / 2 ? m.y0 - base.y1 : base.y0 - m.y1; const joined = /[\u0327\u0328\u031B\u0321\u0322\u0335-\u0338]/.test(ch.normalize('NFD')); if (!joined && gap < p.upm * 0.008 && m.x1 > base.x0 && m.x0 < base.x1) return [{ gid, why: 'touch' }]; if (gap > p.upm * 0.16) return [{ gid, why: 'far' }]; if (m.y1 > top || m.y0 < low) return [{ gid, why: 'line' }]; }
    return [];
  });
};
