// How high the round letters of a font reach and how low they go, read from the letters that are drawn.

/** The heights at which curves of several letters have their top or foot: [{ y, top, n }], the most used first. */
export const bowlHeights = (p, { most = 4, glyphs = 160, least = 2 } = {}) => {
  const count = new Map(); const near = p.upm * 0.004;
  p.glyphs.filter(g => !g.removed && g.contours?.length).slice(0, glyphs).forEach((g) => {
    const mine = new Set();
    g.contours.forEach((c) => {
      if (c.length < 4) return; let hi = null; let lo = null; c.forEach((q) => { if (!hi || q.y > hi.y) hi = q; if (!lo || q.y < lo.y) lo = q; });
      // a round one: the outermost point has a handle or a curve point level beside it
      [[hi, true], [lo, false]].forEach(([q, top]) => { const i = c.indexOf(q); const beside = [c[(i + 1) % c.length], c[(i - 1 + c.length) % c.length]]; if (beside.some(b => !b.on && Math.abs(b.y - q.y) < 2) || !q.on) mine.add(`${Math.round(q.y)}|${top ? 1 : 0}`); });
    });
    mine.forEach(k => count.set(k, (count.get(k) || 0) + 1));
  });
  const out = [];
  [...count].sort((a, b) => b[1] - a[1]).forEach(([k, n]) => { const [y, top] = k.split('|').map(Number); const hit = out.find(q => q.top === !!top && Math.abs(q.y - y) <= near); if (hit) hit.n += n; else out.push({ y, top: !!top, n }); });
  return out.filter(q => q.n >= least).sort((a, b) => b.n - a.n).slice(0, most);
};
