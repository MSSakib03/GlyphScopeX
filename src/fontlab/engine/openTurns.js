// Tight turns that stay open. Where a line turns more tightly than half the nib is wide, the ink of the two sides meets and
// the inside of the turn closes: the eye of an e fills, a loop becomes a blot. A hand that knows its pen eases off there.
// This does the same: along such a turn the nib gets as much thinner as leaves a small round room inside (`nibs`, as
// strokeWidths.js keeps them). A corner is no turn: there the two strokes meet on purpose, and nothing is changed.
// The same for round tops and feet: a bow looks heavier where it runs level than a stem of the same thickness, so there the
// stroke is a little narrower (`thinTops`, a share: 0.1 for a tenth). A level bar is no bow and keeps its thickness.

import { cleanNibs, nibAt } from './strokeWidths';
import { isNewBrush, readBrush } from './brushes';
import { nibThickness } from './nib';

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** Places at even steps along a line [[x, y, …], …], with the way along each. */
const evenly = (line, step) => {
  const pts = line.map(([x, y]) => ({ x, y })); const s = [0]; for (let i = 1; i < pts.length; i++) s.push(s[i - 1] + dist(pts[i], pts[i - 1]));
  const total = s[s.length - 1]; const n = Math.min(600, Math.max(4, Math.round(total / step))); const out = []; let k = 0;
  for (let i = 0; i <= n; i++) { const d = (total * i) / n; while (k < pts.length - 2 && s[k + 1] < d) k++; const t = clamp((d - s[k]) / (s[k + 1] - s[k] || 1), 0, 1); out.push({ x: pts[k].x + (pts[k + 1].x - pts[k].x) * t, y: pts[k].y + (pts[k + 1].y - pts[k].y) * t, at: i / n }); }
  return { pts: out, total, step: total / n };
};

/**
 * @param item  a live stroke { line, size, brush } whose brush has `openTurns` (0–1) or `thinTops` (0–0.3)
 * @param own   the places set along it already (by hand, by a join), or null
 * @returns places for `nibs`; `own` as it was where no turn is that tight
 */
export const openTurns = (item, own = null, amount = Number(item.brush?.openTurns) || 0) => {
  const { size } = item; const tops = Number(item.brush?.thinTops) || 0; if (!(amount > 0 || tops > 0) || !(size > 0) || !(item.line?.length > 2)) return own;
  const rec = isNewBrush(item.brush) ? readBrush(item.brush) : null; const { pts, total, step } = evenly(item.line, Math.max(2, size * 0.12)); const n = pts.length; if (n < 7) return own;
  const reach = Math.max(1, Math.round((size * 0.3) / step)); const room = size * 0.22 * amount; const least = 1 - 0.65 * amount;
  const thickAt = (deg) => (rec ? nibThickness(rec.nib, deg) : 1); const stem = thickAt(90);
  // how much narrower the bow is where it runs level, or 1: from the way it goes, and how round it is
  const topAt = (a, b, radius) => {
    if (!(tops > 0)) return 1; const level = Math.abs(b.x - a.x) / (Math.hypot(b.x - a.x, b.y - a.y) || 1); const round = clamp((size * 9 - radius) / (size * 3), 0, 1);
    const most = clamp(((1 - tops) * stem) / (thickAt((Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI) || 1), 1 - tops, 1); // (a flat nib is thinner there already)
    return 1 - (1 - most) * round * level ** 4;
  };
  const share = pts.map((q, i) => {
    if (i < reach || i > n - 1 - reach) return 1;
    const a = pts[i - reach]; const b = pts[i + reach]; const u = Math.atan2(q.y - a.y, q.x - a.x); const v = Math.atan2(b.y - q.y, b.x - q.x); let turn = Math.abs(v - u); if (turn > Math.PI) turn = 2 * Math.PI - turn;
    const way = (dist(a, q) + dist(q, b)) / 2; if (turn < 0.02) return 1; const top = topAt(a, b, way / turn); if (turn < 0.2) return top;
    // a corner: nearly all of the turn at one place
    let most = 0; for (let k = i - reach + 1; k < i + reach; k++) { let w = Math.abs(Math.atan2(pts[k + 1].y - pts[k].y, pts[k + 1].x - pts[k].x) - Math.atan2(pts[k].y - pts[k - 1].y, pts[k].x - pts[k - 1].x)); if (w > Math.PI) w = 2 * Math.PI - w; most = Math.max(most, w); }
    if (most > 0.7) return 1;
    const radius = way / turn; const half = (size * thickAt((Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI)) / 2;
    return !(amount > 0) || half + room <= radius ? top : Math.min(top, clamp((radius - room) / half, least, 1));
  });
  if (!share.some(v => v < 0.97)) return own;
  // the nib gives way a little before the turn and comes back a little after it
  const wide = Math.max(1, Math.round((size * 0.35) / step)); const calm = share.map((_, i) => { let low = 1; for (let k = Math.max(0, i - wide); k <= Math.min(n - 1, i + wide); k++) low = Math.min(low, share[k] + ((1 - share[k]) * Math.abs(k - i)) / (wide + 1)); return low; });
  const base = { size }; const every = Math.max(1, Math.round((size * 0.35) / step)); const set = [];
  calm.forEach((v, i) => { if (i % every && i !== n - 1 && !(v < 0.97 && (calm[i - 1] ?? 1) >= v && (calm[i + 1] ?? 1) >= v)) return; set.push({ at: pts[i].at, size: size * v }); });
  const all = cleanNibs(own); const out = [...all.map(o => (o.size == null ? o : { ...o, size: o.size * (nibAt(set, o.at, base).size / size) })), ...set.filter(o => !all.some(q => Math.abs(q.at - o.at) < 1e-6)).map(o => ({ at: o.at, size: nibAt(all, o.at, base).size * (o.size / size) }))];
  return total > 0 ? cleanNibs(out) : own;
};
