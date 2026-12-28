// Spacing and kerning helpers: side profiles, optical auto spacing, kerning pairs with groups.
//
// Auto space follows the idea behind FontForge's Auto Width and HT Letterspacer: the white
// space beside a glyph is measured as an area (how deep the outline lies from its edge, averaged
// over the heights where letters meet), and each glyph gets the side bearing that makes that
// area match a reference glyph's (n for Latin, ক for Bangla, H for capitals).

import { resolveContours, inkBounds, partsFirst } from './project';
import { hitsIn, toSegments } from './contourOps';
import { setSpacing } from './edits';

/** Left and right edges of the outline at evenly spaced heights between `bottom` and `top`. */
export const sideProfile = (p, gid, bottom, top, steps = 24) => {
  const contours = resolveContours(p, gid);
  const b = inkBounds(p, gid);
  if (!b || !contours.length) return null;
  const rows = []; const segs = contours.map(toSegments);
  for (let k = 0; k <= steps; k++) {
    const y = bottom + ((top - bottom) * (k + 0.5)) / (steps + 1);
    const hits = hitsIn(segs, { x: b.xMin - 10, y }, { x: b.xMax + 10, y }, 16);
    rows.push(hits.length ? { y, left: hits[0].x, right: hits[hits.length - 1].x } : { y, left: null, right: null });
  }
  return { rows, xMin: b.xMin, xMax: b.xMax };
};

/**
 * How much white space a side adds beyond its bearing: the average depth of the outline from the
 * glyph's edge, with each depth capped at `cap` (open counters like in c or ক don't count fully).
 */
export const sideDepth = (profile, side, cap, { left, right } = { left: profile.xMin, right: profile.xMax }) => {
  const ds = profile.rows.map(r => (r.left === null ? cap : side === 'l' ? Math.min(cap, r.left - left) : Math.min(cap, right - r.right)));
  return ds.reduce((s, d) => s + d, 0) / ds.length;
};

/** The zone where letters of a script meet: baseline to x-height (or cap height). */
export const spacingZone = (p) => {
  const xh = p.os2.sxHeight || Math.round(p.upm * 0.5);
  return { bottom: 0, top: xh };
};

/**
 * The edges a sign is spaced by. An arch drawn to reach over the letter beside it (ি ী) lies outside the sign's own
 * width: on that side the edge is that of the ink where letters meet, so that the arch reaches as far as it was drawn to.
 */
export const sideEdges = (p, gid, { bottom, top }, prof = sideProfile(p, gid, bottom, top)) => {
  const rows = prof.rows.filter(r => r.left !== null); const { xMin, xMax } = prof;
  return {
    left: rows.length && xMin < 0 ? Math.min(...rows.map(r => r.left)) : xMin,
    right: rows.length && xMax > p.glyphs[gid].advance ? Math.max(...rows.map(r => r.right)) : xMax,
  };
};

/**
 * Optical spacing of glyphs against a reference glyph.
 * @param {{ ref: number, factor?: number, cap?: number, zone?: { bottom, top }, over?: (gid) => boolean }} opts factor scales the result (0.9 = tighter); `over`: the signs that may reach over the letter beside them
 * @returns {{ project, changed: number[] }}
 */
export const autoSpace = (p, gids, { ref, factor = 1, cap = null, zone = null, over = () => false } = {}) => {
  const z = zone || spacingZone(p);
  const depthCap = cap || Math.round(p.upm * 0.12);
  const refProfile = sideProfile(p, ref, z.bottom, z.top);
  if (!refProfile) throw new Error('The reference glyph has no outline.');
  const refG = p.glyphs[ref];
  const refL = refProfile.xMin; const refR = refG.advance - refProfile.xMax;
  const targetL = (refL + sideDepth(refProfile, 'l', depthCap)) * factor;
  const targetR = (refR + sideDepth(refProfile, 'r', depthCap)) * factor;
  let q = p;
  const changed = [];
  // a letter takes the glyphs built from it along, so their own sides are set after its
  partsFirst(p, gids).forEach((gid) => {
    if (gid === ref) return;
    const prof = sideProfile(q, gid, z.bottom, z.top);
    if (!prof) return;
    const edges = over(gid) ? sideEdges(q, gid, z, prof) : { left: prof.xMin, right: prof.xMax };
    const lsb = Math.round(targetL - sideDepth(prof, 'l', depthCap, edges) - (edges.left - prof.xMin));
    const rsb = Math.round(targetR - sideDepth(prof, 'r', depthCap, edges) - (prof.xMax - edges.right));
    q = setSpacing(q, gid, { lsb, rsb });
    changed.push(gid);
  });
  return { project: q, changed };
};

/**
 * Optical kerning for a pair: the gap between the right profile of the left glyph and the left
 * profile of the right one, compared with a reference pair's gap at the closest heights.
 * @returns {number} the value that makes the pair's closest gap match `target`
 */
export const opticalKern = (p, leftGid, rightGid, { target, zone = null, maxKern = null } = {}) => {
  const z = zone || { bottom: Math.min(0, p.hhea.descender * 0.3), top: p.os2.sCapHeight || Math.round(p.upm * 0.7) };
  const a = sideProfile(p, leftGid, z.bottom, z.top, 32);
  const b = sideProfile(p, rightGid, z.bottom, z.top, 32);
  if (!a || !b) return 0;
  const adv = p.glyphs[leftGid].advance;
  let gap = Infinity;
  a.rows.forEach((ra, i) => { const rb = b.rows[i]; if (ra.right === null || rb.left === null) return; gap = Math.min(gap, adv - ra.right + rb.left); });
  if (!Number.isFinite(gap)) return 0;
  const cap = maxKern || Math.round(p.upm * 0.15);
  return Math.max(-cap, Math.min(cap, Math.round(target - gap)));
};
