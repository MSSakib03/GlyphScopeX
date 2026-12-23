// Spacing and kerning helpers: side profiles, optical auto spacing, kerning pairs with groups.
//
// Auto space follows the idea behind FontForge's Auto Width and HT Letterspacer: the white
// space beside a glyph is measured as an area (how deep the outline lies from its edge, averaged
// over the heights where letters meet), and each glyph gets the side bearing that makes that
// area match a reference glyph's (n for Latin, ক for Bangla, H for capitals).

import { resolveContours, inkBounds, partsFirst } from './project';
import { lineHits } from './contourOps';
import { setSpacing } from './edits';

/** Left and right edges of the outline at evenly spaced heights between `bottom` and `top`. */
export const sideProfile = (p, gid, bottom, top, steps = 24) => {
  const contours = resolveContours(p, gid);
  const b = inkBounds(p, gid);
  if (!b || !contours.length) return null;
  const rows = [];
  for (let k = 0; k <= steps; k++) {
    const y = bottom + ((top - bottom) * (k + 0.5)) / (steps + 1);
    const hits = lineHits(contours, { x: b.xMin - 10, y }, { x: b.xMax + 10, y }, 16);
    rows.push(hits.length ? { y, left: hits[0].x, right: hits[hits.length - 1].x } : { y, left: null, right: null });
  }
  return { rows, xMin: b.xMin, xMax: b.xMax };
};

/**
 * How much white space a side adds beyond its bearing: the average depth of the outline from the
 * glyph's edge, with each depth capped at `cap` (open counters like in c or ক don't count fully).
 */
const sideDepth = (profile, side, cap) => {
  const ds = profile.rows.map(r => (r.left === null ? cap : side === 'l' ? Math.min(cap, r.left - profile.xMin) : Math.min(cap, profile.xMax - r.right)));
  return ds.reduce((s, d) => s + d, 0) / ds.length;
};

/** The zone where letters of a script meet: baseline to x-height (or cap height). */
export const spacingZone = (p) => {
  const xh = p.os2.sxHeight || Math.round(p.upm * 0.5);
  return { bottom: 0, top: xh };
};

/**
 * Optical spacing of glyphs against a reference glyph.
 * @param {{ ref: number, factor?: number, cap?: number, zone?: { bottom, top } }} opts factor scales the result (0.9 = tighter)
 * @returns {{ project, changed: number[] }}
 */
export const autoSpace = (p, gids, { ref, factor = 1, cap = null, zone = null } = {}) => {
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
    const lsb = Math.round(targetL - sideDepth(prof, 'l', depthCap));
    const rsb = Math.round(targetR - sideDepth(prof, 'r', depthCap));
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
