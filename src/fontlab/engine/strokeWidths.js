// Width along a stroke, for editing after it is drawn.
//
// A stroke's recipe may carry `nibs`: places along its centre line where the nib is set by hand,
//   { at (0–1 along the line), size (units), thinness (0–1), angle (degrees, as in nib.js) }
// each with any of the three. Between two places a value goes smoothly from one to the other;
// before the first and after the last it stays. Where nothing is set the brush's own value holds.

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const KEYS = ['size', 'thinness', 'angle'];
const LIMITS = { size: [0.5, 4000], thinness: [0.02, 1], angle: [-720, 720] };

/** The places in order, each value in range; places with nothing to say are left out. */
export const cleanNibs = (list) => (Array.isArray(list) ? list : []).flatMap((o) => {
  if (!o || !Number.isFinite(Number(o.at))) return [];
  const out = { at: clamp(Number(o.at), 0, 1) };
  KEYS.forEach((k) => { const v = Number(o[k]); if (o[k] != null && Number.isFinite(v)) out[k] = clamp(v, ...LIMITS[k]); });
  return Object.keys(out).length > 1 ? [out] : [];
}).sort((a, b) => a.at - b.at);

/** The nib at a place along the stroke: `base` { size, thinness, angle } where nothing is set. */
export const nibAt = (list, at, base) => {
  const out = { ...base };
  if (!list?.length) return out;
  KEYS.forEach((k) => {
    let lo = null; let hi = null;
    for (const o of list) { if (o[k] == null) continue; if (o.at <= at) lo = o; else { hi = o; break; } }
    if (!lo && !hi) return;
    if (!lo || !hi) { out[k] = (lo || hi)[k]; return; }
    const t = (at - lo.at) / (hi.at - lo.at || 1); out[k] = lo[k] + (hi[k] - lo[k]) * t * t * (3 - 2 * t);
  });
  return out;
};

/**
 * Set the nib at one place. The change stays local: the place gets two neighbours, `reach` to each
 * side, that hold what the stroke had there before (unless a place set earlier is nearer).
 * @param base  the brush's own { size, thinness, angle }
 */
export const addOverride = (list, at, patch, { reach = 0.08, base } = {}) => {
  const now = cleanNibs(list); const place = clamp(at, 0, 1); const keys = KEYS.filter(k => patch[k] != null);
  if (!keys.length) return now;
  const next = now.filter(o => Math.abs(o.at - place) > 1e-6); const there = now.find(o => Math.abs(o.at - place) <= 1e-6) || {};
  [-1, 1].forEach((d) => {
    const q = place + d * reach; if (q < 0 || q > 1) return;
    const was = nibAt(now, q, base); const hold = { at: q };
    // a place already set between here and the neighbour does the holding itself
    keys.forEach((k) => { if (!now.some(o => o[k] != null && (o.at - place) * d > 1e-6 && (o.at - q) * d <= 1e-6) && was[k] != null) hold[k] = was[k]; });
    if (Object.keys(hold).length > 1) next.push(hold);
  });
  next.push({ ...there, at: place, ...Object.fromEntries(keys.map(k => [k, patch[k]])) });
  return cleanNibs(next);
};

const xy = (p) => (Array.isArray(p) ? { x: p[0], y: p[1] } : p);
const lengthOf = (l) => { let s = 0; for (let i = 1; i < l.length; i++) s += Math.hypot(l[i].x - l[i - 1].x, l[i].y - l[i - 1].y); return s; };
/** The nearest place on a line to a point: { d, way: the line's direction there }. */
const nearest = (l, p) => {
  let best = { d: Infinity, way: { x: 1, y: 0 } };
  for (let i = 0; i + 1 < l.length; i++) {
    const a = l[i]; const b = l[i + 1]; const dx = b.x - a.x; const dy = b.y - a.y; const L2 = dx * dx + dy * dy; if (!L2) continue;
    const t = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / L2, 0, 1); const d = Math.hypot(a.x + dx * t - p.x, a.y + dy * t - p.y);
    if (d < best.d) { const L = Math.sqrt(L2); best = { d, way: { x: dx / L, y: dy / L } }; }
  }
  return best;
};

/**
 * Thinner joins. Where a stroke begins or ends inside another stroke (an arch leaving a stem, a
 * bowl meeting it) it is thinned to `value` of its size there and is back at its full size a short
 * way out: by hand, type designers do this so that a join is no clot.
 * @param strokes  [{ line: points { x, y } or [x, y, …], size }]
 * @param value  the font-wide "join" value: 1 leaves strokes alone, 0.5 halves them at a join
 * @param opts.reach  how far beyond the other stroke's edge the thinning runs, in sizes of the thinned stroke
 * @param opts.crossings  also thin where two strokes cross away from their ends (an X, a plus): each by half
 *   as much as at an end, for there both strokes give way. Off unless asked for.
 * @returns for each stroke the places to set (see `nibs` above); none where it joins nothing
 */
