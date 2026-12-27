// A part curled more or less (C12): the drawing is bent along its longer side as a strip of paper is, so that its strokes keep
// their thickness. One end stays where it is; the other turns by the angle that was asked for.

import { exactBounds } from './outline';
import { dense, fit } from './designOps';

/** @param {number} angle  degrees the far end turns; to the left when more than 0  @param {{ far?: boolean }} o  `far`: the top (or right) end is the one that stays */
export const curl = (contours, angle, { far = false } = {}) => {
  const b = exactBounds(contours); if (!angle || !b) return contours; const up = b.yMax - b.yMin >= b.xMax - b.xMin; const L = up ? b.yMax - b.yMin : b.xMax - b.xMin; if (L < 1) return contours;
  const a = (Math.max(-270, Math.min(270, angle)) * Math.PI) / 180; const R = L / a; const mid = up ? (b.xMin + b.xMax) / 2 : (b.yMin + b.yMax) / 2;
  const at = (x, y) => { let s = up ? y - b.yMin : x - b.xMin; let d = up ? mid - x : y - mid; if (far) { s = L - s; d = -d; } const t = s / R; let along = (R - d) * Math.sin(t); let off = R - (R - d) * Math.cos(t); if (far) { along = L - along; off = -off; } return up ? { x: mid - off, y: b.yMin + along } : { x: b.xMin + along, y: mid + off }; };
  return fit(dense(contours, 5).map(l => l.map(q => ({ ...q, ...at(q.x, q.y) }))), 0.8);
};
