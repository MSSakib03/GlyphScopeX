// Kerning groups made for the designer (FontLab's auto classes): accented letters kern like the
// letter they are built on, so À Á Â … join A's groups on both sides.

import { setKernGroup, kernGroupOf } from './source';

const baseLetter = (cp) => {
  const ch = String.fromCodePoint(cp);
  const nfd = ch.normalize('NFD');
  if (nfd === ch || [...nfd].length < 2) return null;
  const b = nfd.codePointAt(0);
  return /\p{L}/u.test(String.fromCodePoint(b)) ? b : null;
};

/**
 * Groups for every letter that has accented forms in the font. A glyph already in a group on a
 * side keeps it.
 * @returns {{ project, groups: number, glyphs: number }}
 */
export const groupAccented = (p) => {
  const byCp = new Map();
  p.glyphs.forEach((g, i) => { if (!g.removed) g.unicodes.forEach(cp => { if (!byCp.has(cp)) byCp.set(cp, i); }); });
  const families = new Map(); // base name → [names]
  p.glyphs.forEach((g) => {
    if (g.removed) return;
    const b = g.unicodes.map(baseLetter).find(x => x !== null);
    if (b === undefined || !byCp.has(b)) return;
    const base = p.glyphs[byCp.get(b)].name;
    (families.get(base) || families.set(base, [base]).get(base)).push(g.name);
  });
  let out = p; let glyphs = 0;
  families.forEach((names, base) => {
    ['left', 'right'].forEach((side) => {
      const ch = String.fromCodePoint(p.glyphs.find(g => g.name === base).unicodes[0]);
      const group = kernGroupOf(out, base, side) || (/^[A-Za-z]$/.test(ch) ? ch : base);
      names.forEach((n) => { if (!kernGroupOf(out, n, side)) { out = setKernGroup(out, n, side, group); glyphs++; } });
    });
  });
  return { project: out, groups: families.size, glyphs };
};

// ---------------------------------------------------------------------------
// Groups by the shape of each side, for any script
// ---------------------------------------------------------------------------

// a contour as a polygon (curves sampled), for finding where the outline crosses a height
const polygonOf = (c) => {
  const n = c.length; const out = [];
  if (n < 2) return out;
  const start = c.findIndex(p => p.on);
  if (start < 0) { // all off-curve quadratic: implied points between them
    for (let i = 0; i < n; i++) out.push({ x: (c[i].x + c[(i + 1) % n].x) / 2, y: (c[i].y + c[(i + 1) % n].y) / 2 });
    return out;
  }
  const pts = [...c.slice(start), ...c.slice(0, start), c[start]];
  let prev = pts[0]; out.push(prev);
  for (let i = 1; i < pts.length;) {
    const p = pts[i];
    if (p.on) { out.push(p); prev = p; i++; continue; }
    if (p.cubic) {
      const c2 = pts[i + 1]; const end = pts[i + 2] || pts[0];
      for (let k = 1; k <= 8; k++) { const t = k / 8; const u = 1 - t; out.push({ x: u * u * u * prev.x + 3 * u * u * t * p.x + 3 * u * t * t * c2.x + t * t * t * end.x, y: u * u * u * prev.y + 3 * u * u * t * p.y + 3 * u * t * t * c2.y + t * t * t * end.y }); }
      prev = end; i += 3; continue;
    }
    const nx = pts[i + 1] || pts[0];
    const end = nx.on ? nx : { x: (p.x + nx.x) / 2, y: (p.y + nx.y) / 2, on: true };
    for (let k = 1; k <= 6; k++) { const t = k / 6; const u = 1 - t; out.push({ x: u * u * prev.x + 2 * u * t * p.x + t * t * end.x, y: u * u * prev.y + 2 * u * t * p.y + t * t * end.y }); }
    prev = end; i += nx.on ? 2 : 1;
  }
  return out;
};

/**
 * How far the ink is from each edge of the glyph's width at `bands` heights between `bottom` and
 * `top`: { left: (number|null)[], right: (number|null)[] } (null where there is no ink).
 */
