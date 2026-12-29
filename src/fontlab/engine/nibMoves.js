// What a nib does along a stroke: its `moves`.
//
// A move is one behaviour, as plain data: a source is read along the stroke, put through a response
// curve, evened out over a distance, and sent to a target.
//   from   'pressure' (0–1), 'tilt' and 'twist' (degrees: where the stylus leans, how its barrel is
//          turned), 'speed' (the pace as a share of the stroke's usual pace), 'direction' (0 straight
//          up, 0.5 level, 1 straight down), 'done' and 'left' (distance done and distance left, in
//          brush sizes), 'part' (0–1, the share of the stroke that is done)
//   curve  { x0, x1, y0, y1, ease: 'line' | 'smooth' | 'sine' | 'power', exp } or points [[x, y], …];
//          outside its ends it stays at the end values
//   damp   the answer is evened out over this many brush sizes (pressure: 0.75, so a noisy pen
//          makes no lumps)
//   to     'size' and 'thinness' (the answer multiplies; several moves on one target multiply),
//          'angle' (the answer is added, in degrees; with `set` it takes the place of the nib's angle)
//   gate   for pressure: how much only strokes going down count (a pointed pen: 1)
//   synth  for pressure: when the device gives none, it is made from direction and speed
//
// Angles as in nib.js: anticlockwise from the baseline, y up.

const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;
const num = (v, lo, hi, d) => { const n = Number(v); return Number.isFinite(n) ? clamp(n, lo, hi) : d; };
const smooth = (t) => t * t * (3 - 2 * t);

export const MOVE_SOURCES = ['pressure', 'tilt', 'twist', 'speed', 'direction', 'done', 'left', 'part'];
export const MOVE_TARGETS = ['size', 'thinness', 'angle'];
const EASES = ['line', 'smooth', 'sine', 'power'];
const DAMP = { pressure: 0.75, speed: 0.75, tilt: 0.5, twist: 0.5 };

const cleanCurve = (c) => {
  if (Array.isArray(c)) { const pts = c.filter(p => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1])).map(p => [p[0], p[1]]).sort((a, b) => a[0] - b[0]).slice(0, 12); return pts.length ? pts : { x0: 0, x1: 1, y0: 0, y1: 1, ease: 'line' }; }
  const g = c && typeof c === 'object' ? c : {};
  const out = { x0: num(g.x0, -1e4, 1e4, 0), x1: num(g.x1, -1e4, 1e4, 1), y0: num(g.y0, -1e4, 1e4, 0), y1: num(g.y1, -1e4, 1e4, 1), ease: EASES.includes(g.ease) ? g.ease : 'line' };
  if (out.ease === 'power') out.exp = num(g.exp, 0.05, 20, 1);
  return out;
};
/** A move with every part present and in range, or null when it says nothing. */
export const cleanMove = (m) => {
  if (!m || !MOVE_SOURCES.includes(m.from) || !MOVE_TARGETS.includes(m.to)) return null;
  const out = { from: m.from, to: m.to, curve: cleanCurve(m.curve), damp: num(m.damp, 0, 8, DAMP[m.from] || 0) };
  if (m.from === 'pressure') { if (m.gate) out.gate = num(m.gate, 0, 1, 0); if (m.synth) out.synth = true; }
  if (m.to === 'angle' && m.set) out.set = true;
  return out;
};
export const cleanMoves = (list) => (Array.isArray(list) ? list.map(cleanMove).filter(Boolean).slice(0, 12) : []);

/** The answer of a response curve at x. */
export const curveAt = (c, x) => {
  if (Array.isArray(c)) {
    if (x <= c[0][0]) return c[0][1]; const z = c[c.length - 1]; if (x >= z[0]) return z[1];
    let k = 0; while (c[k + 1][0] < x) k++;
    const d = c[k + 1][0] - c[k][0]; return d > 0 ? lerp(c[k][1], c[k + 1][1], (x - c[k][0]) / d) : c[k + 1][1];
  }
  const d = c.x1 - c.x0; const t = d ? clamp((x - c.x0) / d) : x >= c.x1 ? 1 : 0;
  const e = c.ease === 'smooth' ? smooth(t) : c.ease === 'sine' ? Math.sin((t * Math.PI) / 2) : c.ease === 'power' ? t ** (c.exp || 1) : t;
  return lerp(c.y0, c.y1, e);
};

