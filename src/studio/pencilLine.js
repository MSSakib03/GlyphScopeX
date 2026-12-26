// What the Pencil makes of a hand's line (pencilFit.js fits it; this joins what the canvas adds): a rest of the hand
// plants a corner, a stretch drawn with Shift is straight, the ends lose their hook, a shaky pointer or a slow hand
// is smoothed more, and a line that begins and ends on an outline redraws that piece of it.

import { refitLine, redrawPiece, willClose } from '../fontlab/engine/pencilFit';
import { calmEnds } from '../fontlab/engine/strokeEnds';
import { cornersAtRests } from '../fontlab/engine/pauseCorners';
import { paceFactor, paceOf, pointerFactor } from '../fontlab/engine/steadyPace';
import { nearestOnContour } from '../fontlab/engine/penOps';
import { reverseContour } from '../fontlab/engine/outline';
import { at as placeAt, piecesOf } from '../fontlab/engine/curveMath';

/** The slider: 0 "Smooth" … 100 "True to hand", as the fit's own number (1 clean … 0 faithful). The middle when none was set. */
export const cleanOf = (tab) => 1 - Math.max(0, Math.min(100, tab?.pencilTrue ?? 45)) / 100;

/**
 * One pixel of the screen in font units, wider for a pointer that shakes more (a finger, a mouse) and for a slow hand:
 * the fit counts its tolerances in it, so those lines are smoothed more at the same place of the slider.
 * @param zoom  pixels per font unit
 */
export const unitFor = (raw, zoom, pointerType = 'pen', follow = true) => {
  const px = 1 / zoom; if (!follow) return px;
  const k = pointerFactor(pointerType) * paceFactor(paceOf(raw, zoom));
  return px * Math.max(0.6, Math.min(2.5, Number.isFinite(k) && k > 0 ? k : 1));
};

/**
 * The hand's line made ready once, when it is let go: hooks at the ends taken off, a corner planted where the hand
 * rested (`pause`), and the marks of straight stretches kept. The result is what `pencilShape` is given, at every
 * place of the slider.
 * @param pts   [{ x, y, t?, corner? }] in font units; `corner: true` on the ends of a stretch drawn with Shift
 * @param zoom  pixels per font unit
 * @returns {{ x, y, t?, corner? }[]}
 */
export const readyLine = (pts, zoom, { pause = true, calm = true } = {}) => {
  let line = pts.filter((p, i) => i === 0 || p.x !== pts[i - 1].x || p.y !== pts[i - 1].y || p.corner);
  if (calm && !line.some(p => p.corner)) line = calmEnds(line, 12 / zoom);
  if (pause && line.some(p => p.t != null)) {
    // (the very ends are no corners: a hand rests before it lifts)
    const got = cornersAtRests(line, { scale: zoom }); const n = got.pts.length;
    line = got.pts.map((p, i) => (p.corner && (i < 2 || i > n - 3) && !pts.includes(p) ? { ...p, corner: undefined } : p));
  }
  return line;
};

const open = (raw, clean, unit) => refitLine(raw, clean, { close: 'never', unit })?.contour || null;
const corner = (p) => ({ x: p.x, y: p.y, on: true });
/**
 * A line as a contour. Without planted corners it is `refitLine`'s; with them each stretch between two corners is
 * fitted by itself (two places: a straight line) and the stretches are joined at corner points.
 * @param raw    the line from `readyLine`
 * @param clean  0 true to the hand … 1 smooth
 * @param opts.close  'always' (a shape) | 'near' (a line that closes when its ends meet) | 'never'
 * @param opts.unit   from `unitFor`
 * @returns {{ contour, closed, nodes, corners } | null}
 */
