// Handwriting made tidy without making it a machine's (Z15): the letters come nearer to their line and nearer to one size, by as
// much as is asked. At 100% they stand as fitLetters (lineUp.js) puts them; at 60% more than a third of the hand's own unevenness
// is still there. Strokes, slant and width are not touched.

import { exactBounds } from './outline';
import { resolveContours } from './project';
import { fitLetters, nudgeLetters } from './lineUp';

/** `into`: as for fitLetters. @returns {{ project, changed: number[] }} */
export const tidyHand = (p, gids, { much = 60, into = p } = {}) => {
  const k = Math.max(0, Math.min(100, much)) / 100; if (!k || !gids.length) return { project: into, changed: [] }; const full = fitLetters(p, gids); if (k === 1) return into === p ? { project: full.project, changed: full.changed } : fitLetters(p, gids, { into }); let q = p; let out = into; const changed = [];
  full.changed.forEach((gid) => {
    const a = exactBounds(resolveContours(p, gid)); const b = exactBounds(resolveContours(full.project, gid)); if (!a || !b || a.yMax <= a.yMin) return; const size = ((b.yMax - b.yMin) / (a.yMax - a.yMin)) ** k;
    const step = (o) => { q = nudgeLetters(q, [gid], o); if (into !== p) out = nudgeLetters(out, [gid], o); }; if (Math.abs(size - 1) > 0.002) step({ size }); const now = exactBounds(resolveContours(q, gid)); const up = Math.round(a.yMin + (b.yMin - a.yMin) * k - now.yMin); if (up) step({ up }); if (q.glyphs[gid] !== p.glyphs[gid]) changed.push(gid);
  });
  return { project: into === p ? q : out, changed };
};
/** How uneven letters stand: the middle distance of foot and top from their lines, in units. `wall`: rows of wallOf. */
export const unevenness = (wall, gids) => { const has = new Set(gids); const l = wall.filter(x => has.has(x.gid)).flatMap(x => [x.offFoot, x.offTop]).filter(v => v !== null && v !== undefined).map(Math.abs); return l.length ? Math.round((l.reduce((s, v) => s + v, 0) / l.length) * 10) / 10 : 0; };
