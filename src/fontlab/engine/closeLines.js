// The open lines of a sketch closed at once (P49). Lines whose ends meet become one shape, so an outline drawn in
// several goes is one contour in the end; every other line is closed from its last place to its first.
// (Shapes of the font itself are always closed: only a sketch can hold lines that are not.)

import { layersOf, setContoursOfLayer } from './layers';

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const areaOf = (c) => Math.abs(c.reduce((s, p, i) => { const n = c[(i + 1) % c.length]; return s + p.x * n.y - n.x * p.y; }, 0) / 2);
const back = (c) => c.slice().reverse();
/** Two places that are one: the first stays, in the middle of both; its corner is a corner unless both are smooth and lie on one another. */
const joinAt = (a, b) => ({ ...a, x: Math.round((a.x + b.x) / 2), y: Math.round((a.y + b.y) / 2), ...(a.smooth && !b.smooth && { smooth: undefined }) });
const tidy = (p) => { if (p.smooth !== undefined) return p; const { smooth: _s, ...q } = p; return q; };

/**
 * { contours, open, made, left }: `open`: the numbers of the lines that are not closed; `reach`: ends nearer than this are one
 * place. Lines with fewer than three places, or that enclose nothing, cannot be a shape and stay open: `left` counts them.
 */
export const closeLines = (contours, open, { reach = 20 } = {}) => {
  const lines = open.map(i => contours[i]).filter(c => c?.length > 1); let made = 0; const out = []; const rest = [];
  while (lines.length) {
    let c = lines.shift(); let more = true;
    while (more) { // the nearest end of another line, as long as one is in reach and the line is not closed by itself
      more = false; const own = dist(c[0], c[c.length - 1]); let best = null;
      lines.forEach((l, k) => [[l, 1], [back(l), 1], [l, 0], [back(l), 0]].forEach(([q, after]) => { const d = after ? dist(c[c.length - 1], q[0]) : dist(q[q.length - 1], c[0]); if (d <= reach && d < (best?.d ?? Infinity)) best = { k, q, after, d }; }));
      if (best && !(c.length > 3 && own < best.d)) { const [a, b] = best.after ? [c, best.q] : [best.q, c]; c = [...a.slice(0, -1), tidy(joinAt({ ...a[a.length - 1], smooth: undefined }, b[0])), ...b.slice(1)]; lines.splice(best.k, 1); more = true; }
    }
    if (c.length > 3 && dist(c[0], c[c.length - 1]) <= reach && c[c.length - 1].on) c = [tidy(joinAt({ ...c[0], smooth: undefined }, c[c.length - 1])), ...c.slice(1, -1)];
    if (c.length < 3 || areaOf(c) < 25) rest.push(c); else { out.push(c); made++; }
  }
  const shut = contours.filter((_, i) => !open.includes(i));
  return { contours: [...shut, ...out, ...rest], open: rest.map((_, k) => shut.length + out.length + k), made, left: rest.length };
};
/** The numbers of a sketch's lines that are no shape: those that are not closed, and straight ones that enclose nothing. */
export const linesOf = (l) => l.contours.flatMap((c, i) => (c.length > 1 && (l.open.includes(i) || areaOf(c) < 25) ? [i] : []));
/** One sketch of a glyph with its open lines closed; the glyph itself when none can be. */
export const closeSketch = (g, id, opts) => { const l = layersOf(g).find(x => x.id === id && x.kind === 'sketch'); const lines = l ? linesOf(l) : []; if (!lines.length) return g; const res = closeLines(l.contours, lines, opts); return res.made ? setContoursOfLayer(g, id, res.contours, { open: res.open }) : g; };
