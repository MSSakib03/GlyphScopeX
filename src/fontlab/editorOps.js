// Point editing on contours: moving, inserting, deleting, closing pen paths.
// A point key is "contour:index".

export const keyOf = (ci, pi) => `${ci}:${pi}`;
export const parseKey = (k) => k.split(':').map(Number);
const lerp = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

/** Points that move along with the selection: off-curve handles of selected on-curve points. */
export const movingSet = (contours, sel) => {
  const out = new Set(sel);
  sel.forEach(k => {
    const [ci, pi] = parseKey(k);
    const c = contours[ci];
    if (!c || !c[pi]?.on) return;
    const n = c.length;
    [-1, 1].forEach(d => { const j = (pi + d + n) % n; if (!c[j].on) out.add(keyOf(ci, j)); });
  });
  return out;
};

export const movePoints = (contours, keys, dx, dy) => contours.map((c, ci) => c.map((p, pi) => (keys.has(keyOf(ci, pi)) ? { ...p, x: Math.round(p.x + dx), y: Math.round(p.y + dy) } : p)));

/** Quadratic runs with implied on-curve points get them as real points (so a split keeps the shape). */
export const explicitImplied = (c) => {
  const out = [];
  const n = c.length;
  c.forEach((p, i) => {
    out.push(p);
    const q = c[(i + 1) % n];
    if (!p.on && !q.on && !p.cubic && !q.cubic) out.push({ x: Math.round((p.x + q.x) / 2), y: Math.round((p.y + q.y) / 2), on: true });
  });
  return out;
};

/** Segments of a contour: { from, to, kind: 'line'|'quad'|'cubic', pts: [indices] } (implied points made explicit first). */
export const segmentsOf = (c) => {
  const segs = [];
  const n = c.length;
  const start = c.findIndex(p => p.on);
  if (start < 0) return segs;
  for (let k = 0; k < n;) {
    const i = (start + k) % n;
    const j1 = (i + 1) % n;
    if (c[j1].on) { segs.push({ kind: 'line', pts: [i, j1] }); k += 1; continue; }
    if (c[j1].cubic) { const j2 = (i + 2) % n; const j3 = (i + 3) % n; segs.push({ kind: 'cubic', pts: [i, j1, j2, j3] }); k += 3; continue; }
    const j2 = (i + 2) % n; segs.push({ kind: 'quad', pts: [i, j1, j2] }); k += 2;
  }
  return segs;
};

export const pointOnSegment = (c, seg, t) => {
  const P = seg.pts.map(i => c[i]);
  if (seg.kind === 'line') return lerp(P[0], P[1], t);
  if (seg.kind === 'quad') return lerp(lerp(P[0], P[1], t), lerp(P[1], P[2], t), t);
  const a = lerp(P[0], P[1], t); const b = lerp(P[1], P[2], t); const d = lerp(P[2], P[3], t);
  return lerp(lerp(a, b, t), lerp(b, d, t), t);
};

/** The segment nearest a point, as { ci, seg, t, dist } (contours with implied points made explicit). */
export const nearestSegment = (contours, x, y) => {
  let best = null;
  contours.forEach((raw, ci) => {
    const c = explicitImplied(raw);
    segmentsOf(c).forEach(seg => {
      for (let s = 0; s <= 40; s++) {
        const t = s / 40;
        const q = pointOnSegment(c, seg, t);
        const d = Math.hypot(q.x - x, q.y - y);
        if (!best || d < best.dist) best = { ci, seg, t, dist: d };
      }
    });
  });
  return best;
};

/** Split the segment at t, adding an on-curve point; the shape stays the same. */
export const insertPoint = (contours, ci, seg, t) => {
  const c = explicitImplied(contours[ci]);
  const P = seg.pts.map(i => c[i]);
  let insert; let replace;
  if (seg.kind === 'line') { insert = [{ ...lerp(P[0], P[1], t), on: true }]; replace = []; }
  else if (seg.kind === 'quad') {
    const c0 = lerp(P[0], P[1], t); const c1 = lerp(P[1], P[2], t); const m = lerp(c0, c1, t);
    insert = [{ ...c0, on: false }, { ...m, on: true }, { ...c1, on: false }]; replace = [seg.pts[1]];
  } else {
    const a = lerp(P[0], P[1], t); const b = lerp(P[1], P[2], t); const d = lerp(P[2], P[3], t);
    const ab = lerp(a, b, t); const bd = lerp(b, d, t); const m = lerp(ab, bd, t);
    insert = [{ ...a, on: false, cubic: true }, { ...ab, on: false, cubic: true }, { ...m, on: true }, { ...bd, on: false, cubic: true }, { ...d, on: false, cubic: true }];
    replace = [seg.pts[1], seg.pts[2]];
  }
  const round = (p) => ({ ...p, x: Math.round(p.x), y: Math.round(p.y) });
  const out = [];
  let onAt = -1;
  const after = seg.pts[0];
  c.forEach((p, i) => {
    if (replace.includes(i)) return;
    out.push(p);
    if (i === after) insert.forEach(q => { if (q.on) onAt = out.length; out.push(round(q)); });
  });
  const next = contours.slice(); next[ci] = out;
  return { contours: next, key: keyOf(ci, onAt) };
};

/** Delete points. On-curve points take their cubic handles along; contours left with fewer than 2 points go. */
export const deletePoints = (contours, sel) => {
  const out = [];
  contours.forEach((c, ci) => {
    const gone = new Set();
    const n = c.length;
    c.forEach((p, pi) => {
      if (!sel.has(keyOf(ci, pi))) return;
      gone.add(pi);
      if (p.on) {
        const a = (pi - 1 + n) % n; const b = (pi + 1) % n;
        // between two cubic segments: drop the handles next to the point so one cubic remains
        if (c[a].cubic && c[b].cubic) { gone.add(a); gone.add(b); }
      }
    });
    let kept = c.filter((_, pi) => !gone.has(pi));
    // a lone cubic handle becomes a quadratic control point
    kept = kept.map((p, i) => {
      if (!p.cubic) return p;
      const prev = kept[(i - 1 + kept.length) % kept.length]; const next = kept[(i + 1) % kept.length];
      return prev.cubic || next.cubic ? p : { ...p, cubic: undefined };
    });
    if (kept.filter(p => p.on).length >= 2 || (kept.length >= 3)) out.push(kept);
  });
  return out;
};

export const allKeys = (contours) => new Set(contours.flatMap((c, ci) => c.map((_, pi) => keyOf(ci, pi))));
