// PostScript hints for the CFF outlines of an .otf: in the Private DICT the heights that line up (blue zones, from
// autohint.js `findZones`) and the usual stroke widths, and in each letter its level strokes (hstem). Heights only, as with the
// TrueType hints: today's rasterisers leave widths as they are drawn.
//
// Only strokes that are sure are told: ink is looked for along a line through the flat edge or the turn of a curve, and both
// ends of that ink must be such an edge. Strokes that would lie over each other are left out (they would need hintmask).
// The outlines are not touched: the hints go in front of the drawing, in the same charstring.

const round = Math.round;

// ---- what the Private DICT says ---------------------------------------------

/**
 * Blue zones of the font, as PostScript wants them: pairs from low to high, apart from each other, no taller than BlueScale
 * allows. The baseline comes first in BlueValues, zones under it go to OtherBlues.
 * @param {{ flat: number, round: number, kind: 'top'|'bottom' }[]} zones  from findZones, the most wanted first
 */
export const blueZones = (zones, upm) => {
  const taken = []; const apart = 3; // (2 × BlueFuzz + 1)
  zones.forEach((z) => {
    // an overshoot reaches down at the bottom and up at the top; one the other way is none
    const [lo, hi] = z.kind === 'top' ? [z.flat, Math.max(z.flat, z.round)] : [Math.min(z.flat, z.round), z.flat];
    if (taken.some(q => lo < q.hi + apart && hi > q.lo - apart)) return;
    taken.push({ lo, hi, kind: z.kind });
  });
  const base = taken.find(z => z.kind === 'bottom' && z.hi === 0) || null;
  if (!base) return null; // (BlueValues must begin with the baseline)
  const tops = taken.filter(z => z.kind === 'top' && z.lo > 0).slice(0, 6).sort((a, b) => a.lo - b.lo);
  const lows = taken.filter(z => z.kind === 'bottom' && z.hi < base.lo).slice(0, 5).sort((a, b) => a.lo - b.lo);
  const used = [base, ...tops, ...lows]; const tallest = Math.max(1, ...used.map(z => z.hi - z.lo));
  return {
    blueValues: [base, ...tops].flatMap(z => [z.lo, z.hi]), otherBlues: lows.flatMap(z => [z.lo, z.hi]),
    // overshoots stay away below about 40 pixels per em (PostScript's own value, for 1000 units); a zone may never be a pixel tall there
    blueScale: Math.min(39.625 / upm, 0.98 / tallest), blueShift: Math.max(1, round(upm * 0.007)),
  };
};

// ---- the strokes of a letter ------------------------------------------------

/** The edges of an outline in one direction: straight level pieces, and the places where a curve turns. `v`: the height, `a`…`b`: from where to where. */
const edgesOf = (segs, upm) => {
  const out = [];
  segs.forEach((s) => { if (s.length === 2 && s[0].v === s[1].v && Math.abs(s[1].u - s[0].u) >= upm * 0.02) out.push({ v: s[0].v, a: Math.min(s[0].u, s[1].u), b: Math.max(s[0].u, s[1].u), flat: true }); });
  // a curve that arrives level at a point where the outline turns back
  segs.forEach((s, i) => {
    const n = segs[i].next; if (!n) return; const p = s[s.length - 1]; const q = s[s.length - 2]; const m = n[1];
    if (s.length === 2 || n.length === 2 || q.v !== p.v || m.v !== p.v || (p.u - q.u) * (m.u - p.u) <= 0) return;
    const before = s[0].v - p.v; const after = n[n.length - 1].v - p.v; if (before * after <= 0) return;
    out.push({ v: p.v, a: p.u, b: p.u, flat: false });
  });
  return out;
};

const at = (s, t) => { let l = s; while (l.length > 1) l = l.slice(1).map((q, i) => ({ u: l[i].u + (q.u - l[i].u) * t, v: l[i].v + (q.v - l[i].v) * t })); return l[0]; };

