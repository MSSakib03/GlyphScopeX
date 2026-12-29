// The width of a live stroke, set by hand after it was painted: where its handles are, and what dragging
// one does. A stroke of the second brush engine keeps `nibs` beside its line (strokeWidths.js): places
// along it where the nib has another size. Here a place is a node of the line (live.js `strokeKnots`).

import { openLine, strokeKnots } from '../fontlab/engine/live';
import { brushStops, isNewBrush, readBrush } from '../fontlab/engine/brushes';
import { nibSizeFor, nibStops } from '../fontlab/engine/strokeOutline';
import { profileNibs } from '../fontlab/engine/strokeEnds';
import { addOverride, cleanNibs, nibAt } from '../fontlab/engine/strokeWidths';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const one = (v) => Math.round(v * 10) / 10;
/** How far a width handle stands off the ink, in pixels: a thin stroke's handles must not lie on its dots. */
export const HANDLE_OFF = 11;

/** Whether a stroke's width can be set along its line: a brush of the second engine that paints one unbroken line. */
export const takesWidths = (item) => item?.kind === 'stroke' && isNewBrush(item.brush) && readBrush(item.brush).stamp == null && item.line?.length > 1;

/** What the brush itself gives along this stroke: { size, thinness, angle }. */
const baseOf = (item, rec = readBrush(item.brush)) => ({ size: nibSizeFor(openLine(item.line), item.size, rec, item.steady || 0), thinness: rec.nib.thinness, angle: rec.nib.angle });

/**
 * The nodes of a stroke with how thick it is at each:
 *   { i, x, y, at, nx, ny, hi, lo, size }
 * (x, y) on the line the nib ran along and `at` how far along it (0–1); (nx, ny) points across the line,
 * and the ink reaches from `lo` to `hi` along that (units; `lo` is mostly below 0); `size`: the nib's
 * size there. Empty for a stroke whose width cannot be set.
 */
export const widthMarks = (item) => {
  if (!takesWidths(item)) return [];
  const rec = readBrush(item.brush); const base = baseOf(item, rec); const places = cleanNibs(item.nibs);
  const stops = nibStops(openLine(item.line), base.size, rec, { raw: openLine(item.raw || item.line), steadyBy: item.steady || 0, tolerance: item.tol || 1.5, nibs: places.length ? places : null });
  if (stops.length < 2) return [];
  const total = stops[stops.length - 1].s || 1; const seen = new Set();
  return strokeKnots(item).flatMap((k) => {
    let j = 0; let best = Infinity;
    stops.forEach((q, n) => { const d = (q.x - k.x) ** 2 + (q.y - k.y) ** 2; if (d < best) { best = d; j = n; } });
    if (seen.has(j)) return []; seen.add(j); // (a ring ends where it began)
    const q = stops[j]; const a = stops[Math.max(0, j - 1)]; const b = stops[Math.min(stops.length - 1, j + 1)];
    const L = Math.hypot(b.x - a.x, b.y - a.y) || 1; const nx = -(b.y - a.y) / L; const ny = (b.x - a.x) / L;
    let hi = -Infinity; let lo = Infinity;
    q.tips.forEach(tip => tip.forEach((p) => { const d = (p.x - q.x) * nx + (p.y - q.y) * ny; if (d > hi) hi = d; if (d < lo) lo = d; }));
    if (!(hi > lo)) return [];
    const at = clamp(q.s / total, 0, 1);
    return [{ i: k.i, x: q.x, y: q.y, at, nx, ny, hi, lo, size: nibAt(places, at, base).size }];
  });
};

/** The two ends of a node's bar, where its handles are: [{ x, y, side }]. `pad`: units they stand off the ink. */
export const handlesOf = (mark, pad = 0) => [1, -1].map((side) => { const d = side > 0 ? mark.hi + pad : mark.lo - pad; return { x: mark.x + mark.nx * d, y: mark.y + mark.ny * d, side, mark }; });

/**
 * Make a stroke thicker or thinner at a node: `by` units more ink on each side there (less below 0).
 * The change stays between the node's neighbours. Gives the stroke as it is then; the same one where
 * nothing would change.
 * @param marks  the stroke's nodes (`widthMarks`), for where the neighbours are
 */
export const widenAt = (item, mark, by, marks = [mark]) => {
  const thick = mark.hi - mark.lo; if (!(thick > 0) || !by) return item;
  const rec = readBrush(item.brush); const base = baseOf(item, rec);
  const size = one(clamp(mark.size * (Math.max(1, thick + 2 * by) / thick), 1, 4000)); if (Math.abs(size - mark.size) < 0.05) return item;
  const gaps = marks.filter(m => m !== mark && Math.abs(m.at - mark.at) > 1e-6).map(m => Math.abs(m.at - mark.at));
  const reach = clamp(gaps.length ? Math.min(...gaps) : 0.5, 0.03, 0.5);
  return { ...item, nibs: addOverride(item.nibs, mark.at, { size }, { base, reach }) };
};

/** How many places of a stroke have a width set by hand. */
export const widthsSet = (item) => cleanNibs(item?.nibs).filter(o => o.size != null).length;
/**
 * What a size field should read for a stroke: its one width, or the least and the most where widths were set by hand
 * along it ("80–120"), in the units of the stroke's own size.
 * @returns {{ least: number, most: number, mixed: boolean, text: string }}
 */
