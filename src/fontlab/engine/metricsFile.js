// Spacing and kerning as a file (FontLab "Export/Import metrics", FontForge "Merge kern info"):
// widths and side bearings by glyph name, kerning pairs and kerning groups, as JSON.

import { glyphBounds } from './project';
import { setSpacing } from './edits';
import { sourceOf, setSource } from './source';

export const exportMetrics = (p) => {
  const glyphs = {};
  p.glyphs.forEach((g, i) => {
    if (g.removed || i === 0) return;
    const b = glyphBounds(p, i);
    glyphs[g.name] = b ? { advance: g.advance, lsb: Math.round(b.xMin), rsb: Math.round(g.advance - b.xMax) } : { advance: g.advance };
  });
  const s = sourceOf(p);
  const groups = Object.fromEntries(Object.entries(s.groups || {}).filter(([k]) => k.startsWith('@kern')));
  return { glyphscopeMetrics: 1, upm: p.upm, glyphs, kerning: { ...(s.kerning || {}) }, groups };
};

/**
 * Apply a metrics file. Values are scaled when the file's units per em differ.
 * @returns {{ project, spaced: number, pairs: number, missing: string[] }}
 */
export const importMetrics = (p, data, { spacing = true, kerning = true } = {}) => {
  if (!data || typeof data !== 'object' || !data.glyphs) throw new Error('This is not a spacing file from this app.');
  const k = data.upm ? p.upm / data.upm : 1;
  const sc = (v) => (Number.isFinite(v) ? Math.round(v * k) : undefined);
  const at = new Map(p.glyphs.map((g, i) => [g.name, i]));
  let q = p; let spaced = 0; const missing = [];
  if (spacing) {
    Object.entries(data.glyphs).forEach(([name, m]) => {
      const gid = at.get(name);
      if (gid === undefined || q.glyphs[gid].removed) { missing.push(name); return; }
      const b = glyphBounds(q, gid);
      const next = b && Number.isFinite(m.lsb) && Number.isFinite(m.rsb) ? { lsb: sc(m.lsb), rsb: sc(m.rsb) } : { advance: sc(m.advance) };
      const before = q.glyphs[gid].advance;
      q = setSpacing(q, gid, next);
      if (q.glyphs[gid].advance !== before || next.lsb !== undefined) spaced++;
    });
  }
  let pairs = 0;
  if (kerning) {
    const kern = { ...(sourceOf(q).kerning || {}) };
    Object.entries(data.kerning || {}).forEach(([key, v]) => { if (Number.isFinite(v)) { kern[key] = sc(v); pairs++; } });
    const groups = { ...(sourceOf(q).groups || {}) };
    Object.entries(data.groups || {}).forEach(([g, members]) => { if (Array.isArray(members)) groups[g] = members.filter(n => at.has(n)); });
    q = setSource(q, { kerning: kern, groups });
  }
  return { project: q, spaced, pairs, missing };
};