/** The outline as pieces (lines, and curves of three or four points), u along the strokes and v across them. */
const pieces = (contours, across) => contours.flatMap((path) => {
  const l = path.map(s => s.map(q => (across === 'y' ? { u: q.x, v: q.y } : { u: q.y, v: q.x })));
  l.forEach((s, i) => { s.next = l[(i + 1) % l.length]; }); return l;
});

/** The stretches of ink on the line u = `u`, from low to high: [[v0, v1]…] (non-zero winding). */
const inkAlong = (lines, u) => {
  const hits = [];
  for (const [p, q] of lines) { if ((p.u <= u) === (q.u <= u)) continue; hits.push([p.v + ((q.v - p.v) * (u - p.u)) / (q.u - p.u), q.u > p.u ? 1 : -1]); }
  hits.sort((x, y) => x[0] - y[0]); const out = []; let wind = 0; let from = 0;
  hits.forEach(([v, d]) => { if (!wind) from = v; wind += d; if (!wind) { const last = out[out.length - 1]; if (last && from - last[1] < 0.01) last[1] = v; else out.push([from, v]); } });
  return out;
};

/**
 * The strokes of an outline that are surely strokes.
 * @param {{x,y}[][][]} contours  each contour as pieces of 2, 3 or 4 points
 * @param {'y'|'x'} across  'y': level strokes, by their heights; 'x': upright ones
 * @returns {{ strokes: { lo, hi, long }[], edges: { v, long, top }[] }}  `edges`: flat ends of ink that is no thin stroke, `top` or bottom
 */
export const strokesOf = (contours, upm, across = 'y') => {
  const segs = pieces(contours, across); const edges = edgesOf(segs, upm); if (!edges.length) return { strokes: [], edges: [] };
  const lines = segs.flatMap(s => (s.length === 2 ? [s] : Array.from({ length: 12 }, (_, i) => [at(s, i / 12), at(s, (i + 1) / 12)])));
  const near = upm * 0.002; const strokes = new Map(); const ends = new Map();
  /** The edge whose height the end of a stretch of ink is, if it is one: over the line u or close beside it (the two turns of a slanting o stand a little apart). */
  const edgeAt = (v, u) => { let best = null; edges.forEach((e) => { const d = Math.abs(e.v - v); const beside = upm * (e.flat ? 0.03 : 0.06); if (d <= (e.flat ? near : upm * 0.008) && u >= e.a - beside && u <= e.b + beside && (!best || d < best.d)) best = { e, d }; }); return best?.e || null; };
  edges.forEach((e) => {
    const u = (e.a + e.b) / 2 + 0.013; const run = inkAlong(lines, u).find(([a, b]) => Math.abs(a - e.v) <= near || Math.abs(b - e.v) <= near); if (!run) return;
    const [lo, hi] = [edgeAt(run[0], u), edgeAt(run[1], u)]; const thick = run[1] - run[0]; const isTop = Math.abs(run[1] - e.v) <= near;
    if (lo && hi && hi.v - lo.v >= upm * 0.015 && thick <= upm * 0.2) {
      const long = Math.max(upm * 0.02, Math.min(lo.b, hi.b) - Math.max(lo.a, hi.a)); const key = `${lo.v} ${hi.v}`; const had = strokes.get(key);
      if (!had || had.long < long) strokes.set(key, { lo: lo.v, hi: hi.v, long });
    } else if (thick > upm * 0.2) { const key = `${e.v} ${isTop}`; ends.set(key, { v: e.v, top: isTop, long: (ends.get(key)?.long || 0) + e.b - e.a }); }
  });
  return { strokes: [...strokes.values()], edges: [...ends.values()] };
};

/**
 * The hstem hints of a letter: [from, width] from low to high, none over another. The flat end of an upright on a blue zone is told
 * with the widths -20 (a top) and -21 (a bottom), which PostScript keeps for that.
 */