export const sideProfile = (contours, advance, { bottom, top, bands = 40 }) => {
  const polys = contours.map(polygonOf);
  const left = []; const right = [];
  for (let i = 0; i < bands; i++) {
    const y = bottom + (top - bottom) * (i + 0.5) / bands;
    let lo = Infinity; let hi = -Infinity;
    polys.forEach(pl => {
      for (let k = 0; k < pl.length - 1; k++) {
        const a = pl[k]; const b = pl[k + 1];
        if ((a.y <= y && b.y > y) || (b.y <= y && a.y > y)) { const x = a.x + (y - a.y) * (b.x - a.x) / (b.y - a.y); lo = Math.min(lo, x); hi = Math.max(hi, x); }
      }
    });
    left.push(Number.isFinite(lo) ? lo : null); right.push(Number.isFinite(hi) ? advance - hi : null);
  }
  return { left, right };
};

// how alike two sides are: the mean difference where both have ink, or Infinity
const sideDistance = (a, b, maxStep) => {
  let sum = 0; let both = 0; let one = 0; let worst = 0;
  for (let i = 0; i < a.length; i++) {
    if (a[i] === null && b[i] === null) continue;
    if (a[i] === null || b[i] === null) { one++; continue; }
    const d = Math.abs(a[i] - b[i]); sum += d; both++; worst = Math.max(worst, d);
  }
  if (both < 3 || one > Math.max(2, Math.round(a.length / 6)) || worst > maxStep) return Infinity;
  return sum / both;
};

/**
 * Kerning groups for any script, from the shape of each side (FontLab's "auto classes" by
 * profile): glyphs of one script whose left (or right) edges run alike at every height share a
 * group on that side. In right-to-left scripts the side that meets the next letter is the left.
 * Glyphs already in a group on a side keep it; marks and empty glyphs are left out.
 * @param {object} p
 * @param {{ tolerance?: number, gids?: number[], scriptOf: (cp:number) => string, rtl: (id:string) => boolean, resolve: (p, gid) => object[] }} opts
 * @returns {{ project, groups: number, glyphs: number }}
 */
export const groupBySides = (p, { tolerance, gids, scriptOf, rtl, resolve, bottom, top }) => {
  const tol = tolerance ?? p.upm * 0.015;
  const byName = new Map(p.glyphs.map((g, i) => [g.name, i]));
  const scriptOfGlyph = (g) => {
    let cp = g.unicodes[0];
    if (cp === undefined) { const base = byName.get(g.name.split('.')[0]); cp = base !== undefined ? p.glyphs[base].unicodes[0] : undefined; }
    if (cp === undefined) return null;
    const ch = String.fromCodePoint(cp);
    if (/\p{M}/u.test(ch) || !/[\p{L}\p{N}\p{S}\p{P}]/u.test(ch)) return null;
    return scriptOf(cp);
  };
  const items = [];
  (gids || p.glyphs.map((_, i) => i)).forEach((gid) => {
    const g = p.glyphs[gid];
    if (!g || g.removed || gid === 0 || g.advance <= 0) return;
    const script = scriptOfGlyph(g);
    if (!script) return;
    const contours = resolve(p, gid);
    if (!contours.length) return;
    items.push({ gid, name: g.name, script, prof: sideProfile(contours, g.advance, { bottom, top }), label: g.unicodes[0] !== undefined ? String.fromCodePoint(g.unicodes[0]) : g.name });
  });
  let out = p; let made = 0; let glyphs = 0;
  // side 'left' in kernGroupOf = the glyph is first in the pair: its right edge in LTR, its left edge in RTL
  ['left', 'right'].forEach((pairSide) => {
    const clusters = [];
    items.forEach((it) => {
      const edge = (pairSide === 'left') !== rtl(it.script) ? it.prof.right : it.prof.left;
      if (kernGroupOf(out, it.name, pairSide)) return;
      const hit = clusters.find(c => c.script === it.script && sideDistance(c.edge, edge, tol * 4) <= tol);
      if (hit) hit.members.push(it); else clusters.push({ script: it.script, edge, members: [it] });
    });
    clusters.filter(c => c.members.length > 1).forEach((c) => {
      const first = c.members[0];
      let name = /^[\p{L}\p{N}]$/u.test(first.label) ? first.label : first.name;
      const prefix = pairSide === 'left' ? '@kern1.' : '@kern2.';
      const groups = out.design?.groups || {};
      let k = 2; const want = name; while (groups[prefix + name]) name = `${want}${k++}`;
      c.members.forEach((m) => { out = setKernGroup(out, m.name, pairSide, name); glyphs++; });
      made++;
    });
  });
  return { project: out, groups: made, glyphs };
};
