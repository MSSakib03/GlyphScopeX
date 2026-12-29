// Geometry for the drawing window (Illustrator-like tools in FontLab's Glyph window): shapes with
// settings, the selection's transform box, aligning shapes, and placing a picture to trace.
// Pure functions on contours ([[{ x, y, on, smooth?, cubic? }]]), so they run in tests.

import { keyOf, parseKey, boundsOfKeys, transformPoints } from '../editorOps';
import { makeMatrix, exactBounds, signedArea, reverseContour } from './outline';
import { alignPoints, holds, wholeShapes } from './contourOps';

const r = Math.round;
const K = 0.5523; // circle handle length

/** A regular polygon, or a star when `inner` (0–1, the inner radius as a part of the outer) is set. */
export const polygonContour = (cx, cy, radius, { sides = 6, inner = 0, rotate = 0 } = {}) => {
  const n = Math.max(3, Math.min(64, Math.round(sides)));
  const star = inner > 0 && inner < 1;
  const count = star ? n * 2 : n;
  const out = [];
  for (let i = 0; i < count; i++) {
    const rad = star && i % 2 ? radius * inner : radius;
    // the first point stands at the top, as in drawing apps
    const a = Math.PI / 2 + (rotate * Math.PI) / 180 - (i * 2 * Math.PI) / count;
    out.push({ x: r(cx + rad * Math.cos(a)), y: r(cy + rad * Math.sin(a)), on: true });
  }
  return out; // clockwise, as outer contours run in TrueType
};

/** A rectangle from two corners, with rounded corners when `radius` > 0. Runs clockwise. */
export const roundedRectContour = (a, b, radius = 0) => {
  const x0 = Math.min(a.x, b.x); const x1 = Math.max(a.x, b.x);
  const y0 = Math.min(a.y, b.y); const y1 = Math.max(a.y, b.y);
  const rad = Math.max(0, Math.min(radius, (x1 - x0) / 2, (y1 - y0) / 2));
  if (!rad) return [{ x: r(x0), y: r(y0), on: true }, { x: r(x0), y: r(y1), on: true }, { x: r(x1), y: r(y1), on: true }, { x: r(x1), y: r(y0), on: true }];
  const h = rad * (1 - K);
  const P = (x, y) => ({ x: r(x), y: r(y), on: true, smooth: true });
  const C = (x, y) => ({ x: r(x), y: r(y), on: false, cubic: true });
  const out = [
    P(x0, y0 + rad), P(x0, y1 - rad), C(x0, y1 - h), C(x0 + h, y1),
    P(x0 + rad, y1), P(x1 - rad, y1), C(x1 - h, y1), C(x1, y1 - h),
    P(x1, y1 - rad), P(x1, y0 + rad), C(x1, y0 + h), C(x1 - h, y0),
    P(x1 - rad, y0), P(x0 + rad, y0), C(x0 + h, y0), C(x0, y0 + h),
  ];
  // where the corners meet no straight side is left, only one point
  return out.filter((p, i) => !(i && p.on && out[i - 1].on && p.x === out[i - 1].x && p.y === out[i - 1].y));
};

/** Indices of the contours that have a selected point. */
export const pickedContours = (keys) => [...new Set([...keys].map(k => parseKey(k)[0]))].sort((a, b) => a - b);

/** Every point key of the given contours. */
export const keysOfContours = (contours, indices) => new Set(indices.flatMap(ci => (contours[ci] || []).map((_, pi) => keyOf(ci, pi))));

/**
 * Align whole shapes (the contours that hold selected points, a shape with its holes) to each other's box, or to a box
 * you give (the glyph's width and the font's lines). `how`: left, hcentre, right, top, vcentre, bottom.
 */
export const alignShapes = (contours, keys, how, to = null) => {
  const shapes = wholeShapes(contours, pickedContours(keys));
  if (!shapes.length) return contours;
  const boxes = shapes.map(cis => exactBounds(cis.map(ci => contours[ci])));
  const all = to || boxes.reduce((b, x) => ({ xMin: Math.min(b.xMin, x.xMin), yMin: Math.min(b.yMin, x.yMin), xMax: Math.max(b.xMax, x.xMax), yMax: Math.max(b.yMax, x.yMax) }));
  const next = contours.slice();
  shapes.forEach((cis, i) => {
    const b = boxes[i];
    let dx = 0; let dy = 0;
    if (how === 'left') dx = all.xMin - b.xMin;
    else if (how === 'right') dx = all.xMax - b.xMax;
    else if (how === 'hcentre') dx = (all.xMin + all.xMax) / 2 - (b.xMin + b.xMax) / 2;
    else if (how === 'top') dy = all.yMax - b.yMax;
    else if (how === 'bottom') dy = all.yMin - b.yMin;
    else if (how === 'vcentre') dy = (all.yMin + all.yMax) / 2 - (b.yMin + b.yMax) / 2;
    if (dx || dy) cis.forEach((ci) => { next[ci] = contours[ci].map(p => ({ ...p, x: r(p.x + dx), y: r(p.y + dy) })); });
  });
  return next;
};

