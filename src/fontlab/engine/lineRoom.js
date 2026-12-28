// The room a line needs, from words as they are really set: a conjunct with a vowel below it reaches lower, and a letter with
// two marks higher, than any glyph alone. Says which words reach furthest, how much is left to the edge of the line, what
// Windows cuts, and by how much two lines come near each other.

import { inkBounds } from './project';
import { setVerticalMetrics } from './edits';
import { FS } from './tables/os2';
import { shownProject } from './nastaliq';

/** Adds the reach of shaped words (collisions.js `shapeWords`) to `far`: { top: { y, word }, bottom: { y, word } }. `bounds`: a Map kept between calls. */
export const reachOf = (p, words, far = { top: null, bottom: null }, bounds = new Map()) => {
  p = shownProject(p); const box = (gid) => { if (!bounds.has(gid)) bounds.set(gid, p.glyphs[gid] && !p.glyphs[gid].removed ? inkBounds(p, gid) : null); return bounds.get(gid); };
  let { top, bottom } = far;
  words.forEach((w) => w.glyphs.forEach((g) => { const b = box(g.gid); if (!b || !g.gid) return; if (!top || b.yMax + g.y > top.y + 0.5) top = { y: Math.ceil(b.yMax + g.y), word: w }; if (!bottom || b.yMin + g.y < bottom.y - 0.5) bottom = { y: Math.floor(b.yMin + g.y), word: w }; }));
  return { top, bottom };
};

/** The line of the font: { top, bottom, gap, win: [top, bottom] }. */
export const lineOf = (p) => { const typo = !!(p.os2.fsSelection & FS.USE_TYPO_METRICS); return { top: typo ? p.os2.sTypoAscender : p.hhea.ascender, bottom: typo ? p.os2.sTypoDescender : p.hhea.descender, gap: (typo ? p.os2.sTypoLineGap : p.hhea.lineGap) || 0, win: [p.os2.usWinAscent, -p.os2.usWinDescent] }; };

/**
 * What to say of it.
 * @returns {{ over: number, under: number, cutTop: number, cutBottom: number, between: number, fits: boolean, want: { top, bottom } }}
 *   over, under: room left inside the line above and below (negative: it reaches out); cut: units Windows cuts off; between: from the lowest ink
 *   of one line to the highest of the next (negative: they can touch); want: a line that holds every word with a little air
 */
export const roomSaid = (p, far) => {
  const line = lineOf(p); const top = far.top?.y ?? 0; const bottom = far.bottom?.y ?? 0; const air = Math.round(p.upm * 0.02);
  const over = line.top - top; const under = bottom - line.bottom; const cutTop = Math.max(0, top - line.win[0]); const cutBottom = Math.max(0, line.win[1] - bottom);
  return { over, under, cutTop, cutBottom, between: line.top - line.bottom + line.gap - (top - bottom), fits: over >= 0 && under >= 0 && !cutTop && !cutBottom, want: { top: Math.max(line.top, top + air), bottom: Math.min(line.bottom, bottom - air) } };
};
/** The line made to hold every word; the Windows limits never get smaller. */
export const withRoom = (p, { top, bottom }) => setVerticalMetrics(p, { ascender: top, descender: bottom, sTypoAscender: top, sTypoDescender: bottom, usWinAscent: Math.max(p.os2.usWinAscent, top), usWinDescent: Math.max(p.os2.usWinDescent, -bottom) });
/** Only the limits of Windows raised, the lines as far apart as they are. */
export const withoutCuts = (p, far) => setVerticalMetrics(p, { usWinAscent: Math.max(p.os2.usWinAscent, far.top?.y ?? 0), usWinDescent: Math.max(p.os2.usWinDescent, -(far.bottom?.y ?? 0)) });