/** Values given at the points of a hand's line, read at shares of its length; evened over a few neighbours. */
const readAlong = (raw, pick) => {
  const s = [0]; for (let i = 1; i < raw.length; i++) s.push(s[i - 1] + Math.hypot(raw[i].x - raw[i - 1].x, raw[i].y - raw[i - 1].y));
  const total = s[s.length - 1] || 1; const v = raw.map(pick);
  const even = v.map((_, i) => { let sum = 0; let n = 0; for (let j = Math.max(0, i - 3); j <= Math.min(v.length - 1, i + 3); j++) { const w = 4 - Math.abs(i - j); sum += v[j] * w; n += w; } return sum / n; });
  let k = 0;
  return (share) => { const at = share * total; if (at < s[k]) k = 0; while (k < s.length - 2 && s[k + 1] < at) k++; const d = s[k + 1] - s[k]; return raw.length < 2 ? even[0] : lerp(even[k], even[k + 1], d > 0 ? clamp((at - s[k]) / d) : 0); };
};

/** A series along the stroke evened out with a window `reach` units to each side; nearer an end the window is smaller, so ends stay as they are. */
export const damped = (v, at, reach) => {
  const n = v.length; if (reach <= 0 || n < 3) return v; const total = at[n - 1]; const out = new Float64Array(n); let lo = 0;
  for (let i = 0; i < n; i++) {
    const w = Math.min(reach, at[i], total - at[i]); if (w < 1e-6) { out[i] = v[i]; continue; }
    while (at[i] - at[lo] > w) lo++;
    let sum = 0; let m = 0;
    for (let j = lo; j < n && at[j] - at[i] <= w; j++) { const k = 1 - Math.abs(at[j] - at[i]) / (w * 1.001); sum += v[j] * k; m += k; }
    out[i] = sum / m;
  }
  return out;
};
/** The lowest value within `reach` units to each side. */
const lowest = (v, at, reach) => {
  const n = v.length; const out = new Float64Array(n); let lo = 0;
  for (let i = 0; i < n; i++) { while (at[i] - at[lo] > reach) lo++; let m = v[i]; for (let j = lo; j < n && at[j] - at[i] <= reach; j++) if (v[j] < m) m = v[j]; out[i] = m; }
  return out;
};

/** How much a stroke going this way counts as a downstroke: none going up or level, all from about 50° down. */
export const downGate = (ty) => smooth(clamp((-ty - 0.05) / 0.75));

/** How quick a hand was at each of its places, in units a ms; null for a line without times. */
const pacesOf = (raw) => (raw.length > 3 && raw[raw.length - 1].t > raw[0].t ? raw.map((q, i) => { const o = raw[Math.max(0, i - 1)]; const p = raw[Math.max(1, i)]; const dt = i ? q.t - o.t : p.t - q.t; return Math.hypot((i ? q : p).x - (i ? o : q).x, (i ? q : p).y - (i ? o : q).y) / Math.max(1, dt); }) : null);
const middle = (v) => (v && [...v].sort((x, y) => x - y)[Math.floor(v.length / 2)]) || 0;
/** The usual pace of a hand along a whole line, which its quick and slow parts are measured by (0: not known). A piece of a longer line says on its first place (`pace`) what that was along all of it. */
export const usualPace = (raw) => raw?.[0]?.pace || middle(pacesOf(raw));
/**
 * The moves of a brush read along a stroke.
 * @param moves  clean moves
 * @param st  places along the centre line: { s (units from the start), tx, ty (unit direction) }
 * @param raw  the hand's line with what the stylus said: { x, y, p, t, turn, twist }
 * @param usual  the usual pace of the hand (`usualPace`), where `raw` is only a piece of its line
 * @returns { scale, thin (both multiply), turn (degrees to add), set (degrees, or null where none) } per place
 */