export const pencilShape = (raw, clean, { close = 'always', unit = 0, gap = 0 } = {}) => {
  if (!raw || raw.length < 2) return null;
  const marks = raw.map((p, i) => (p.corner ? i : -1)).filter(i => i > 0 && i < raw.length - 1);
  const plain = raw.some(p => p.corner) ? raw.map(p => ({ x: p.x, y: p.y })) : raw;
  if (!marks.length && !raw[0].corner && !raw[raw.length - 1].corner) { const res = refitLine(raw, clean, { close, unit, gap }); return res ? { contour: res.contour, closed: res.closed, nodes: res.nodes, corners: 0 } : null; }
  const closed = close === 'always' || (close === 'near' && willClose(plain, { close, unit, gap }));
  // the stretches: from corner to corner; a closed shape goes on from its last corner through its start to the first one
  const cuts = closed ? marks : [0, ...marks, raw.length - 1]; const parts = [];
  if (closed && marks.length) {
    for (let k = 0; k + 1 < marks.length; k++) parts.push(plain.slice(marks[k], marks[k + 1] + 1));
    const ends = raw[0].corner || raw[raw.length - 1].corner; // (Shift at the very start or end: the closing stretch is straight)
    const round = [...plain.slice(marks[marks.length - 1]), ...(Math.hypot(plain[0].x - plain[plain.length - 1].x, plain[0].y - plain[plain.length - 1].y) < 1e-6 ? plain.slice(1, marks[0] + 1) : plain.slice(0, marks[0] + 1))];
    if (ends && raw[0].corner && raw[raw.length - 1].corner) { parts.push(plain.slice(marks[marks.length - 1])); parts.push([plain[plain.length - 1], plain[0]]); parts.push(plain.slice(0, marks[0] + 1)); } else parts.push(round);
  } else if (closed) { const res = refitLine(plain, clean, { close: 'always', unit, gap }); return res ? { contour: res.contour, closed: true, nodes: res.nodes, corners: 0 } : null; } else for (let k = 0; k + 1 < cuts.length; k++) parts.push(plain.slice(cuts[k], cuts[k + 1] + 1));
  const out = []; let corners = 0;
  parts.forEach((part) => {
    const a = part[0]; const b = part[part.length - 1]; if (Math.hypot(a.x - b.x, a.y - b.y) < 1e-6 && part.length < 3) return;
    const c = part.length === 2 ? [corner(a), corner(b)] : open(part, clean, unit) || [corner(a), corner(b)];
    const from = corner({ x: Math.round(a.x), y: Math.round(a.y) }); const body = c.slice(1, -1);
    if (!out.length || out[out.length - 1].x !== from.x || out[out.length - 1].y !== from.y) { out.push(from); corners++; }
    out.push(...body, corner({ x: Math.round(b.x), y: Math.round(b.y) })); corners++;
  });
  if (out.length < 2) return null;
  if (closed && out.length > 2 && out[0].x === out[out.length - 1].x && out[0].y === out[out.length - 1].y) { out.pop(); corners--; }
  return { contour: out, closed, nodes: out.filter(p => p.on).length, corners };
};

/**
 * A piece of an outline drawn anew: the line begins and ends on one contour (within `reach`), and takes the place of
 * what lay between. @returns {{ contours, ci, nodes } | null}  null when the line does not begin and end on one contour
 */
export const redrawOn = (contours, raw, { clean = 0.5, unit = 0, reach = 12, set = null } = {}) => {
  if (!raw || raw.length < 3) return null;
  const a = raw[0]; const b = raw[raw.length - 1]; if (Math.hypot(a.x - b.x, a.y - b.y) < reach * 3) return null; // (a line whose ends meet is a shape of its own)
  const long = raw.reduce((s, p, i) => (i ? s + Math.hypot(p.x - raw[i - 1].x, p.y - raw[i - 1].y) : 0), 0);
  if (long < reach * 3) return null;
  let best = null;
  contours.forEach((c, ci) => {
    if ((set && !set.has(ci)) || c.length < 2 || c.some(p => !p.on && !p.cubic)) return;
    const ha = nearestOnContour(c, a, { reach }); const hb = ha && nearestOnContour(c, b, { reach });
    if (hb && (!best || ha.d + hb.d < best.d)) best = { ci, d: ha.d + hb.d };
  });
  if (!best) return null;
  const res = redrawPiece(contours[best.ci], raw.map(p => ({ x: p.x, y: p.y })), { closed: true, reach, clean, unit }); if (!res) return null;
  return { contours: contours.map((c, i) => (i === best.ci ? res.contour : c)), ci: best.ci, nodes: res.nodes };
};

const same = (a, b) => a.length === b.length && a.every((p, i) => p.x === b[i].x && p.y === b[i].y && !!p.on === !!b[i].on);
/**
 * Where the last pencilled shape stands in the letter now: its place, and whether it was turned round since (a hole
 * runs the other way). -1 when it is not there as it was made (it was changed, joined or taken away).
 */
export const findMade = (contours, made) => {
  if (!made) return { at: -1, turned: false };
  let at = contours.indexOf(made); if (at >= 0) return { at, turned: false };
  at = contours.findIndex(c => same(c, made)); if (at >= 0) return { at, turned: false };
  const back = reverseContour(made); at = contours.findIndex(c => same(c, back));
  return { at, turned: at >= 0 };
};

/** A line that stays open, as places along it (for the brush that gives it a width): [{ x, y }]. */
export const flatLine = (contour, steps = 10) => {
  const out = []; piecesOf(contour, false).forEach((s, k) => { if (!k) out.push({ x: s.P[0].x, y: s.P[0].y }); if (s.line) out.push({ x: s.P[1].x, y: s.P[1].y }); else for (let i = 1; i <= steps; i++) { const q = placeAt(s.P, i / steps); out.push({ x: q.x, y: q.y }); } });
  return out;
};
