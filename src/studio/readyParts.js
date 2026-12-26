// Parts that every font needs, made on the spot from its own thickness and heights (C6): a stem, a bar, the headline, a dot, a
// loop, the open triangle of ব. They are plain outlines to place and change, not drawings by somebody else.

import { commonStems } from '../fontlab/engine/stems';
import { barLine } from '../fontlab/engine/matraBar';
import { circle } from '../fontlab/engine/designOps';
import { mainScriptOf } from '../fontlab/engine/scripts';
import { profileOf } from '../fontlab/engine/scriptProfiles';

const r = Math.round;
const poly = (pts) => pts.map(([x, y]) => ({ x: r(x), y: r(y), on: true }));
const back = (c) => [c[0], ...c.slice(1).reverse()];
const ring = circle;
/** A straight stroke from one place to another, `w` thick. */
const stroke = ([x0, y0], [x1, y1], w) => { const d = Math.hypot(x1 - x0, y1 - y0) || 1; const nx = (-(y1 - y0) / d) * (w / 2); const ny = ((x1 - x0) / d) * (w / 2); return poly([[x0 + nx, y0 + ny], [x1 + nx, y1 + ny], [x1 - nx, y1 - ny], [x0 - nx, y0 - ny]]); };

/** @returns {{ id: string, name: string, contours: object[][] }[]} for the main script of the font, in its units */
export const readyParts = (p) => {
  const stems = commonStems(p, { glyphs: 60 }); const w = stems.x[0]?.w || r(p.upm * 0.08); const thin = stems.y[0]?.w || r(w * 0.8); const x = p.os2.sxHeight || r(p.upm * 0.5); const lined = profileOf(mainScriptOf(p)).family === 'headline'; const line = lined ? barLine(p) : null; const top = line ? line.lo : x; const wide = r(p.upm * 0.5);
  return [
    { id: 'stem', name: 'Stem', contours: [poly([[0, 0], [0, top], [w, top], [w, 0]])] },
    ...(line ? [
      { id: 'headline', name: 'Headline', contours: [poly([[0, line.lo], [0, line.hi], [wide, line.hi], [wide, line.lo]])] },
      { id: 'hung', name: 'Stem under the headline', contours: [poly([[0, line.lo], [0, line.hi], [wide, line.hi], [wide, line.lo]]), poly([[wide * 0.72, 0], [wide * 0.72, line.lo + 4], [wide * 0.72 + w, line.lo + 4], [wide * 0.72 + w, 0]])] },
      { id: 'wedge', name: 'Triangle of ব', contours: [stroke([wide * 0.72 + w / 2, top * 0.92], [w / 2, top * 0.5], w), stroke([w / 2, top * 0.5], [wide * 0.72 + w / 2, top * 0.08], w), poly([[wide * 0.72, 0], [wide * 0.72, top], [wide * 0.72 + w, top], [wide * 0.72 + w, 0]])] },
    ] : []),
    { id: 'bar', name: 'Bar', contours: [poly([[0, x / 2 - thin / 2], [0, x / 2 + thin / 2], [r(wide * 0.7), x / 2 + thin / 2], [r(wide * 0.7), x / 2 - thin / 2]])] },
    { id: 'dot', name: 'Dot', contours: [ring(w * 0.6, w * 0.6, w * 0.6)] },
    { id: 'knot', name: lined ? 'Knot' : 'Loop', contours: [ring(w * 1.3, w * 1.3, w * 1.3), back(ring(w * 1.3, w * 1.3, w * 0.55))] },
    { id: 'round', name: 'Round', contours: [ring(x / 2, x / 2, x / 2), back(ring(x / 2, x / 2, Math.max(4, x / 2 - w)))] },
  ];
};

/** A part turned by quarter turns and flipped, its bottom left corner where it was. */
export const turnPart = (contours, { turn = 0, flipX = false, flipY = false } = {}) => {
  let cs = contours; if (!cs.length) return cs; const map = (f, flips) => { cs = cs.map((c) => { const d = c.map(q => ({ ...q, ...f(q) })); return flips ? back(d) : d; }); };
  const all = contours.flat(); const x0 = Math.min(...all.map(q => q.x)); const y0 = Math.min(...all.map(q => q.y));
  if (flipX) map(q => ({ x: -q.x }), true); if (flipY) map(q => ({ y: -q.y }), true); for (let i = 0; i < ((turn % 4) + 4) % 4; i++) map(q => ({ x: q.y, y: -q.x }), false); // (a quarter to the right)
  const now = cs.flat(); const dx = x0 - Math.min(...now.map(q => q.x)); const dy = y0 - Math.min(...now.map(q => q.y)); return cs.map(c => c.map(q => ({ ...q, x: r(q.x + dx), y: r(q.y + dy) })));
};
