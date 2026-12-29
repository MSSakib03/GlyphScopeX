// How far a font is: one count for the status line, Progress, the font map, the Font tab and Export.
// Each glyph that shows something is either drawn by hand or made for the person (a conjunct built
// from its letters, a form that is still a copy of its letter, a letter put together from parts);
// the rest are empty. Spaces, invisible characters, the dotted circle and .notdef are not counted:
// nobody draws them.

import { hasDrawing, isBlank, needsDrawing } from './drawn';
import { formState } from './conjuncts';
import { drawingOf, drawnSince } from './variants';

/** A short mark of an outline: the same for the same points, another as soon as one of them moves. */
export const shapeMark = (contours = []) => { let n = 0; let a = 0; let b = 0; contours.forEach((c, i) => c.forEach((pt, j) => { n++; a = (a + Math.round(pt.x * 10) * (j + 1 + i * 7)) % 1000003; b = (b + Math.round(pt.y * 10) * (j + 3 + i * 11)) % 1000003; })); return `${contours.length}.${n}.${a}.${b}`; };

/** Whether a letter or form that was begun for the person is still as it was made (a design or a headline style that is on does not count as drawing). */
export const stillBegun = (g) => !!g.meta?.begun && g.meta.begun === shapeMark(drawingOf(g));

/** How a glyph stands: 'blank' (never drawn), 'empty' (waits for a drawing), 'hand' (drawn by hand) or 'made' (made automatically). */
export const drawnState = (p, gid) => {
  const g = p.glyphs[gid]; if (!g || g.removed || gid === 0 || isBlank(g, p)) return 'blank';
  if (!hasDrawing(p, g)) return needsDrawing(g, p) ? 'empty' : 'blank'; // (left empty by the maker of an opened font: as it was meant)
  if (g.meta?.conjunct && g.meta.conjunct.live !== false) return 'made';
  // a joining form begun from its letter ("Begin the forms") is made for the person until they change it
  if (stillBegun(g)) return 'made';
  if (g.meta?.madeAs !== undefined && g.meta.tags?.includes('joining form') && !drawnSince(g)) return 'made'; // (the forms of joined writing, cursive.js)
  return ['copy', 'parts'].includes(formState(p, gid)) ? 'made' : 'hand';
};

const kept = new WeakMap();
/**
 * The count of a font. `total` = `hand` + `made` + `empty`; `chars` and `slots` split the empty ones into
 * characters and glyphs without a character (conjuncts, forms, ligatures).
 * @returns {{ total: number, hand: number, made: number, empty: number, chars: number, slots: number }}
 */
export const countDrawn = (p) => {
  const had = kept.get(p.glyphs); if (had && had.p === p) return had.count; // (one count for every place that shows it)
  const count = { total: 0, hand: 0, made: 0, empty: 0, chars: 0, slots: 0 };
  p.glyphs.forEach((g, gid) => { const s = drawnState(p, gid); if (s === 'blank') return; count.total++; count[s]++; if (s === 'empty') count[g.unicodes.length ? 'chars' : 'slots']++; });
  kept.set(p.glyphs, { p, count }); return count;
};

const n = (v) => v.toLocaleString('en');
/** "5 of 296 glyphs drawn · 8 made for you": what was made automatically is never counted as drawn. */
export const drawnText = (c) => `${n(c.hand)} of ${n(c.total)} glyph${c.total === 1 ? '' : 's'} drawn${c.made ? ` · ${n(c.made)} made for you` : ''}`;
/** The same, said in full for Progress and Export. */
export const drawnLine = (c) => [`${n(c.hand)} drawn by hand`, c.made ? `${n(c.made)} made for you from them` : '', c.empty ? `${n(c.empty)} empty${c.chars && c.slots ? ` (${n(c.chars)} character${c.chars === 1 ? '' : 's'}, ${n(c.slots)} conjunct${c.slots === 1 ? '' : 's'} and forms)` : ''}` : ''].filter(Boolean).join(' · ');
