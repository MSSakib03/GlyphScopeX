// Ink that pools where the pen rests (D106). A wet pen that stands still goes on giving ink, so the stroke swells round
// that place: the longer the rest, the wider, up to a limit. It is a matter of the brush (`pool`, 0 to 1) and of the
// times kept with the hand's line, so the same stroke always swells the same, also when it is made again years later.

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/** From this many ms on a stay is a rest; after about `FULL` more the pool is two thirds of what it can become (half a second is the longest: then a hold makes a tidy shape). */
export const REST = 140; const FULL = 220;
/** How far a pool reaches along the stroke to each side, in brush sizes, and how much wider the nib gets at most. */
export const POOL_REACH = 0.9; const MOST = 0.7;

/**
 * The places where the hand stayed: [{ at (share of the line's length), much (0 to 1) }].
 * Every stretch of the line that keeps within a small circle is timed; what is longer than the hand needs to cross it counts.
 * @param pts   [{ x, y, t }], t in ms; a line without times has no rests
 * @param size  the brush's width, which says how small the circle is
 */
export const restsOf = (pts, size) => {
  const n = pts?.length || 0; if (n < 2 || !(pts[n - 1].t > (pts[0].t || 0))) return [];
  const s = [0]; for (let i = 1; i < n; i++) s.push(s[i - 1] + dist(pts[i], pts[i - 1])); const total = s[n - 1]; if (!(total > 0)) return [];
  const near = Math.max(2, size * 0.08); const out = [];
  for (let i = 0; i < n - 1;) {
    let j = i; while (j + 1 < n && dist(pts[j + 1], pts[i]) <= near) j++;
    // (a hand that stands still sends nothing: the time runs on until the first place away from here)
    const step = j + 1 < n ? dist(pts[j + 1], pts[j]) : 0; const go = j + 1 < n ? pts[j + 1].t - pts[j].t : 0;
    const stays = pts[j].t - pts[i].t + Math.max(0, go - Math.min(go, step * 2)) - REST; // (what is left of the last step at a slow hand's pace, half a unit a ms)
    if (stays > 0) out.push({ at: (s[i] + s[j]) / 2 / total, much: 1 - Math.exp(-stays / FULL) });
    i = Math.max(i + 1, j);
  }
  return out;
};

/**
 * How much wider the nib is at each place of a stroke because ink pooled there (1: no wider).
 * @param at    how far along the stroke each place is (units), rising
 * @param pool  the brush's: 0 none … 1 a wet pen on soft paper
 */
export const poolScale = (at, size, raw, pool) => {
  const total = at[at.length - 1]; const rests = pool > 0 && total > 0 ? restsOf(raw, size) : []; if (!rests.length) return null;
  const reach = size * POOL_REACH;
  return Float64Array.from(at, (d) => { let most = 0; rests.forEach((r) => { const u = Math.abs(d - r.at * total) / reach; if (u < 1) most = Math.max(most, r.much * (1 - u * u) ** 2); }); return 1 + pool * MOST * most; });
};
