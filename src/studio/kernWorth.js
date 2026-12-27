// Which proposed pairs are worth a person's time: those that change enough to be seen, and first of all those that real words
// have. A list of a thousand pairs is not looked at; most of them never stand beside each other.

import { bankOf } from './wordBank';
import { scriptOf } from '../fontlab/engine/scripts';

export const WORTH_MOST = 120;
/** How often two characters stand side by side in the practice words of a script: "ab" → times. */
export const pairCounts = (script) => { const n = new Map(); bankOf(script).forEach((w) => { const l = [...w]; for (let i = 1; i < l.length; i++) n.set(l[i - 1] + l[i], (n.get(l[i - 1] + l[i]) || 0) + 1); }); return n; };
/**
 * The proposals that matter, best first: the size of the change times how often words have the pair. A pair no practice word
 * has is kept only when its change is large and both its letters are everyday ones (Æ beside Þ can wait).
 * @returns {{ list, left: number }}  `left`: how many were left out
 */
export const worthLooking = (p, list, { most = WORTH_MOST } = {}) => {
  const counts = new Map(); const of = (s) => counts.get(s) || counts.set(s, pairCounts(s)).get(s); const least = p.upm * 0.01;
  const letters = new Map(); const everyday = (cp) => { if (cp === undefined) return false; const s = scriptOf(cp); if (!letters.has(s)) letters.set(s, new Set(bankOf(s).join(''))); return letters.get(s).has(String.fromCodePoint(cp)); };
  const scored = list.flatMap((x) => { const [a, b] = [x.left, x.right].map(i => p.glyphs[i].unicodes[0]); const n = a === undefined || b === undefined ? 0 : of(scriptOf(a)).get(String.fromCodePoint(a, b)) || 0; return x.change < (n ? least : least * 3) || (!n && !(everyday(a) && everyday(b))) ? [] : [{ x, s: x.change * (n ? 1 + Math.log2(1 + n) : 0.3) }]; });
  const out = scored.sort((a, b) => b.s - a.s || a.x.left - b.x.left || a.x.right - b.x.right).slice(0, most).map((q, i) => ({ ...q.x, rank: i + 1 })); return { list: out, left: list.length - out.length };
};
