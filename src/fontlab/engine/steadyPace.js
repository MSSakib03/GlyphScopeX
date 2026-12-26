// How strongly Steady smooths one stroke: by the tool in the hand, by its pace and by the zoom (D26, D27).
//
// Steady takes the shake out of a line by averaging each place with those within a reach along the line
// (curveFit.js `steady`). Until now the reach was `level × 6 ÷ zoom` units for everything. That is right
// for one hand at one pace and wrong for the others:
//
// The tool. A pen's tip is seen by the tablet to a fraction of a pixel and the eye sees the tip itself.
// A finger is a soft pad some 8 mm wide: the glass reports the middle of the patch it touches, which
// wanders by a pixel or two as the finger rolls, and the fingertip hides the very place it draws. A
// mouse is exact but is pushed from the wrist with nothing to lean on. So, with the pen as the measure
// (the levels were tuned by a pen and feel right there): finger × 1.4, mouse × 1.15.
//
// The pace. A hand's tremor beats 8 to 12 times a second and is a pixel or so wide. Drawn slowly, at
// 0.1 px a millisecond, one beat is 10 px of line: a wobble the eye sees, and short enough to lie inside
// the reach, so more smoothing takes it out. Drawn fast, at 1.5 px/ms, one beat is 150 px long: no
// longer a wobble but a gentle sway no reach could remove without also cutting the corners of the
// letter; and a fast stroke is thrown, not steered: it is smooth by itself. So slow strokes get more
// (× 1.4 at 0.12 px/ms and below), fast ones less (× 0.6 at 1.5 px/ms and above), and a stroke at 0.45
// px/ms, an ordinary writing pace on a tablet, gets exactly what it got before. Between those the
// factor follows the logarithm of the pace, since a hand feels pace in ratios.
//
// The zoom. The shake is the hand's, in pixels of the screen: the reach in font units is that ÷ zoom,
// as before.
//
// A pen at an ordinary pace therefore gets `level × 6 ÷ zoom`, the old value to the last digit, and
// level 0 is still "off" whatever the hand.

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** The numbers above, in one place: a screen may show or change them. */
export const STEADY_PACE = Object.freeze({
  px: 6, // pixels of reach for each level
  pointer: Object.freeze({ pen: 1, touch: 1.4, mouse: 1.15 }),
  slow: 0.12, slowBy: 1.4, // px per ms, and the factor at that pace and below
  even: 0.45, // the pace that changes nothing
  fast: 1.5, fastBy: 0.6,
});

/** The factor for a pace in px/ms (1 when the pace is not known). */
export const paceFactor = (speed, k = STEADY_PACE) => {
  if (!(speed > 0) || !Number.isFinite(speed)) return 1;
  if (speed <= k.slow) return k.slowBy; if (speed >= k.fast) return k.fastBy;
  return speed < k.even
    ? k.slowBy + ((1 - k.slowBy) * Math.log(speed / k.slow)) / Math.log(k.even / k.slow)
    : 1 + ((k.fastBy - 1) * Math.log(speed / k.even)) / Math.log(k.fast / k.even);
};
/** The factor for the tool in the hand: 'pen' | 'touch' | 'mouse' (anything else: 1). */
export const pointerFactor = (pointerType, k = STEADY_PACE) => k.pointer[pointerType] ?? 1;

/**
 * The reach for `steady`, in font units (the `steadyBy` of a stroke).
 * @param o.level        the Steady slider, 0–10
 * @param o.zoom         pixels per font unit
 * @param o.pointerType  the pointer event's: 'pen', 'touch' or 'mouse'
 * @param o.speed        the stroke's pace in px/ms (`paceOf`); left out: as an ordinary pace
 */
export const steadyFor = ({ level = 0, zoom = 1, pointerType = 'pen', speed = null } = {}, k = STEADY_PACE) => {
  const l = clamp(Number(level) || 0, 0, 10); if (!l || !(zoom > 0)) return 0;
  return (l * k.px * pointerFactor(pointerType, k) * paceFactor(speed, k)) / zoom;
};

/**
 * The pace of a stroke in px/ms: the middle one of the paces between its samples, so that neither a
 * rest of the hand nor one burst of late samples decides it. Null when the samples carry no time.
 * @param points  [{ x, y, t }] in font units and ms
 * @param zoom    pixels per font unit
 * @param opts.last  only the last so many ms of the stroke (while it is being drawn); 0: all of it
 */
export const paceOf = (points, zoom = 1, { last = 0 } = {}) => {
  if (!Array.isArray(points) || points.length < 2) return null;
  const end = points[points.length - 1].t; const v = [];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]; const b = points[i]; const dt = b.t - a.t;
    if (!(dt > 0) || !Number.isFinite(dt)) continue; // no time, or two samples of one moment
    if (last > 0 && end - b.t > last) continue;
    const d = Math.hypot(b.x - a.x, b.y - a.y) * zoom;
    if (dt > 120 && d < 3) continue; // the hand rested: that is no pace
    v.push(d / dt);
  }
  if (!v.length) return null;
  v.sort((p, q) => p - q); const m = v.length >> 1;
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
};
