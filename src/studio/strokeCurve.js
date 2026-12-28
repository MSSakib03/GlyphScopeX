// The line of a live stroke as a curve with handles: at the dot in hand two handles stand, as at a smooth
// point of an outline. The line itself is what the hand drew, a row of places; a handle is read off it, and
// only when it is pulled is the stretch to the next dot laid anew as one curve, which gets no dots of its own (`curled`, live.js).

const one = (v) => Math.round(v * 10) / 10;
const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const cubic = (p, t) => { const u = 1 - t; return [0, 1].map(k => u * u * u * p[0][k] + 3 * u * u * t * p[1][k] + 3 * u * t * t * p[2][k] + t * t * t * p[3][k]); };
const shares = (l) => { const s = [0]; for (let i = 1; i < l.length; i++) s.push(s[i - 1] + far(l[i], l[i - 1])); const all = s[s.length - 1] || 1; return s.map(v => v / all); };

/** The one curve nearest to a row of places, through its two ends: [end, handle, handle, end]. */
export const curveOf = (l) => {
  const a = l[0]; const b = l[l.length - 1]; const third = (k) => [a[0] + ((b[0] - a[0]) * k) / 3, a[1] + ((b[1] - a[1]) * k) / 3];
  const plain = [[a[0], a[1]], third(1), third(2), [b[0], b[1]]]; if (l.length < 4) return plain;
  // least squares for the two handles, the places taken by their share of the length; then each place is set to where the
  // curve comes nearest to it, and again: so a handle that was just let go is read where the hand left it
  const fit = (ts) => {
    let c11 = 0; let c12 = 0; let c22 = 0; const r1 = [0, 0]; const r2 = [0, 0];
    ts.forEach((t, i) => {
      const u = 1 - t; const w1 = 3 * u * u * t; const w2 = 3 * u * t * t; c11 += w1 * w1; c12 += w1 * w2; c22 += w2 * w2;
      [0, 1].forEach((k) => { const rest = l[i][k] - u * u * u * a[k] - t * t * t * b[k]; r1[k] += w1 * rest; r2[k] += w2 * rest; });
    });
    const det = c11 * c22 - c12 * c12; if (Math.abs(det) < 1e-9) return null;
    return [plain[0], [0, 1].map(k => (r1[k] * c22 - r2[k] * c12) / det), [0, 1].map(k => (r2[k] * c11 - r1[k] * c12) / det), plain[3]];
  };
  let ts = shares(l); let got = fit(ts); if (!got) return plain;
  for (let n = 0; n < 24; n++) {
    const p = got; ts = ts.map((t, i) => {
      if (!i || i === l.length - 1) return t; const u = 1 - t; const at = cubic(p, t);
      const d1 = [0, 1].map(k => 3 * (u * u * (p[1][k] - p[0][k]) + 2 * u * t * (p[2][k] - p[1][k]) + t * t * (p[3][k] - p[2][k]))); const d2 = [0, 1].map(k => 6 * (u * (p[2][k] - 2 * p[1][k] + p[0][k]) + t * (p[3][k] - 2 * p[2][k] + p[1][k])));
      const g = [at[0] - l[i][0], at[1] - l[i][1]]; const den = d1[0] ** 2 + d1[1] ** 2 + g[0] * d2[0] + g[1] * d2[1]; return Math.abs(den) < 1e-9 ? t : Math.max(0, Math.min(1, t - (g[0] * d1[0] + g[1] * d1[1]) / den));
    });
    const next = fit(ts); if (!next) break; const moved = Math.max(far(next[1], got[1]), far(next[2], got[2])); got = next; if (moved < 0.2) break;
  }
  return got;
};

