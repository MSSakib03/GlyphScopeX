// A traced outline put in its glyph: the same for a sheet of letters and for a picture of each.

import { setGlyphProps, setOutline, setSpacing } from '../fontlab/engine/edits';
import { inkBounds } from '../fontlab/engine/project';
import { boundsOfContours } from '../fontlab/engine/outline';
import { letterSides } from '../fontlab/engine/pictureFit';
import { SCRIPT_BY_ID, isConsonant, scriptOf } from '../fontlab/engine/scripts';

const isMark = (cp) => cp !== undefined && cp !== null && /[\p{Mn}\p{Me}]/u.test(String.fromCodePoint(cp));

/**
 * Where a mark without a width has the middle of its ink: where it was drawn before, else over the
 * middle of a usual letter of its script, which stands before the point the mark starts from.
 */
const markCentre = (p, gid, cp) => {
  const had = inkBounds(p, gid); if (had) return (had.xMin + had.xMax) / 2;
  const script = cp === undefined || cp === null ? null : scriptOf(cp);
  const widths = p.glyphs.flatMap(g => (!g.removed && g.advance > 0 && g.unicodes.some(c => /\p{L}/u.test(String.fromCodePoint(c)) && (!SCRIPT_BY_ID[script] || script === 'Zinh' || scriptOf(c) === script) && (!SCRIPT_BY_ID[script]?.virama || isConsonant(script, c))) ? [g.advance] : [])).sort((a, b) => a - b);
  const half = (widths[widths.length >> 1] || p.upm * 0.6) / 2;
  return SCRIPT_BY_ID[script]?.dir === 'rtl' ? half : -half;
};

/**
 * Put a traced outline in a glyph and give it its sides. A mark that has no width keeps none: with one,
 * it and all that follows would move on past the letter.
 * @param {{ cp?: number, added?: boolean, vertical?: boolean, advance?: number }} at  `added`: the glyph is new, so
 *   its width says nothing yet; `advance`: the width of a letter from a vertical column
 */
export const putTraced = (p, gid, contours, { cp, added = false, vertical = false, advance } = {}) => {
  const g = p.glyphs[gid]; const drawn = g.contours?.length || g.components?.length;
  const none = added ? isMark(cp) : g.advance === 0 && (drawn || isMark(cp) || !g.unicodes.length);
  const mid = none ? markCentre(p, gid, cp) : 0;
  const q = setOutline(p, gid, { contours, components: [] });
  if (none) { const b = boundsOfContours(contours); return b ? setSpacing(q, gid, { lsb: Math.round(mid - (b.xMax - b.xMin) / 2), advance: 0 }) : q; }
  if (vertical) return setGlyphProps(q, gid, { advance });
  const side = letterSides(q, cp); return setSpacing(q, gid, { lsb: side, rsb: side });
};