/**
 * What an align button does with the selection, wherever it stands: several whole shapes line up with
 * each other, one whole shape with the glyph's width and the font's lines, anything less as points.
 */
export const alignChosen = (p, g, contours, keys, how) => {
  const picked = pickedContours(keys);
  const whole = picked.every(ci => (contours[ci] || []).every((_, pi) => keys.has(keyOf(ci, pi))));
  if (!whole) { const edge = { hcentre: 'hcenter', vcentre: 'vcenter' }[how] || how; return { label: 'Aligned points', run: cs => alignPoints(cs, keys, edge) }; }
  if (wholeShapes(contours, picked).length > 1) return { label: 'Aligned shapes', run: cs => alignShapes(cs, keysOfContours(cs, picked), how) };
  const box = { xMin: 0, xMax: g.advance, yMin: 0, yMax: p.os2.sCapHeight || p.hhea.ascender };
  return { label: 'Aligned to the glyph', run: cs => alignShapes(cs, keysOfContours(cs, picked), how, box) };
};

/** Spread three or more shapes so the gaps between them are equal, across (`x`) or up (`y`). */
export const distributeShapes = (contours, keys, axis = 'x') => {
  const shapes = wholeShapes(contours, pickedContours(keys));
  if (shapes.length < 3) return contours;
  const lo = axis === 'x' ? 'xMin' : 'yMin'; const hi = axis === 'x' ? 'xMax' : 'yMax';
  const items = shapes.map(cis => ({ cis, b: exactBounds(cis.map(ci => contours[ci])) })).sort((a, b) => a.b[lo] - b.b[lo]);
  const span = items[items.length - 1].b[hi] - items[0].b[lo];
  const total = items.reduce((s, it) => s + (it.b[hi] - it.b[lo]), 0);
  const gap = (span - total) / (items.length - 1);
  const next = contours.slice();
  let at = items[0].b[lo];
  items.forEach((it) => {
    const d = at - it.b[lo];
    if (d) it.cis.forEach((ci) => { next[ci] = contours[ci].map(p => (axis === 'x' ? { ...p, x: r(p.x + d) } : { ...p, y: r(p.y + d) })); });
    at += it.b[hi] - it.b[lo] + gap;
  });
  return next;
};

/** The selection's box, or null with fewer than two points. */
export const selectionBox = (contours, keys) => {
  if (!keys || keys.size < 2) return null;
  const b = boundsOfKeys(contours, keys);
  if (!b || (b.xMax - b.xMin < 1 && b.yMax - b.yMin < 1)) return null;
  return b;
};

/** The eight handles of a box: [id, x, y], id names the edge or corner (n, ne, e, se, s, sw, w, nw). */
export const boxHandles = (b) => {
  const cx = (b.xMin + b.xMax) / 2; const cy = (b.yMin + b.yMax) / 2;
  return [['nw', b.xMin, b.yMax], ['n', cx, b.yMax], ['ne', b.xMax, b.yMax], ['e', b.xMax, cy], ['se', b.xMax, b.yMin], ['s', cx, b.yMin], ['sw', b.xMin, b.yMin], ['w', b.xMin, cy]];
};

/**
 * Scale the selected points by dragging a handle of their box to (x, y). The opposite side stays
 * (or the centre with `fromCentre`); `keepRatio` scales both ways alike.
 */
export const scaleByHandle = (contours, keys, box, handle, x, y, { fromCentre = false, keepRatio = false } = {}) => {
  const cx = (box.xMin + box.xMax) / 2; const cy = (box.yMin + box.yMax) / 2;
  const fixX = fromCentre ? cx : handle.includes('e') ? box.xMin : handle.includes('w') ? box.xMax : cx;
  const fixY = fromCentre ? cy : handle.includes('n') ? box.yMin : handle.includes('s') ? box.yMax : cy;
  const fromX = handle.includes('e') ? box.xMax : handle.includes('w') ? box.xMin : null;
  const fromY = handle.includes('n') ? box.yMax : handle.includes('s') ? box.yMin : null;
  let sx = fromX === null || fromX === fixX ? 1 : (x - fixX) / (fromX - fixX);
  let sy = fromY === null || fromY === fixY ? 1 : (y - fixY) / (fromY - fixY);
  if (keepRatio) {
    if (fromX === null) sx = sy; else if (fromY === null) sy = sx;
    else { const k = Math.abs(sx) > Math.abs(sy) ? sx : sy; sx = Math.sign(sx || 1) * Math.abs(k); sy = Math.sign(sy || 1) * Math.abs(k); }
  }
  if (!Number.isFinite(sx) || !Number.isFinite(sy)) return { contours, sx: 1, sy: 1, m: null };
  const m = makeMatrix({ sx, sy, ox: fixX, oy: fixY }); const next = transformPoints(contours, keys, m);
  // a whole shape drawn through itself is mirrored: turned back, so ink stays ink
  return { contours: sx * sy < 0 ? next.map((c, ci) => (c.every((_, pi) => keys.has(keyOf(ci, pi))) ? reverseContour(c) : c)) : next, sx, sy, m };
};

