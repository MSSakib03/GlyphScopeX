// Which contours of a glyph with layers go into the font as they are drawn. The records are those of layers.js, which knows
// more: this is for the tools that layers.js itself is built on, and those that look at every glyph of a font.

const inks = (g) => g?.meta?.layers?.filter?.(l => l?.kind === 'ink') || [];
const other = (l) => l.out === false || l.mode === 'cut' || l.mode === 'keep';
/**
 * How many contours, from the first on, are ink of one kind: all of them, or those under the lowest layer that is cut out, kept
 * or left out of the font. Taken together with that layer's, a hole would be ink.
 */
export const plainContours = (g) => { const l = inks(g); const at = l.findIndex(other); return at < 0 ? g.contours.length : l.slice(0, at).reduce((n, x) => n + x.n, 0); };
/** The contours (their numbers) of layers that are left out of the font. */
export const leftOutContours = (g) => { let at = 0; return new Set(inks(g).flatMap((l) => { const from = at; at += l.n; return l.out === false ? Array.from({ length: l.n }, (_, k) => from + k) : []; })); };
/** The layer records once the plain contours have become `n` others: they are one layer. */
export const withPlain = (g, n) => {
  let left = inks(g).findIndex(other); const top = left;
  return g.meta.layers.flatMap((l) => { if (l?.kind !== 'ink' || left <= 0) return [l]; left--; if (left < top - 1) return []; const { hid: _, fix: __, ...rest } = l; return [{ ...rest, n }]; });
};
/**
 * The layer records once each contour has become `sizes[i]` others where it stood (0: it went): every layer keeps what was made of its
 * own, and what is made of a hidden or locked shape is hidden or locked too. The records themselves when nothing is another number.
 */
export const runsAfter = (g, sizes) => {
  const recs = g.meta?.layers; const l = inks(g); if (!l.length || sizes.every(n => n === 1) || l.reduce((n, x) => n + x.n, 0) !== sizes.length) return recs;
  let at = 0;
  return recs.map((x) => {
    if (x?.kind !== 'ink') return x;
    const own = sizes.slice(at, at + x.n); at += x.n; let k = 0; const starts = own.map((n) => { const from = k; k += n; return from; });
    const next = { ...x, n: k }; ['hid', 'fix'].forEach((key) => { if (!x[key]) return; const those = x[key].flatMap(i => Array.from({ length: own[i] || 0 }, (_, j) => starts[i] + j)); if (those.length) next[key] = those; else delete next[key]; });
    return next;
  });
};
/** Whether the drawing layers of a glyph hold as many contours each in one state of it as in another. */
export const sameRuns = (a, b) => inks(a).map(l => l.n).join() === inks(b).map(l => l.n).join();
