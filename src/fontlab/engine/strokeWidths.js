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

// --- thicker or thinner where it is rubbed (D110) -----------------------------------------------------------

const placeOn = (l, s, d) => { let i = 1; while (i < l.length - 1 && s[i] < d) i++; const t = clamp((d - s[i - 1]) / (s[i] - s[i - 1] || 1), 0, 1); return { x: l[i - 1].x + (l[i].x - l[i - 1].x) * t, y: l[i - 1].y + (l[i].y - l[i - 1].y) * t }; };

/**
 * Which stretches of a stroke a rubbing hand went over: [[from, to], …] as shares of its length.
 * @param stroke  { line, size }
 * @param rubbed  the hand's path, [{ x, y }] (one place: a dab)
 * @param radius  how wide the rubbing tip is, as a radius in units; the stroke's own half width is added
 */
export const rubbedSpans = (stroke, rubbed, radius = 0) => {
  const l = (stroke.line || []).map(xy); const hand = (rubbed || []).map(xy); if (l.length < 2 || !hand.length) return [];
  const s = [0]; for (let i = 1; i < l.length; i++) s.push(s[i - 1] + Math.hypot(l[i].x - l[i - 1].x, l[i].y - l[i - 1].y));
  const total = s[s.length - 1]; if (!(total > 0)) return [];
  const far = radius + (stroke.size || 0) / 2; const n = Math.max(8, Math.min(240, Math.ceil(total / Math.max(1, (stroke.size || 8) / 4)))); const out = [];
  const touched = (p) => (hand.length === 1 ? Math.hypot(hand[0].x - p.x, hand[0].y - p.y) <= far : nearest(hand, p).d <= far);
  for (let k = 0; k <= n; k++) {
    if (!touched(placeOn(l, s, (total * k) / n))) continue;
    const at = k / n; const last = out[out.length - 1];
    if (last && at - last[1] <= 1.5 / n) last[1] = at; else out.push([at, at]);
  }
  // half a step to each side: the hand reached that far as well
  return out.map(([a, b]) => [clamp(a - 0.5 / n, 0, 1), clamp(b + 0.5 / n, 0, 1)]);
};

/**
 * A finished stroke made thicker or thinner along the stretch a hand rubbed over: the finger's way to
 * mend a thin join or a heavy bowl. Each pass changes the width there by `by` of what it is; beside
 * the stretch the stroke goes back to what it was over a shoulder, and what was set by hand elsewhere
 * along the stroke stays.
 * @param item    a live stroke (live.js): { line, size, nibs? }
 * @param rubbed  the hand's path over it, in the glyph's units
 * @param opts.by        +0.12 thicker, −0.12 thinner (a share of the width there, for one pass)
 * @param opts.radius    the rubbing tip's radius in units (about 12 px ÷ zoom)
 * @param opts.shoulder  how far beside the stretch the change fades, as a share of the stroke's length (default: one brush size, at least 0.03)
 * @param opts.least, opts.most  the limits, as shares of the stroke's own size (0.15 and 3)
 * @returns {{ item, spans: number[][], changed: boolean }}  the same item when the hand missed the stroke
 */
export const rubWidth = (item, rubbed, { by = 0.12, radius = 0, shoulder = null, least = 0.15, most = 3 } = {}) => {
  const spans = rubbedSpans(item, rubbed, radius); if (!spans.length || !by || !(item.size > 0)) return { item, spans, changed: false };
  const l = item.line.map(xy); const total = lengthOf(l); const base = { size: item.size };
  const sh = shoulder ?? clamp(item.size / (total || 1), 0.03, 0.25); const lim = (v) => clamp(v, item.size * least, item.size * most);
  let list = cleanNibs(item.nibs);
  spans.forEach(([from, to]) => {
    const now = list; const was = (at) => nibAt(now, at, base).size;
    // a dab: one place, with a neighbour on each side that holds what the stroke had (`addOverride`)
    if (to - from < 0.02) { const at = (from + to) / 2; list = addOverride(now, at, { size: lim(was(at) * (1 + by)) }, { reach: sh + (to - from) / 2, base }); return; }
    // a stretch: every place in it by the same share, its two ends set, and a neighbour beyond each end that holds
    const inside = (o) => o.at >= from - 1e-6 && o.at <= to + 1e-6; const beside = (o) => !inside(o) && o.at >= from - sh - 1e-6 && o.at <= to + sh + 1e-6;
    // (a width set earlier in a shoulder would stand in the way of the fade: its width goes, whatever else it says stays)
    const next = now.map(o => (o.size == null ? o : inside(o) ? { ...o, size: lim(o.size * (1 + by)) } : beside(o) ? { ...o, size: undefined } : o));
    const put = (at, size) => { const i = next.findIndex(o => Math.abs(o.at - at) < 1e-6); if (i >= 0) next[i] = { ...next[i], size }; else next.push({ at, size }); };
    put(from, lim(was(from) * (1 + by))); put(to, lim(was(to) * (1 + by)));
    if (from - sh >= 0) put(from - sh, was(from - sh)); if (to + sh <= 1) put(to + sh, was(to + sh));
    list = cleanNibs(next);
  });
  return { item: { ...item, nibs: list }, spans, changed: true };
};
