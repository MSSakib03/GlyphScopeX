// The rhythm of a whole font at once: one slider that makes every letter stand tighter or looser, more or
// less room between letters, and the width of the space between words.
//
// A side carries more white than its bearing says: a round or open side has white of its own inside the letter's width.
// Tighter means a share of that whole white (the same measure spacing.js uses), so round, straight and open sides stay
// even with each other; taking the same number of units off every side would push the round ones together. Sides that
// must meet their neighbour (a headline, a joining script), sides that follow another glyph, marks and letters that
// keep a square or a fixed width stay as they are.

import { hasInk, partsFirst } from './project';
import { inEveryMaster } from './masters';
import { isLink, resolveMetrics } from './metricsExpr';
import { setSpacing } from './edits';
import { fixedWidth } from './newFont';
import { hangersOf, scriptOfGlyph } from './autoSides';
import { sideDepth, sideEdges, sideProfile, spacingZone } from './spacing';
import { inOneGo } from './pieces';
import { headlineEnds, keepsSquare, sidesSetByHand } from './sidesAfterStroke';

const r = Math.round;
export const SPACES = [0x20, 0xA0]; // the space and the one that keeps two words together

const kept = new WeakMap(); // glyphs of a project → its whites, and what else they were measured by: a slider asks many times about the same drawing
const measuredBy = (p) => [p.os2, p.anchors, p.raw, p.design?.settings];
/**
 * The white on each side of every glyph the sliders can move: gid → { lsb, rsb, l, r, stayL, stayR }.
 * l, r: the whole white of the side; stay: the side must stay where it is (it joins its neighbour, or it is linked).
 */
export const whitesOf = (p) => inOneGo(findWhites(p));
/** The same letter by letter, for `inPieces`. */
export const findWhites = function* (p) {
  const by = measuredBy(p); const had = kept.get(p.glyphs); if (had && had.by.every((x, i) => x === by[i])) return had.out;
  const out = new Map(); const { mark, over } = hangersOf(p); const zone = spacingZone(p); const cap = r(p.upm * 0.12); const near = p.upm * 0.012;
  for (let gid = 1; gid < p.glyphs.length; gid++) {
    const g = p.glyphs[gid]; if (g.removed || !hasInk(p, g) || g.advance <= 0 || keepsSquare(g) || g.unicodes.includes(0x25CC) || mark(gid)) continue;
    yield out.size; const prof = sideProfile(p, gid, zone.bottom, zone.top); if (!prof) continue;
    const edges = over(gid) ? sideEdges(p, gid, zone, prof) : { left: prof.xMin, right: prof.xMax };
    const lsb = r(prof.xMin); const rsb = r(g.advance - prof.xMax); const ends = headlineEnds(p, gid); const head = ends && { left: ends.left.joins, right: ends.right.joins }; const joins = scriptOfGlyph(p, g).model === 'arabic' || scriptOfGlyph(p, g).model === 'mongolian';
    const links = g.meta?.metrics || {}; const wide = isLink(links.w);
    out.set(gid, {
      lsb, rsb, l: edges.left + sideDepth(prof, 'l', cap, edges), r: g.advance - edges.right + sideDepth(prof, 'r', cap, edges),
      stayL: wide || isLink(links.l) || !!head?.left || (joins && lsb <= near), stayR: wide || isLink(links.r) || !!head?.right || (joins && rsb <= near),
      hand: sidesSetByHand(g),
    });
  }
  kept.set(p.glyphs, { by, out }); return out;
};

/** The width of the space between words, or null when the font has none. */
export const wordSpace = (p) => p.glyphs.find(g => !g.removed && g.unicodes.includes(0x20))?.advance ?? null;

/**
 * The project with another rhythm.
 * @param {{ tight?: number, letters?: number, word?: number|null, hand?: boolean }} want
 *   tight: the share of its white every side keeps (1: as it is, 0.9: tighter); letters: units added between any two letters
 *   (half on each side); word: the width of the space; hand: move the sides that were set by hand too
 * @returns {{ project, changed: number, joined: number, byHand: number }}
 *   joined: letters with a side that has to meet its neighbour and stayed; byHand: letters left because their sides were set by hand
 */
export const withRhythm = (p, { tight = 1, letters = 0, word = null, hand = true } = {}) => {
  let q = p; let changed = 0; let joined = 0; let byHand = 0; const cell = fixedWidth(p);
  if (!cell && (tight !== 1 || letters)) {
    const whites = whitesOf(p); const add = { l: Math.floor(letters / 2), r: Math.ceil(letters / 2) };
    // (a letter takes the glyphs built from it along: every side is worked out from the font as it was, and set part first)
    partsFirst(p, [...whites.keys()]).forEach((gid) => {
      const w = whites.get(gid); if (!hand && w.hand) { byHand++; return; }
      if (w.stayL || w.stayR) joined++;
      const lsb = w.stayL ? w.lsb : r(w.lsb + w.l * (tight - 1)) + add.l; const rsb = w.stayR ? w.rsb : r(w.rsb + w.r * (tight - 1)) + add.r;
      const next = setSpacing(q, gid, { lsb, rsb }); if (next !== q) { q = next; changed++; }
    });
  }
  // a side that follows another letter takes the value that letter has now (what changed in one step is not followed by itself)
  const linked = q === p ? [] : q.glyphs.flatMap((g, i) => (!g.removed && Object.values(g.meta?.metrics || {}).some(isLink) ? [i] : []));
  if (linked.length) q = resolveMetrics(q, { only: linked }).project;
  if (word !== null && !cell) q.glyphs.forEach((g, gid) => { if (!g.removed && g.unicodes.some(c => SPACES.includes(c)) && r(g.advance) !== r(word)) { q = setSpacing(q, gid, { advance: r(word) }); changed++; } });
  return { project: q, changed, joined, byHand };
};

/** The same change in every master of a font with several: `edit(p, name, fn)` changes one of them. */
export const rhythmInMasters = (p, want, edit) => inEveryMaster(p, x => withRhythm(x, want).project, edit);