export const stemHints = (contours, upm, blues) => {
  const { strokes, edges } = strokesOf(contours, upm); const pairs = []; const b = blues ? [...blues.otherBlues, ...blues.blueValues] : []; for (let i = 0; i < b.length; i += 2) pairs.push([b[i], b[i + 1], i < (blues.otherBlues.length + 2)]);
  const zoned = (v, top) => pairs.some(([lo, hi, low]) => low === !top && v >= lo - 1 && v <= hi + 1);
  const all = [
    ...strokes.map(s => ({ lo: s.lo, hi: s.hi, hint: [s.lo, s.hi - s.lo], rank: (zoned(s.hi, true) || zoned(s.lo, false) ? 2 * upm : 0) + s.long })),
    ...edges.filter(e => zoned(e.v, e.top)).map(e => ({ lo: e.v, hi: e.v, hint: e.top ? [e.v, -20] : [e.v + 21, -21], rank: upm + e.long })),
  ].sort((x, y) => y.rank - x.rank || x.lo - y.lo);
  const kept = []; const gap = Math.max(2, upm * 0.01);
  all.forEach((s) => { if (kept.length < 16 && !kept.some(k => s.lo < k.hi + gap && s.hi > k.lo - gap)) kept.push(s); });
  return kept.sort((x, y) => x.lo - y.lo).map(s => s.hint);
};

/** The width most strokes have, or null: the middle one of the letters asked. */
export const usualWidth = (letters, upm, across) => {
  const found = letters.flatMap(c => strokesOf(c, upm, across).strokes.filter(s => s.long >= upm * 0.05).map(s => s.hi - s.lo)).sort((a, b) => a - b);
  return found.length ? found[Math.floor(found.length / 2)] : null;
};

// ---- writing them into a CFF table ------------------------------------------