export const thinAtJoins = (strokes, value = 0.5, { reach = 1, crossings = false } = {}) => {
  const lines = strokes.map(s => (s.line || []).map(xy)); const v = clamp(Number(value) || 0, 0.05, 1);
  return strokes.map((s, i) => {
    const l = lines[i]; const total = lengthOf(l); const out = [];
    if (v >= 0.999 || l.length < 2 || !(total > 0) || !(s.size > 0)) return out;
    [[0, l[0], l[1]], [1, l[l.length - 1], l[l.length - 2]]].forEach(([at, end, inner]) => {
      const L = Math.hypot(inner.x - end.x, inner.y - end.y) || 1; const way = { x: (inner.x - end.x) / L, y: (inner.y - end.y) / L };
      let far = 0;
      strokes.forEach((o, k) => {
        if (k === i || lines[k].length < 2 || !(o.size > 0)) return;
        const n = nearest(lines[k], end);
        // inside the other stroke, and leaving it sideways: running along it is no join
        if (n.d < o.size * 0.55 && Math.abs(way.x * n.way.y - way.y * n.way.x) > 0.3) far = Math.max(far, o.size / 2 - n.d * 0.5 + reach * s.size);
      });
      if (!far) return;
      const share = Math.min(0.5, far / total);
      out.push({ at, size: s.size * v }, { at: at ? 1 - share : share, size: s.size });
    });
    if (crossings) crossingsOf(l, lines, i).forEach(({ s: sc, k, sin, so, left }) => {
      const o = strokes[k]; if (!(o.size > 0)) return;
      // a crossing right at an end is that end's join, seen to above; where the other stroke only begins or ends in this one, it is the other's join
      if (sc < o.size * 0.55 || total - sc < o.size * 0.55 || so < s.size * 0.55 || left < s.size * 0.55) return;
      const far = Math.min(o.size / 2 / Math.max(0.35, sin) + reach * s.size, total / 2); const mid = 1 - (1 - v) / 2;
      out.push({ at: sc / total, size: s.size * mid });
      [-1, 1].forEach((d) => { const q = (sc + d * far) / total; if (q > 0 && q < 1 && !out.some(n => Math.abs(n.at - q) < 1e-6)) out.push({ at: q, size: s.size }); });
    });
    return cleanNibs(out);
  });
};

/** Where a line crosses the other lines: [{ s: how far along it, k: which line, sin: of the angle between them, so / left: how far along the other line, from its start and to its end }]. */
const crossingsOf = (l, lines, i) => {
  const out = []; let gone = 0; const totals = lines.map(lengthOf);
  for (let a = 0; a + 1 < l.length; a++) {
    const p = l[a]; const q = l[a + 1]; const rx = q.x - p.x; const ry = q.y - p.y; const len = Math.hypot(rx, ry);
    if (len > 0) lines.forEach((m, k) => {
      if (k === i) return;
      let along = 0;
      for (let b = 0; b + 1 < m.length; b++) {
        const u = m[b]; const w = m[b + 1]; const sx = w.x - u.x; const sy = w.y - u.y; const den = rx * sy - ry * sx; const ls = Math.hypot(sx, sy); const before = along; along += ls;
        if (!ls || Math.abs(den) < 1e-9 * len * ls) continue;
        const t = ((u.x - p.x) * sy - (u.y - p.y) * sx) / den; const v = ((u.x - p.x) * ry - (u.y - p.y) * rx) / den;
        // (a crossing at a place where two stretches meet is counted once: with the stretch that begins there)
        if (t < 0 || t >= 1 || v < 0 || v >= 1) continue;
        out.push({ s: gone + t * len, k, sin: Math.abs(den) / (len * ls), so: before + v * ls, left: totals[k] - before - v * ls });
      }
    });
    gone += len;
  }
  return out.sort((a, b) => a.s - b.s);
};

/**
 * The places of one stroke with its joins thinned, for the brush's option `thinJoins` (0 none … 1 as thin
 * as a stroke gets): what the hand set along the stroke (`nibs`) stays, and is thinned by the same share
 * where it lies in a join.
 * @param strokes  [{ line, size, nibs? }]: every stroke of the letter, this one among them
 * @param i  which of them
 * @param amount  the brush's `thinJoins`
 * @returns places for `nibs`, or the stroke's own (null when it has none) where it joins nothing
 */
export const joinNibs = (strokes, i, amount, opts = {}) => {
  const own = strokes[i]?.nibs?.length ? cleanNibs(strokes[i].nibs) : null; const a = clamp(Number(amount) || 0, 0, 1);
  if (!a || !strokes[i]) return own;
  const size = strokes[i].size; const join = thinAtJoins(strokes, 1 - a, { crossings: true, ...opts })[i];
  if (!join.length) return own;
  if (!own) return join;
  // both said as a share of the size: the hand's places and the join's, each with the other's word there
  const base = { size }; const share = (at) => nibAt(join, at, base).size / size;
  const out = own.map(o => ({ ...o, size: nibAt(own, o.at, base).size * share(o.at) }));
  join.forEach((j) => { if (!out.some(o => Math.abs(o.at - j.at) < 1e-6)) out.push({ at: j.at, size: nibAt(own, j.at, base).size * (j.size / size) }); });
  return cleanNibs(out);
};
