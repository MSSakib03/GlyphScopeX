// A pause plants a corner (D25). A hand that stops for a moment in the middle of a stroke and then goes
// on means "the line turns here, sharply": the place is marked, and Steady and the curve fitters keep it
// a corner (curveFit.js `steady`, `cornersIn`; strokeOutline.js `fitSkeleton`; the kept line of live.js).
//
// What a rest is, is measured as assist.js `isHeld` measures it at the end of a line: every sample of the
// time lies within a few pixels of where the hand stands, and since a resting finger sends nothing the
// time runs on until the first sample that leaves. Here the same is asked of every place of the line
// once the stroke is done (`restsIn`); while it is drawn, `restsAt` of assist.js with `ms: 300` says it
// of the newest place.

import { isHeld } from './assist';

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/** 300 ms and 4 px: a rest shorter than a hold at the end (500 ms, which makes a tidy shape) and longer than the slowing of a hand in a tight turn. */
export const PAUSE = Object.freeze({ ms: 300, px: 4 });

/**
 * The rests inside a line: [{ from, to, ms, x, y }], each a run of samples `from`…`to` that stayed
 * within `px` pixels of its last one for `ms` or longer (the time until the hand left counts).
 * Not the beginning of the line (a hand that has not set off yet has not paused) and not its end.
 * @param pts  [{ x, y, t }] in font units and ms
 * @param o    ms, px: see `PAUSE`; scale: pixels per font unit
 */
export const restsIn = (pts, { ms = PAUSE.ms, px = PAUSE.px, scale = 1 } = {}) => {
  const out = []; const n = pts?.length || 0; if (n < 4) return out;
  const reach = px / scale;
  for (let j = 1; j < n - 1; j++) {
    const leaves = pts[j + 1].t; if (!(leaves - pts[j].t >= 0) || dist(pts[j + 1], pts[j]) <= reach) continue; // the hand is still there at the next sample: the rest is told at its last one
    // (as `isHeld` reads the line up to here, at the moment the hand leaves)
    let i = j; while (i > 0 && dist(pts[i - 1], pts[j]) <= reach) i--;
    if (i === 0) continue;
    const time = leaves - (pts[i].t ?? leaves); if (!(time >= ms)) continue;
    let x = 0; let y = 0; for (let k = i; k <= j; k++) { x += pts[k].x; y += pts[k].y; }
    out.push({ from: i, to: j, ms: time, x: x / (j - i + 1), y: y / (j - i + 1) });
  }
  return out;
};

/**
 * The line with a corner planted at each rest: the samples of a rest become one, at their middle,
 * marked `corner: true` (it keeps the first one's time and the strongest pressure of the rest, so no
 * blob of ink is left where the hand stood). A line without rests comes back as it is.
 * @returns {{ pts: object[], corners: {x:number,y:number,ms:number,i:number}[] }}  i: the corner's place in `pts`
 */
export const cornersAtRests = (pts, opts = {}) => {
  const rests = restsIn(pts, opts); if (!rests.length) return { pts, corners: [] };
  const out = []; const corners = []; let k = 0;
  for (let i = 0; i < pts.length; i++) {
    const r = rests[k];
    if (!r || i < r.from) { out.push(pts[i]); continue; }
    const run = pts.slice(r.from, r.to + 1); const press = run.map(p => p.p).filter(v => v != null);
    corners.push({ x: r.x, y: r.y, ms: r.ms, i: out.length });
    out.push({ ...run[0], x: r.x, y: r.y, ...(press.length ? { p: Math.max(...press) } : {}), corner: true });
    i = r.to; k++;
  }
  return { pts: out, corners };
};

/** Mark the newest place of a line as a corner, while it is drawn (the hand was found resting there by `restsAt`). Gives the place, for a dot on the screen. */
export const plantCorner = (pts) => {
  const last = pts[pts.length - 1]; if (!last || pts.length < 3) return null;
  last.corner = true; return { x: last.x, y: last.y };
};

/** Whether the hand rests at the end of a line right now, by the page's own clock: `isHeld` with a pause's numbers. For a page that has no record of its looks (see `restsAt`). */
export const pausedNow = (pts, now, { ms = PAUSE.ms, px = PAUSE.px, scale = 1 } = {}) => isHeld(pts, now, { ms, px, scale });