export const widthSpan = (item) => {
  const size = Math.round(item?.size || 0); const one0 = { least: size, most: size, mixed: false, text: `${size}` };
  if (!takesWidths(item) || !widthsSet(item)) return one0;
  const base = baseOf(item).size || 1; const k = item.size / base;
  const all = [...widthMarks(item).map(m => m.size), ...cleanNibs(item.nibs).filter(o => o.size != null).map(o => o.size)].map(s => Math.round(s * k));
  const least = Math.min(...all); const most = Math.max(...all);
  return least === most ? { least, most, mixed: false, text: `${least}` } : { least, most, mixed: true, text: `${least}–${most}` };
};
/** The stroke with the brush's own width all along again. */
export const evenWidth = (item) => {
  const rest = cleanNibs(item.nibs).flatMap((o) => { const more = { ...o }; delete more.size; return Object.keys(more).length > 1 ? [more] : []; });
  const plain = { ...item }; delete plain.nibs;
  return rest.length ? { ...plain, nibs: rest } : plain;
};
/** The places of a stroke with its widths as a graph has them ([[at, share of the size], …]); the nibs and angles set at its dots stay. */
export const graphNibs = (item, profile) => cleanNibs([...(evenWidth(item).nibs || []), ...profileNibs(profile, item.size)]);
/** A stroke with another size, brush or both: widths set by hand grow and shrink with the size. */
export const restyled = (item, patch) => {
  const next = { ...item, ...patch };
  if (patch.size == null || !(item.size > 0) || !widthsSet(item)) return next;
  const k = patch.size / item.size;
  return { ...next, nibs: cleanNibs(item.nibs).map(o => (o.size == null ? o : { ...o, size: one(o.size * k) })) };
};

/** Kinds of nib to put at one dot of a stroke, by name: [id, name, what it does, what it sets]. `size` is a share of the stroke's width. */
export const DOT_NIBS = [
  ['hair', 'Hairline', 'A third of the stroke’s width here', { size: 0.33 }],
  ['light', 'Light', 'A little thinner here', { size: 0.75 }],
  ['heavy', 'Heavy', 'A little thicker here', { size: 1.3 }],
  ['flat', 'Flat', 'A flat nib here: thick across it, thin along it', { thinness: 0.2 }],
  ['round', 'Round', 'A round nib here: the same thickness whichever way the line goes', { thinness: 1 }],
  ['upright', 'Upright', 'The nib held upright here', { angle: 90 }],
  ['slanted', 'Slanted', 'The nib held at 30° here, as in broad-pen writing', { angle: 30 }],
];
/** What such a kind sets at a dot of this stroke. */
export const dotNib = (item, id) => { const to = DOT_NIBS.find(x => x[0] === id)?.[3]; return !to ? null : to.size ? { size: Math.max(1, Math.round(baseOf(item).size * to.size)) } : to; };

/**
 * How the nib is held along a stroke, as short lines: { x1, y1, x2, y2 }, `step` units apart, each as long and as
 * slanted as the tip is there. None for a round tip, which has no way it is held.
 */
export const nibLines = (item, step) => {
  if (item?.kind !== 'stroke' || !(item.line?.length > 1)) return [];
  if (!isNewBrush(item.brush)) { // (the first brushes: a tip `a` long and `b` wide, turned by `turn`)
    if (item.brush?.motif) return []; let at = 0; let gone = 0; let was = null;
    return brushStops(openLine(item.line), item.size, item.brush, { raw: openLine(item.raw || item.line), steadyBy: item.steady || 0 }).flatMap((q) => {
      gone += was ? Math.hypot(q.x - was.x, q.y - was.y) : 0; was = q; if (gone < at || q.b > q.a * 0.8) return []; at = gone + step;
      const c = Math.cos((q.turn * Math.PI) / 180) * q.a; const n = Math.sin((q.turn * Math.PI) / 180) * q.a; return [{ x1: q.x - c, y1: q.y - n, x2: q.x + c, y2: q.y + n }];
    });
  }
  const places = cleanNibs(item.nibs); const stops = nibStops(openLine(item.line), item.size, readBrush(item.brush), { raw: openLine(item.raw || item.line), steadyBy: item.steady || 0, tolerance: item.tol || 1.5, nibs: places.length ? places : null });
  let next = 0; const base = baseOf(item); const total = stops[stops.length - 1]?.s || 1;
  return stops.flatMap((q) => {
    if (q.s < next || nibAt(places, clamp(q.s / total, 0, 1), base).thinness > 0.8) return []; const tip = q.tips?.[0]; if (!tip || tip.length < 3) return []; next = q.s + step;
    let best = null; tip.forEach((a, i) => tip.slice(i + 1).forEach((b) => { const d = Math.hypot(a.x - b.x, a.y - b.y); if (!best || d > best.d) best = { d, a, b }; }));
    // how wide the tip is across its longest line
    const nx = -(best.b.y - best.a.y) / best.d; const ny = (best.b.x - best.a.x) / best.d; const across = tip.map(p => (p.x - best.a.x) * nx + (p.y - best.a.y) * ny); if (Math.max(...across) - Math.min(...across) > best.d * 0.8) return [];
    return [{ x1: best.a.x, y1: best.a.y, x2: best.b.x, y2: best.b.y }];
  });
};