/** The stretch between two places of the line as a curve again, with what the pen said there; at least 17 places, so that it can bend. */
const laid = (l, curve) => {
  const n = Math.max(17, l.length); const at = shares(l); let j = 0;
  return Array.from({ length: n }, (_, i) => {
    if (!i) return l[0]; if (i === n - 1) return l[l.length - 1];
    const t = i / (n - 1); while (j < l.length - 2 && at[j + 1] < t) j++;
    const k = at[j + 1] > at[j] ? (t - at[j]) / (at[j + 1] - at[j]) : 0; const [x, y] = cubic(curve, t);
    return [one(x), one(y), ...[2, 3, 4].map(q => (l[j][q] == null || l[j + 1][q] == null ? null : l[j][q] + (l[j + 1][q] - l[j][q]) * k))];
  });
};

/** The handles of dot `k`: [{ side: −1 | 1, x, y }], one at an end of the line, none where the next dot is too near to bend anything. */
export const curlHandles = (item, knots, k) => [-1, 1].flatMap((side) => {
  const a = knots[k]?.i; const b = knots[k + side]?.i; if (a === undefined || b === undefined || far(item.line[a], item.line[b]) < 4) return [];
  const span = item.line.slice(Math.min(a, b), Math.max(a, b) + 1); const c = curveOf(side > 0 ? span : [...span].reverse()); return [{ side, x: c[1][0], y: c[1][1] }];
});

/**
 * A handle pulled to (x, y). At a dot the line runs smoothly through, the other handle stays in one line with it, unless
 * `corner`. @returns {{ item: object, i: number }} the stroke, and where the dot is in its line now
 */
export const pullCurl = (item, knots, k, side, x, y, { corner = false } = {}) => {
  const at = knots[k].i; const here = item.line[at]; const both = curlHandles(item, knots, k); const own = both.find(h => h.side === side); if (!own) return { item, i: at };
  const other = both.find(h => h.side !== side); const pull = { [side]: [x, y] };
  if (other && !corner && !here[5]) {
    const o = [other.x - here[0], other.y - here[1]]; const w = [own.x - here[0], own.y - here[1]]; const lo = Math.hypot(...o); const lw = Math.hypot(...w); const to = [x - here[0], y - here[1]]; const lt = Math.hypot(...to);
    // (within 35° of one line the dot counts as smooth: a hand's line never runs through quite straight)
    if (lo > 0 && lw > 0 && lt > 0 && (o[0] * w[0] + o[1] * w[1]) / (lo * lw) < -0.82) pull[-side] = [here[0] - (to[0] / lt) * lo, here[1] - (to[1] / lt) * lo];
  }
  let line = item.line; let bends = item.bends || []; let curled = item.curled || []; let i = at;
  // the later stretch first: the places of the earlier one keep their numbers
  [1, -1].forEach((d) => {
    if (!pull[d]) return; const lo = d > 0 ? at : knots[k - 1].i; const hi = d > 0 ? knots[k + 1].i : at; const span = line.slice(lo, hi + 1);
    const c = curveOf(span); const curve = d > 0 ? [c[0], pull[d], c[2], c[3]] : [c[0], c[1], pull[d], c[3]]; const next = laid(span, curve); const more = next.length - span.length;
    line = [...line.slice(0, lo), ...next, ...line.slice(hi + 1)]; bends = bends.filter(q => q <= lo || q >= hi).map(q => (q >= hi ? q + more : q)); if (d < 0) i += more;
    curled = [...curled.filter(([a, z]) => z <= lo || a >= hi).map(q => q.map(m => (m >= hi ? m + more : m))), [lo, hi + more]];
  });
  // the dots at both ends of what was laid stay dots, wherever the new curve would have them
  const ends = [k - 1, k, k + 1].flatMap((q) => { if (!knots[q]) return []; const p = item.line[knots[q].i]; const n = line.findIndex((z, m) => z[0] === p[0] && z[1] === p[1] && (q !== k || m === i)); return n >= 0 ? [n] : []; });
  return { item: { ...item, raw: undefined, line, curled, bends: [...new Set([...bends, ...ends])].sort((a, b) => a - b) }, i };
};
