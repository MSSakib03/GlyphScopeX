// Side bearings proposed by themselves after a stroke (S5): a letter that has just been drawn stands
// where the hand put it, with whatever white the hand left beside it. This says what its two sides
// should be, from its ink and its script, so the letter can be set at once and set better as more
// letters exist:
//
//   a letter of a script with a headline (Bangla, Devanagari, Gurmukhi) keeps 0 on each side where its
//     headline reaches the edge of its ink: there it must join the letters beside it. That is the rule
//     of pictureFit.js `letterSides`; here it is asked of each side by itself, since খ, গ, প and others
//     leave one side of the headline open;
//   every other side is measured as the ";" key measures it (autoSides.js `autoSides`): against the
//     straight letter of the glyph's own script, once that one is drawn;
//   with no such letter yet, or for that letter itself, a side gets the script's usual white
//     (`letterSides`), and the proposal says so, to be made again when there is more to measure against.
//
// Nothing is proposed for a combining mark, for a letter whose sides were set by hand
// (`meta.sidesBy === 'hand'`: `sidesByHand` sets it) or by a link ("=H": meta.metrics), or without ink.

import { inkBounds } from './project';
import { setSpacing } from './edits';
import { metaOf, setMeta, sourceOf } from './source';
import { autoSides, spacingRef } from './autoSides';
import { letterSides } from './pictureFit';
import { headlineBand, LINED } from './headline';
import { inkSpans } from './stems';
import { scriptOf } from './scripts';

const r = Math.round;
const linked = (g) => { const m = metaOf(g).metrics; return !!m && ['lsb', 'rsb', 'advance'].some(k => typeof m[k] === 'string' && m[k].trim()); };
/** Whether a glyph's sides are someone's own doing: typed, dragged or linked. */
export const sidesSetByHand = (g) => metaOf(g).sidesBy === 'hand' || linked(g);
/** Mark glyphs as spaced by hand (after the sides were typed or dragged), or take the mark off again. */
export const sidesByHand = (p, gids, by = true) => setMeta(p, gids, { sidesBy: by ? 'hand' : undefined });

/** Where the headline of a lined letter touches the edges of its ink: { left, right }, or null when the glyph is no such letter or has no headline to be seen. */
export const headlineSides = (p, gid) => {
  const g = p.glyphs[gid]; const cp = g?.unicodes?.[0];
  const lined = cp !== undefined ? LINED.has(scriptOf(cp)) && /\p{L}/u.test(String.fromCodePoint(cp)) : !!metaOf(g).conjunct;
  if (!lined || !g.contours?.length) return null;
  const b = inkBounds(p, gid); if (!b) return null;
  // where the headline runs: read from the letters drawn; with too few of them, from the font's own setting; else the top of this letter
  const band = headlineBand(p); const set = sourceOf(p).settings?.headline; const thick = band?.thick || Math.max(8, p.upm * 0.05);
  const hi = band ? band.hi : set || b.yMax; const y = hi - thick / 2;
  const spans = inkSpans(g.contours, 'x', y); if (!spans.length) return null;
  const tol = Math.max(2, p.upm * 0.012); const least = Math.max(thick * 1.2, (b.xMax - b.xMin) * 0.12);
  const first = spans[0]; const last = spans[spans.length - 1];
  return { left: first[0] - b.xMin <= tol && first[1] - first[0] >= least, right: b.xMax - last[1] <= tol && last[1] - last[0] >= least };
};

/**
 * The side bearings a freshly drawn glyph should have.
 * @returns {null | { lsb: number, rsb: number, advance: number, why: { left: string, right: string }, ref: number, settled: boolean }}
 *   why: 'headline' (0: it joins its neighbour), 'shape' (measured against the reference letter) or 'usual' (the script's usual white);
 *   ref: the reference letter's glyph id, −1 when none is drawn; settled: false while a side is only the usual white
 *   and will be measured once a reference letter exists
 */
export const proposeSides = (p, gid) => {
  const g = p.glyphs[gid]; if (!g || g.removed || sidesSetByHand(g)) return null;
  const b = inkBounds(p, gid); if (!b) return null;
  const cp = g.unicodes?.[0];
  // by the shape, where there is a letter to measure against (marks and the like are not spaced: nothing is proposed for them)
  const { ref } = spacingRef(p, gid); let shape = null;
  if (ref >= 0 && ref !== gid) {
    const res = autoSides(p, [gid]);
    if (!res.changed.includes(gid)) return null;
    const nb = inkBounds(res.project, gid); shape = { lsb: r(nb.xMin), rsb: r(res.project.glyphs[gid].advance - nb.xMax) };
  } else if (g.advance <= 0 || (cp !== undefined && /\p{M}/u.test(String.fromCodePoint(cp)))) return null;
  const usual = letterSides(p, cp) || (LINED.has(scriptOf(cp ?? 0)) ? r(p.upm * 0.06) : 0);
  const head = headlineSides(p, gid); const why = {}; const side = (key, at) => {
    if (head?.[at]) { why[at] = 'headline'; return 0; }
    if (shape) { why[at] = 'shape'; return shape[key]; }
    // (a script with a headline has no white of its own in `letterSides`: an open side gets the white other scripts use)
    why[at] = 'usual'; return head ? usual : letterSides(p, cp);
  };
  const lsb = side('lsb', 'left'); const rsb = side('rsb', 'right');
  return { lsb, rsb, advance: r(lsb + (b.xMax - b.xMin) + rsb), why, ref, settled: why.left !== 'usual' && why.right !== 'usual' };
};

/**
 * The project with the proposed sides set on these glyphs; glyphs spaced by hand, marks and empty
 * glyphs stay as they are. The same project comes back when nothing changes.
 * @returns {{ project, changed: number[], proposals: object }}  proposals: gid → what `proposeSides` said
 */
export const withProposedSides = (p, gids) => {
  let q = p; const changed = []; const proposals = {};
  gids.forEach((gid) => {
    const now = proposeSides(q, gid); if (!now) return; proposals[gid] = now;
    const b = inkBounds(q, gid); const g = q.glyphs[gid];
    if (r(b.xMin) === now.lsb && r(g.advance - b.xMax) === now.rsb) return;
    q = setSpacing(q, gid, { lsb: now.lsb, rsb: now.rsb }); changed.push(gid);
  });
  return { project: q, changed, proposals };
};