const int = (v) => (v >= -107 && v <= 107 ? [v + 139] : v >= 108 && v <= 1131 ? [((v - 108) >> 8) + 247, (v - 108) & 255] : v <= -108 && v >= -1131 ? [((-v - 108) >> 8) + 251, (-v - 108) & 255] : [28, (v >> 8) & 255, v & 255]);
const long = (v) => [29, (v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255];
/** A real number in a DICT: nibbles, two to a byte, closed with f. */
const real = (v) => { const s = `${[...v.toFixed(6).replace(/0+$/, '').replace(/^0/, '')].map(c => (c === '.' ? 'a' : c === '-' ? 'e' : c)).join('')}f`; const t = s.length % 2 ? `${s}f` : s; return [30, ...t.match(/../g).map(x => parseInt(x, 16))]; };
const deltas = (list) => list.flatMap((v, i) => int(v - (i ? list[i - 1] : 0)));

const privateDict = ({ blues, stdHW, stdVW }) => [
  ...(blues ? [...deltas(blues.blueValues), 6, ...(blues.otherBlues.length ? [...deltas(blues.otherBlues), 7] : []), ...real(blues.blueScale), 12, 9, ...int(blues.blueShift), 12, 10] : []),
  ...(stdHW ? [...int(stdHW), 10] : []), ...(stdVW ? [...int(stdVW), 11] : []),
];

const readIndex = (b, at0) => {
  const count = b[at0] * 256 + b[at0 + 1]; if (!count) return { items: [], end: at0 + 2 };
  const size = b[at0 + 2]; const off = (i) => { let v = 0; for (let k = 0; k < size; k++) v = v * 256 + b[at0 + 3 + i * size + k]; return v; };
  const base = at0 + 2 + (count + 1) * size; return { items: Array.from({ length: count }, (_, i) => b.subarray(base + off(i), base + off(i + 1))), end: base + off(count) };
};
const writeIndex = (items) => {
  const total = items.reduce((n, x) => n + x.length, 1); const size = total < 256 ? 1 : total < 65536 ? 2 : total < 16777216 ? 3 : 4;
  const out = new Uint8Array(3 + (items.length + 1) * size + total - 1); out[0] = items.length >> 8; out[1] = items.length & 255; out[2] = size;
  let v = 1; let to = 3 + (items.length + 1) * size; const put = (i) => { for (let k = 0; k < size; k++) out[3 + i * size + k] = Math.floor(v / 256 ** (size - 1 - k)) & 255; };
  items.forEach((x, i) => { put(i); out.set(x, to); to += x.length; v += x.length; }); put(items.length); return out;
};
/** How many bytes the number at `i` takes, in a DICT or a charstring. */
const numberLength = (b, i) => { const c = b[i]; if (c === 28) return 3; if (c === 29) return 5; if (c === 30) { let k = i + 1; while ((b[k] & 15) !== 15 && (b[k] >> 4) !== 15) k++; return k - i + 1; } return c === 255 ? 5 : c >= 247 ? 2 : 1; };
/** The operators of a DICT: [{ op, bytes }] with the bytes of their numbers. */
const readDict = (b) => { const out = []; let from = 0; let i = 0; while (i < b.length) { if (b[i] >= 28 && b[i] !== 31) { i += numberLength(b, i); continue; } const op = b[i] === 12 ? 1200 + b[i + 1] : b[i]; out.push({ op, bytes: [...b.subarray(from, i)] }); i += op >= 1200 ? 2 : 1; from = i; } return out; };
const value = (n) => { const c = n[0]; if (c === 28) return ((n[1] << 24) >> 16) | n[2]; if (c === 29) return (n[1] << 24) | (n[2] << 16) | (n[3] << 8) | n[4]; return c >= 251 ? -(c - 251) * 256 - n[1] - 108 : c >= 247 ? (c - 247) * 256 + n[1] + 108 : c - 139; };

/**
 * The same CFF table with hints. `cff` is as otf.js writes it (opentype.js: one Private DICT without subroutines or widths of
 * its own, every charstring beginning with its width).
 * @param {Uint8Array} cff
 * @param {[number, number][][]} stems  for each glyph
 * @param {{ blues, stdHW, stdVW }} font
 */
export const withHints = (cff, stems, font) => {
  const names = readIndex(cff, cff[2]); const tops = readIndex(cff, names.end); const strings = readIndex(cff, tops.end); const subrs = readIndex(cff, strings.end);
  const dict = readDict(tops.items[0]); const num = (op) => { const d = dict.find(x => x.op === op); return d ? value(d.bytes) : 0; };
  const [charset, chars] = [num(15), num(17)]; const glyphs = readIndex(cff, chars);
  if (!charset || !chars || charset >= chars || glyphs.items.length !== stems.length) throw new Error('The PostScript outlines could not be hinted.');
  const drawn = writeIndex(glyphs.items.map((b, i) => {
    if (!stems[i].length) return b; const w = numberLength(b, 0); let last = 0;
    const args = stems[i].flatMap(([from, width]) => { const l = [...int(from - last), ...int(width)]; last = from + width; return l; });
    const out = new Uint8Array(b.length + args.length + 1); out.set(b.subarray(0, w)); out.set(args, w); out[w + args.length] = 1; out.set(b.subarray(w), w + args.length + 1); return out;
  }));
  const priv = privateDict(font); const front = cff.subarray(0, names.end); const middle = cff.subarray(tops.end, subrs.end); const sets = cff.subarray(charset, chars);
  // the places are written in five bytes each, so that the dictionary is as long whatever they are
  const top = (a, b, c) => writeIndex([Uint8Array.from(dict.flatMap(({ op, bytes }) => [...(op === 15 ? long(a) : op === 17 ? long(b) : op === 18 ? [...long(priv.length), ...long(c)] : bytes), ...(op >= 1200 ? [12, op - 1200] : [op])]))]);
  const start = front.length + top(0, 0, 0).length + middle.length; const parts = [front, top(start, start + sets.length, start + sets.length + drawn.length), middle, sets, drawn, Uint8Array.from(priv)];
  const out = new Uint8Array(parts.reduce((n, x) => n + x.length, 0)); let to = 0; parts.forEach((x) => { out.set(x, to); to += x.length; }); return out;
};
