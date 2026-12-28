// A stroke that has to be worked out from its beginning at every frame while it is drawn (a rough edge, parted hairs,
// a line of dots, the pace of the whole stroke: draft.js), without holding up the hand (D51, V4p). A short one is worked
// out on the page as ever. When that takes longer than `SLOW` the worker does it: the page shows its newest answer, and
// what the hand has drawn since with the same brush without its texture, a stretch that is always short. The outline
// made when the hand lifts does not depend on any of this.

import { growthOf, strokeCover } from '../fontlab/engine/brushes';
import { isNewBrush, readBrush } from '../fontlab/engine/brushSet';
import { modelReach, modelled } from '../fontlab/engine/modelLine';
import { shapes } from '../fontlab/engine/shapeWorker';

export const SLOW = 5; // ms on the page
const far = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/** The brush for the stretch that is newer than the answer, or null where a full line there would be wrong (dots, dashes, a hollow or a broken line). */
export const plainBrush = (brush) => {
  if (!isNewBrush(brush)) return { ...brush, rough: 0, start: 0 };
  const rec = readBrush(brush); if (rec.stamp != null || rec.bridges || rec.hollow) return null;
  return { ...rec, rough: 0, hairs: null, ends: { ...rec.ends, entry: { kind: 'nib' } } };
};

/** From which place on the newest stretch is drawn, when the answer knew the first `known` places: so far back that the end the answer gave the line lies under it. */
export const tailFrom = (pts, known, size, brush, steadyBy = 0) => {
  const { outL, reach } = growthOf(brush, size); const back = outL + size * 0.6 + (steadyBy ? modelReach(steadyBy) : 0) + Math.min(reach, size); let i = Math.min(known, pts.length) - 1; let gone = 0;
  while (i > 0 && gone < back) { gone += far(pts[i], pts[i - 1]); i--; }
  return Math.max(0, i);
};

/**
 * @param run  (job, args, options) → a promise of the answer (shapeWorker.js)
 * @returns {{ cover: (id, line, stroke, again) => { whole: object[][], tail: object[][] } }}  `id`: the stroke and which of its lines; `line`: { pts, raw };
 *   `stroke`: { size, brush, steadyBy }; `again`: called when there is something newer to show. `whole` is the same list as long as nothing newer is known
 */
export const strokesAway = ({ run = (...given) => shapes.run(...given), now = () => performance.now(), slow = SLOW, cover = strokeCover } = {}) => {
  let of = null; let lines = [];
  return {
    cover(id, k, line, { size, brush, steadyBy = 0 }, again) {
      if (of !== id) { of = id; lines = []; }
      const { pts, raw } = line; let q = lines[k]; const args = () => ({ points: modelled(pts), size, brush, raw, steadyBy });
      // (another line than the one the answers are of: laid straight, on a ruler)
      const goesOn = q && pts.length === raw.length && pts.length >= q.n && far(pts[0], q.first) < 1e-6 && far(pts[q.n - 1], q.last) < 1e-6;
      if (!goesOn) { q = { cost: [], n: 0, first: null, last: null, whole: [], busy: false }; lines[k] = q; }
      const keep = (whole, given) => { q.whole = whole; q.n = given.length; q.first = given[0]; q.last = given[given.length - 1]; };
      if (Math.min(q.cost[0] ?? 0, q.cost[1] ?? 0) < slow || pts.length !== raw.length) { // (twice in a row: one stumble of the page says nothing)
        const t = now(); const a = args(); keep(cover(a.points, size, brush, a), pts); q.cost = [q.cost[1] ?? 0, now() - t]; return { whole: q.whole, tail: [] };
      }
      if (!q.busy && pts.length > q.n) {
        q.busy = true; const given = pts.slice(); const mine = q;
        run('cover', args(), { key: 'draft' }).then((whole) => { mine.busy = false; if (lines[k] !== mine) return; keep(whole, given); again?.(); }, () => { mine.busy = false; mine.cost = []; });
      }
      const plain = pts.length > q.n ? plainBrush(brush) : null; if (!plain) return { whole: q.whole, tail: [] };
      const from = tailFrom(pts, q.n, size, brush, steadyBy); const end = pts.slice(from);
      return { whole: q.whole, tail: cover(modelled(end), size, plain, { raw: raw.slice(from), steadyBy }) };
    },
  };
};
