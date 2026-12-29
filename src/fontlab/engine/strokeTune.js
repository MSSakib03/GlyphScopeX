// One stroke of a letter thicker or thinner in one weight only (W5): the Bold of e with a lighter bar. The points stay in their
// number and order, so that the weights go on varying between each other.

import { livePieces } from './live';
import { asLines, boundsOfContours, pointInPolygon } from './outline';
import { sourceOf } from './source';
import { mastersOf, masterGlyph, sameShape, setMasterGlyph } from './masters';
import { setOutline } from './edits';

const area = (c) => c.reduce((s, q, i) => { const n = c[(i + 1) % c.length]; return s + q.x * n.y - n.x * q.y; }, 0);
/** The strokes of a letter as groups of contours: its live strokes, else every outer shape with the holes in it. */
export const strokeGroups = (g) => {
  const live = livePieces(g).map(x => x.idx).filter(l => l.length); const taken = new Set(live.flat()); const rest = g.contours.map((c, i) => ({ c, i, a: area(c), b: boundsOfContours([c]) })).filter(x => !taken.has(x.i) && x.b);
  const way = Math.sign(rest.reduce((m, x) => (Math.abs(x.a) > Math.abs(m) ? x.a : m), 0)) || 1; const outer = rest.filter(x => Math.sign(x.a) === way); const groups = outer.map(x => [x.i]);
  rest.filter(x => Math.sign(x.a) !== way).forEach((h) => { 
    // (the smallest shape it lies in: a stroke that only reaches round it is not the one it is a hole of)
    const on = h.c.filter(q => q.on); let k = -1; let whole = -1; outer.forEach((o, j) => { if (!(o.b.xMin <= h.b.xMin && o.b.xMax >= h.b.xMax && o.b.yMin <= h.b.yMin && o.b.yMax >= h.b.yMax)) return; const l = asLines(o.c); const w = on.every(q => pointInPolygon(q.x, q.y, l)) ? 1 : 0; if (w > whole || (w === whole && Math.abs(o.a) < Math.abs(outer[k].a))) { whole = w; k = j; } });
    if (k >= 0) groups[k].push(h.i);
  }); return [...live, ...groups];
};
/** Contours grown by `d` on every side (less than nothing: thinner), point for point. Ink lies to the left or the right of a contour as `way` says. */
export const growPoints = (cs, d) => {
  const way = Math.sign(cs.reduce((m, c) => (Math.abs(area(c)) > Math.abs(m) ? area(c) : m), 0)) || 1;
  return cs.map((c) => { const n = c.length; if (n < 3) return c; const step = (i, s) => { for (let k = 1; k < n; k++) { const q = c[(i + s * k + n * k) % n]; const l = Math.hypot(q.x - c[i].x, q.y - c[i].y); if (l > 0.5) return { x: ((q.x - c[i].x) / l) * s, y: ((q.y - c[i].y) / l) * s }; } return { x: 1, y: 0 }; };
    return c.map((q, i) => { const a = step(i, -1); const b = step(i, 1); const na = { x: a.y * way, y: -a.x * way }; const nb = { x: b.y * way, y: -b.x * way }; const k = d / Math.max(0.45, 1 + na.x * nb.x + na.y * nb.y); return { ...q, x: Math.round(q.x + (na.x + nb.x) * k), y: Math.round(q.y + (na.y + nb.y) * k) }; }); });
};
/** The strokes of a letter in every master: [{ name, main, contours, advance, fits }], the main one first. */
export const strokesThere = (p, gid) => mastersOf(p).all.map((m) => { const x = m.main ? p.glyphs[gid] : masterGlyph(p, gid, m.name); return { name: m.name, main: !!m.main, contours: x.contours, advance: x.advance, fits: sameShape(x.contours, p.glyphs[gid].contours) }; });
/**
 * One stroke of a letter `by` units thicker in one master. The sides and the width of the letter stay. In the main master a live
 * stroke becomes an outline (setOutline lets it go), as after any change by hand.
 */
export const tuneStroke = (p, gid, master, group, by) => {
  const g = p.glyphs[gid]; const main = master === (sourceOf(p).mainMaster || 'Regular'); const x = main ? g : masterGlyph(p, gid, master); if (!by || !group?.length || !x.contours.length || group.some(i => !x.contours[i])) return p;
  const grown = growPoints(group.map(i => x.contours[i]), by / 2); const contours = x.contours.map((c, i) => (group.includes(i) ? grown[group.indexOf(i)] : c)); return main ? setOutline(p, gid, { contours }) : setMasterGlyph(p, gid, master, { contours, advance: x.advance });
};