/**
 * Scale the selected points about the middle of their box by a drag from `from` to `to` (the Scale tool). A drag begun
 * near the middle counts as if it had begun further out, so a short way there never makes the letter many times as large.
 * `px`: one pixel of the screen in font units.
 */
export const scaleFromMiddle = (contours, keys, box, from, to, { keepRatio = true, px = 1, about = null, step = 0 } = {}) => {
  const cx = about ? about.x : (box.xMin + box.xMax) / 2; const cy = about ? about.y : (box.yMin + box.yMax) / 2; const hw = (box.xMax - box.xMin) / 2; const hh = (box.yMax - box.yMin) / 2;
  const least = 24 * px; let sx; let sy;
  if (keepRatio) {
    const was = Math.hypot(from.x - cx, from.y - cy); const now = Math.hypot(to.x - cx, to.y - cy);
    sx = Math.max(0.01, 1 + (now - was) / Math.max(was, Math.hypot(hw, hh) * 0.5, least)); sy = sx;
  } else {
    const way = (a, b, c, half) => (Math.abs(a - c) < 6 * px ? 1 : 1 + (Math.sign(a - c) * (b - a)) / Math.max(Math.abs(a - c), half * 0.5, least));
    sx = way(from.x, to.x, cx, hw); sy = way(from.y, to.y, cy, hh);
  }
  if (step > 0) { const by = (v) => Math.max(step, Math.round((v * 100) / step) * step) / 100; sx = by(sx); sy = by(sy); }
  const m = makeMatrix({ sx, sy, ox: cx, oy: cy }); return { contours: transformPoints(contours, keys, m), sx, sy, m };
};

/** Turn the selected points about (ox, oy) by the angle between where the drag began and now. */
export const rotateByDrag = (contours, keys, ox, oy, from, to, { step = 0 } = {}) => {
  let deg = ((Math.atan2(to.y - oy, to.x - ox) - Math.atan2(from.y - oy, from.x - ox)) * 180) / Math.PI;
  if (step) deg = Math.round(deg / step) * step;
  const m = makeMatrix({ rotate: deg, ox, oy }); return { contours: transformPoints(contours, keys, m), deg, m };
};

/** Where a picture goes when it is placed: as tall as the font from descender to ascender, at x 0. */
export const placeImage = (width, height, { ascender, descender }) => {
  const h = Math.max(1, ascender - descender);
  const w = width && height ? r((width / height) * h) : h;
  return { x: 0, y: ascender, w, h };
};

/** The picture's place after dragging one of its corners (it keeps its proportions). */
export const resizeImage = (img, corner, x) => {
  const ratio = img.w / Math.max(1, img.h);
  const right = img.x + img.w; const bottom = img.y - img.h;
  if (corner === 'se') { const w = Math.max(10, x - img.x); return { ...img, w: r(w), h: r(w / ratio) }; }
  if (corner === 'sw') { const w = Math.max(10, right - x); return { ...img, x: r(right - w), w: r(w), h: r(w / ratio) }; }
  if (corner === 'ne') { const w = Math.max(10, x - img.x); const h = w / ratio; return { ...img, y: r(bottom + h), w: r(w), h: r(h) }; }
  const w = Math.max(10, right - x); const h = w / ratio;
  return { ...img, x: r(right - w), y: r(bottom + h), w: r(w), h: r(h) };
};

/**
 * The shape under a point of the letter: the contours of it, with its holes; empty where there is
 * no ink. Where shapes lie over each other the smallest is meant.
 * @returns {number[]} indices of contours
 */
export const shapeAt = (contours, x, y) => {
  const around = contours.map((_, i) => i).filter(i => holds(contours[i], x, y));
  if (!around.length) return [];
  const area = contours.map(c => signedArea(c));
  const ink = Math.sign(around.reduce((n, i) => n + Math.sign(area[i]), 0));
  if (!ink) return []; // inside a counter
  // in the counter of a shape that lies on a larger one: that shape is meant, not its hole alone
  const top = around.filter(i => Math.sign(area[i]) === ink).reduce((a, b) => (Math.abs(area[b]) < Math.abs(area[a]) ? b : a));
  // with the holes of this shape, and not one of a shape it only lies over
  const boxes = contours.map(c => (c.length ? exactBounds([c]) : null)); const b = boxes[top];
  const near = contours.map((_, i) => i).filter((i) => { const o = boxes[i]; return !!o && o.xMin <= b.xMax && o.xMax >= b.xMin && o.yMin <= b.yMax && o.yMax >= b.yMin; });
  return [top, ...(near.length > 1 ? wholeShapes(contours, near).find(s => s.includes(top)) : []).filter(i => area[i] * area[top] < 0)];
};