export const movesAlong = (moves, size, st, raw = [], usual = 0) => {
  const n = st.length; const total = st[n - 1].s || 1; const at = Float64Array.from(st, q => q.s);
  const scale = new Float64Array(n).fill(1); const thin = new Float64Array(n).fill(1); const turn = new Float64Array(n); let set = null;
  const has = (k) => raw.some(q => q[k] != null);
  let pace = null;
  const paceAt = () => {
    if (pace !== null) return pace;
    pace = false; const v = pacesOf(raw);
    if (v) { const by = usual || usualPace(raw) || 1; const m = new Map(raw.map((q, i) => [q, v[i] / by])); pace = readAlong(raw, q => m.get(q)); }
    return pace;
  };
  // an edge is the same after half a turn: no jumps from 179° to −179°
  const leanAt = (k) => { let near = null; const m = new Map(raw.map((q) => { let v = q[k] ?? near ?? 0; if (near !== null) v += Math.round((near - v) / 180) * 180; near = v; return [q, v]; })); return readAlong(raw, q => m.get(q)); };
  moves.forEach((mv) => {
    let x = null;
    if (mv.from === 'pressure') {
      const felt = has('p'); if (!felt && !mv.synth) return;
      const gate = mv.gate || (felt ? 0 : 1);
      const read = felt ? readAlong(raw, q => q.p ?? 0.5) : null; const quick = !felt && paceAt();
      const down = gate ? lowest(Float64Array.from(st, q => downGate(q.ty)), at, size * 0.5) : null; // pressed after a top turn is over, let go before a bottom turn begins
      x = st.map((q, i) => (read ? read(q.s / total) : quick ? clamp(1.15 - 0.3 * quick(q.s / total), 0.6, 1) : 1) * (down ? 1 - gate + gate * down[i] : 1));
    } else if (mv.from === 'tilt' || mv.from === 'twist') {
      const k = mv.from === 'tilt' ? 'turn' : 'twist'; if (!has(k)) return; const read = leanAt(k); x = st.map(q => read(q.s / total));
    } else if (mv.from === 'speed') { const read = paceAt(); if (!read) return; x = st.map(q => read(q.s / total)); }
    else if (mv.from === 'direction') x = st.map(q => (1 - q.ty) / 2);
    else if (mv.from === 'done') x = st.map(q => q.s / size);
    else if (mv.from === 'left') x = st.map(q => (total - q.s) / size);
    else x = st.map(q => q.s / total);
    if (mv.to === 'angle' && mv.set) { const v = damped(Float64Array.from(x), at, mv.damp * size); set = set ? set.map((o, i) => o + v[i]) : Array.from(v); return; }
    const y = damped(Float64Array.from(x, v => curveAt(mv.curve, v)), at, mv.damp * size);
    if (mv.to === 'size') for (let i = 0; i < n; i++) scale[i] *= Math.max(0, y[i]);
    else if (mv.to === 'thinness') for (let i = 0; i < n; i++) thin[i] *= Math.max(0, y[i]);
    else for (let i = 0; i < n; i++) turn[i] += y[i];
  });
  return { scale, thin, turn, set };
};

/**
 * The ends of a brush that are a matter of size along the stroke, as moves: taper and point
 * and hook (thin to a tip over `length` brush sizes), blob (swells near the end), flare (widens to the end).
 * Short strokes get shorter ends: `squeeze` (0–1) is what the lengths are multiplied by.
 */
export const endMoves = (ends, squeeze = 1, damp = 0) => {
  const out = [];
  [['entry', 'done'], ['exit', 'left']].forEach(([key, from]) => {
    const e = ends[key]; const L = Math.max(0.01, (e.length || 0) * squeeze);
    if (['taper', 'point', 'hook'].includes(e.kind) && e.length * squeeze > 0) out.push({ from, to: 'size', curve: { x0: 0, x1: L, y0: e.tip ?? 0.05, y1: 1, ease: 'sine' }, damp });
    else if (e.kind === 'blob') { const k = (e.size || 1.5) - 1; out.push({ from, to: 'size', curve: [[0, 1 + k * 0.55], [L * 0.3, 1 + k], [L * 0.62, 1 + k * 0.5], [L, 1]], damp: Math.max(damp, L * 0.22) }); }
    else if (e.kind === 'flare') out.push({ from, to: 'size', curve: { x0: 0, x1: L, y0: e.size || 1.5, y1: 1, ease: 'smooth' }, damp });
  });
  return out;
};
/** How long the ends that change the size are, in brush sizes (entry + exit). */
export const endLengths = (ends) => ['entry', 'exit'].reduce((s, k) => s + (['taper', 'point', 'hook', 'blob', 'flare'].includes(ends[k].kind) ? ends[k].length || 0 : 0), 0);
