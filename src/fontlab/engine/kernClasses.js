// Make kerning groups (FontLab "Classes › Auto", FontForge "Kern by classes"): glyphs whose
// left or right side has the same shape kern alike, so one pair covers them all.
// 1. Accented letters join their base letter (Á with A, ở with o).
// 2. Other glyphs join a group when their side's profile, measured from the ink edge across the
//    zone where letters meet, is within `tolerance` units of the group's first glyph.

import { sideProfile, spacingZone } from './spacing';
import { setKernGroup, kernGroupOf, metaOf } from './source';

const baseChar = (cp) => {
  const d = String.fromCodePoint(cp).normalize('NFD');
  return d.length > 1 && /\p{M}/u.test(d.slice(1)) ? d.codePointAt(0) : null;
};

const edge = (prof, side) => prof.rows.map(r => (r.left === null ? null : side === 'left' ? prof.xMax - r.right : r.left - prof.xMin));
const distance = (a, b) => {
  let sum = 0; let n = 0;
  for (let i = 0; i < a.length; i++) {
    if (a[i] === null && b[i] === null) continue;
    if (a[i] === null || b[i] === null) return Infinity;
    sum += Math.abs(a[i] - b[i]); n++;
  }
  return n ? sum / n : Infinity;
};

/**
 * Suggested groups. side 'left' = the glyph's right edge (it sits on the left of a pair).
 * @returns {{ left: Map<string, string[]>, right: Map<string, string[]> }}  group name → glyph names
 */
export const suggestKernGroups = (p, { tolerance = 12, gids = null } = {}) => {
  const zone = spacingZone(p);
  const byCp = new Map();
  p.glyphs.forEach((g, i) => { if (!g.removed) g.unicodes.forEach(u => { if (!byCp.has(u)) byCp.set(u, i); }); });
  const pool = (gids || p.glyphs.map((_, i) => i)).filter(i => i > 0 && !p.glyphs[i].removed && p.glyphs[i].unicodes.length && !metaOf(p.glyphs[i]).noExport);
  const profiles = new Map();
  pool.forEach(i => { const pr = sideProfile(p, i, zone.bottom, zone.top, 16); if (pr) profiles.set(i, pr); });
  const out = {};
  ['left', 'right'].forEach((side) => {
    const groups = new Map(); const leaders = []; // { name, edge, case }
    const add = (name, member) => { if (!groups.has(name)) groups.set(name, []); if (!groups.get(name).includes(member)) groups.get(name).push(member); };
    const accented = [];
    pool.forEach((i) => {
      const g = p.glyphs[i];
      const base = baseChar(g.unicodes[0]);
      if (base !== null && byCp.has(base)) { accented.push([i, byCp.get(base)]); return; }
      const pr = profiles.get(i);
      if (!pr) return;
      const e = edge(pr, side);
      const upper = /\p{Lu}/u.test(String.fromCodePoint(g.unicodes[0]));
      const hit = leaders.find(l => l.upper === upper && distance(l.edge, e) <= tolerance);
      if (hit) add(hit.name, g.name); else { leaders.push({ name: g.name, edge: e, upper }); add(g.name, g.name); }
    });
    // accented letters follow their base letter's group
    accented.forEach(([i, b]) => {
      const baseName = p.glyphs[b].name;
      const grp = [...groups.entries()].find(([, m]) => m.includes(baseName));
      add(grp ? grp[0] : baseName, p.glyphs[i].name);
      if (!grp) add(baseName, baseName);
    });
    // a group of one is no group
    out[side] = new Map([...groups.entries()].filter(([, m]) => m.length > 1));
  });
  return out;
};

/** Put glyphs in the suggested groups; glyphs already in a group on that side keep theirs unless `replace`. */
export const applyKernGroups = (p, groups, { replace = false } = {}) => {
  let q = p; let moved = 0;
  ['left', 'right'].forEach((side) => {
    groups[side].forEach((members, name) => {
      members.forEach((m) => {
        if (!replace && kernGroupOf(q, m, side)) return;
        q = setKernGroup(q, m, side, name); moved++;
      });
    });
  });
  return { project: q, moved };
};
