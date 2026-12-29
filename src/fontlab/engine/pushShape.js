// Pushing an outline with a finger, as one pushes clay (D111). What lies under the tip goes with the hand, what lies
// further off goes less, and beyond the tip nothing moves. No point is added and none is taken away: the points and
// their handles are carried along, and where the tip touches a curve between its points the handles are set so that the
// curve gives way just there. A smooth point stays smooth.
//
//   straight edges   have no handles, so a tip in the middle of one finds nothing to push. `bend`: such an edge is given
//                    two handles where it is touched, and gives way like any other (its two points stay the only ones)

const W = (d2, r2) => { if (d2 >= r2) return 0; const k = 1 - d2 / r2; return k * k; };
const same = (a, b) => a.x === b.x && a.y === b.y;
const TS = Array.from({ length: 19 }, (_, i) => (i + 1) / 20);
const BASIS = TS.map((t) => { const u = 1 - t; return [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t]; });

/** Handles of a smooth point back in one line, each as long as it was; beside a straight edge the handle goes along the edge. */
const straighten = (c) => {
  const n = c.length;
  c.forEach((p, i) => {
    if (!p.on || !p.smooth) return; const a = c[(i - 1 + n) % n]; const b = c[(i + 1) % n]; if (a.on && b.on) return;
    let dx; let dy; if (a.on) { dx = p.x - a.x; dy = p.y - a.y; } else if (b.on) { dx = b.x - p.x; dy = b.y - p.y; } else { dx = b.x - a.x; dy = b.y - a.y; }
    const l = Math.hypot(dx, dy); if (l < 1e-6) return; dx /= l; dy /= l;
    if (!a.on) { const k = Math.hypot(a.x - p.x, a.y - p.y); a.x = p.x - dx * k; a.y = p.y - dy * k; }
    if (!b.on) { const k = Math.hypot(b.x - p.x, b.y - p.y); b.x = p.x + dx * k; b.y = p.y + dy * k; }
  });
};

/** One small step of the tip from `at` by (dx, dy), on contours that may be changed. @returns whether anything moved */
const step = (contours, at, dx, dy, r, bend) => {
  const r2 = r * r; let any = false;
  contours.forEach((c, ci) => {
    let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity; c.forEach((p) => { if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x; if (p.y < y0) y0 = p.y; if (p.y > y1) y1 = p.y; });
    if (at.x < x0 - r || at.x > x1 + r || at.y < y0 - r || at.y > y1 + r || c.length < 2) return;
    if (bend) { // a straight edge that is touched between its points
      for (let i = c.length - 1; i >= 0; i--) {
        const a = c[i]; const b = c[(i + 1) % c.length]; if (!a.on || !b.on || same(a, b)) continue; const ex = b.x - a.x; const ey = b.y - a.y; const L2 = ex * ex + ey * ey; const t = Math.max(0, Math.min(1, ((at.x - a.x) * ex + (at.y - a.y) * ey) / L2));
        if (t < 0.08 || t > 0.92 || Math.abs(dx * ey - dy * ex) < 0.2 * Math.hypot(dx, dy) * Math.sqrt(L2)) continue; // (pushed along itself, an edge does not bend)
        const near = W((a.x + ex * t - at.x) ** 2 + (a.y + ey * t - at.y) ** 2, r2); if (near < 0.1 || near < 1.6 * Math.max(W((a.x - at.x) ** 2 + (a.y - at.y) ** 2, r2), W((b.x - at.x) ** 2 + (b.y - at.y) ** 2, r2))) continue;
        c.splice(i + 1, 0, { x: a.x + ex / 3, y: a.y + ey / 3, on: false, cubic: true }, { x: a.x + (ex * 2) / 3, y: a.y + (ey * 2) / 3, on: false, cubic: true }); contours[ci] = c;
      }
    }
    const n = c.length; const go = c.map((p) => { const w = W((p.x - at.x) ** 2 + (p.y - at.y) ** 2, r2); if (w) any = true; return w; }); const own = go.slice();
    c.forEach((p, i) => {
      if (p.on || c[(i - 1 + n) % n].on === false) return; const h2 = c[(i + 1) % n]; const e = c[(i + 2) % n]; if (h2.on || !e.on || !p.cubic) return; const s = c[(i - 1 + n) % n];
      const w0 = own[(i - 1 + n) % n]; const w3 = own[(i + 2) % n]; let best = null; let most = 0;
      for (const [b0, b1, b2, b3] of BASIS) { const x = b0 * s.x + b1 * p.x + b2 * h2.x + b3 * e.x; const y = b0 * s.y + b1 * p.y + b2 * h2.y + b3 * e.y; const w = W((x - at.x) ** 2 + (y - at.y) ** 2, r2); if (w > most) { most = w; best = [b1, b2, w - b0 * w0 - b3 * w3]; } }
      if (!best && !w0 && !w3) return; any = true; const lim = (v) => Math.max(-2, Math.min(2, v));
      // the place of the curve nearest to the tip goes with it; each handle does its share of that, and goes with its own point besides
      const left = best ? best[2] - best[0] * w0 - best[1] * w3 : 0; const k = best ? left / (best[0] ** 2 + best[1] ** 2) : 0;
      go[i] = lim(w0 + (best ? best[0] * k : 0)); go[(i + 1) % n] = lim(w3 + (best ? best[1] * k : 0));
    });
    let moved = false; c.forEach((p, i) => { if (!go[i]) return; moved = true; p.x += dx * go[i]; p.y += dy * go[i]; }); if (moved) straighten(c);
  });
  return any;
};

/**
 * A push under way: `to(x, y)` takes the tip to a place, in steps no longer than a fifth of its reach, and gives the outline as it is then.
 * @param o  { radius, strength: 0..1, bend }
 */
export const pusher = (contours, start, { radius = 60, strength = 1, bend = true } = {}) => {
  const now = contours.map(c => c.map(p => ({ ...p }))); let at = { x: start.x, y: start.y }; let moved = false;
  return {
    to(x, y) { const L = Math.hypot(x - at.x, y - at.y); const n = Math.max(1, Math.min(60, Math.ceil(L / (radius * 0.2)))); const dx = (x - at.x) / n; const dy = (y - at.y) / n; if (L) for (let i = 0; i < n; i++) { if (step(now, at, dx * strength, dy * strength, radius, bend)) moved = true; at = { x: at.x + dx, y: at.y + dy }; } return now; },
    moved: () => moved,
    /** The outline on whole units; a contour nothing touched is the very same one. */
    done: () => now.map((c, i) => { const was = contours[i]; if (c.length === was.length && c.every((p, k) => p.x === was[k].x && p.y === was[k].y)) return was; const out = c.map(p => ({ ...p, x: Math.round(p.x), y: Math.round(p.y) })); return out.length === was.length && out.every((p, k) => p.x === was[k].x && p.y === was[k].y) ? was : out; }),
  };
};
