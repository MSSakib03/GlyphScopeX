// "Paint to add" (D109): a stroke that is joined at once with what lies under it, so that painting
// builds one shape (as a blob brush does) and not a pile of strokes to be joined later.
//
// Only what the stroke touches is joined. Every other contour stays the very contour it was: its
// points, its place in the outline, and with them whatever is kept beside it (a live stroke is known
// by its contours: live.js). So the answer is a patch of the outline, said as the Eraser says its
// patches (eraser.js `erasePatch`), and `applyErasePatch` puts it in.
//
// Which contours are joined: those whose edge the stroke's edge crosses, those the stroke covers whole,
// and, for each of them, every contour it lies in (a counter is never joined without its letter: by
// itself it would count as ink).

import { combine } from './pathops';
import { shapeFrom, windsAt } from './collisions';

/** Whether the edges of two shapes cross or touch somewhere (one lying inside the other does not count). */
const crosses = (A, B) => {
  if (A.box[0] > B.box[2] || A.box[2] < B.box[0] || A.box[1] > B.box[3] || A.box[3] < B.box[1]) return false;
  const a = A.seg; const b = B.seg;
  for (let i = 0; i < A.n; i++) {
    const px = a[i * 4]; const py = a[i * 4 + 1]; const rx = a[i * 4 + 2] - px; const ry = a[i * 4 + 3] - py;
    if (Math.max(px, px + rx) < B.box[0] || Math.min(px, px + rx) > B.box[2] || Math.max(py, py + ry) < B.box[1] || Math.min(py, py + ry) > B.box[3]) continue;
    for (let j = 0; j < B.n; j++) {
      const qx = b[j * 4]; const qy = b[j * 4 + 1]; const sx = b[j * 4 + 2] - qx; const sy = b[j * 4 + 3] - qy; const den = rx * sy - ry * sx; if (!den) continue;
      const t = ((qx - px) * sy - (qy - py) * sx) / den; const u = ((qx - px) * ry - (qy - py) * rx) / den;
      if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return true;
    }
  }
  return false;
};

/**
 * @param contours  the outline (of the layer in hand)
 * @param stroke    the new stroke's contours (as `paintStroke` gives them)
 * @returns {{ changed: boolean, order: number[], made: object[][], joined: number[], inside: boolean }}
 *   order: the outline now, each entry the number of an old contour (kept as it is) or −1 − k for `made[k]`;
 *   joined: the old contours that went into the new shape; inside: the stroke lay wholly in ink, nothing changed.
 *   PathKit must have loaded when the stroke touches anything.
 */
export const paintAddPatch = (contours, stroke) => {
  const keep = contours.map((_, i) => i); const S = shapeFrom(stroke);
  if (!S) return { changed: false, order: keep, made: [], joined: [], inside: false };
  const shapes = contours.map(c => shapeFrom([c])); const picked = new Set();
  shapes.forEach((A, i) => {
    if (!A) return;
    if (A.box[0] > S.box[2] || A.box[2] < S.box[0] || A.box[1] > S.box[3] || A.box[3] < S.box[1]) return;
    if (crosses(A, S) || windsAt(S, A.seg[0], A.seg[1])) picked.add(i); // its edge is crossed, or it lies in the stroke
  });
  if (!picked.size) {
    // nothing touched: the stroke lies in white (it is added) or wholly in ink (it adds nothing)
    let w = 0; shapes.forEach((A) => { if (A) w += windsAt(A, S.seg[0], S.seg[1]); });
    if (w) return { changed: false, order: keep, made: [], joined: [], inside: true };
    return { changed: true, order: [...keep, ...stroke.map((_, k) => -1 - k)], made: stroke, joined: [], inside: false };
  }
  // with each contour, every contour it lies in
  for (let grew = true; grew;) {
    grew = false;
    shapes.forEach((A, i) => { if (!A || picked.has(i)) return; for (const j of picked) { const B = shapes[j]; if (windsAt(A, B.seg[0], B.seg[1]) && !crosses(A, B)) { picked.add(i); grew = true; return; } } });
  }
  const joined = [...picked].sort((a, b) => a - b);
  const made = combine(joined.map(i => contours[i]), stroke, 'union');
  // the new shape stands where the first of the old ones stood
  const order = []; contours.forEach((_, i) => { if (!picked.has(i)) order.push(i); else if (i === joined[0]) made.forEach((__, k) => order.push(-1 - k)); });
  return { changed: true, order, made, joined, inside: false };
};
