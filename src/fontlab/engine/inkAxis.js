// Slider axes of a variable font made from the drawings alone: a flourish that grows, ink that
// spreads, a hand that shakes. Each is a master with the same points as the letters, moved.

import { addMaster, setMasterGlyph, mastersOf, removeMaster, sameShape } from './masters';
import { exactBounds } from './outline';
import { explicitContours } from './stems';
import { setOutline } from './edits';
import { warp, smooth, rng, seedOf } from './warps';
import { headlineBand } from './headline';
import { masterWithDesigns } from './designs';

export const AXES = [
  { id: 'flourish', tag: 'FLRS', name: 'Flourish', about: 'Tails and tall strokes grow longer and swing out.' },
  { id: 'ink', tag: 'INKS', name: 'Ink', about: 'The ink spreads and strokes get fuller, with soft swells.' },
  { id: 'shake', tag: 'SHAK', name: 'Shake', about: 'From a steady hand to a trembling one.' },
];

/** Every point pushed out from the ink by `by(x, y)`; the outline keeps its points. */
export const pushOut = (contours, by) => contours.map(c => c.map((p, i) => {
  const n = c.length; let a = i; let b = i; do { a = (a - 1 + n) % n; } while (a !== i && c[a].x === p.x && c[a].y === p.y); do { b = (b + 1) % n; } while (b !== i && c[b].x === p.x && c[b].y === p.y);
  const A = c[a]; const B = c[b]; const u = [p.x - A.x, p.y - A.y]; const v = [B.x - p.x, B.y - p.y]; const lu = Math.hypot(...u) || 1; const lv = Math.hypot(...v) || 1;
  // ink lies to the right of the way an outline runs, so the paper is to the left
  let nx = -(u[1] / lu + v[1] / lv); let ny = u[0] / lu + v[0] / lv; const L = Math.hypot(nx, ny); if (L < 1e-6) return { ...p }; const cos = Math.max(0.5, L / 2); nx /= L; ny /= L; const d = by(p.x, p.y) / cos;
  return { ...p, x: Math.round(p.x + nx * d), y: Math.round(p.y + ny * d) };
}));

/** One drawing at the far end of an axis. `lines`: { top, bottom } between which a letter's body lies. */
export const atAxisEnd = (id, contours, advance, { upm, top, bottom = 0, amount = 100, seed = 1 }) => {
  const b = exactBounds(contours); if (!b) return contours; const k = amount / 100;
  if (id === 'flourish') {
    const room = upm * 0.3 * k;
    return warp(contours, (x, y) => {
      const up = top !== null && y > top ? (y - top) / (upm * 0.3) : 0; const down = y < bottom ? (bottom - y) / (upm * 0.25) : 0; const w = Math.max(up, down); if (w <= 0) return [0, 0];
      const t = Math.min(1.2, w); return [(up ? 1 : -1) * room * 0.45 * t * t, (up ? 1 : -1) * room * t];
    });
  }
  const rand = rng(seed); const wave = Array.from({ length: 4 }, () => (id === 'ink' ? [rand() * 6 + 3, rand() * 6 + 3, rand() * 6.28, rand() * 2 - 1] : [rand() * 2.2 + 0.8, rand() * 2.2 + 0.8, rand() * 6.28, rand() * 2 - 1]));
  const f = (x, y) => wave.reduce((s, [fx, fy, ph, a]) => s + a * Math.sin((x / upm) * fx * 6.28 + (y / upm) * fy * 6.28 + ph), 0) / 2;
  if (id === 'ink') return pushOut(contours, (x, y) => upm * 0.016 * k * (1 + 0.55 * f(x, y)));
  const side = Math.max(10, advance * 0.08); const fade = (x) => smooth(x / side) * smooth((advance - x) / side);
  return warp(contours, (x, y) => { const d = upm * 0.02 * k * fade(x); return [d * f(x, y), d * f(y + 137, x + 71)]; });
};

/** Add such an axis to the project. @returns {{ project, glyphs: number }} */
export const addInkAxis = (p, id, o) => masterWithDesigns(p, d => axisAdded(d, id, o));
const axisAdded = (p, id, { amount = 100 } = {}) => {
  const ax = AXES.find(a => a.id === id); const info = mastersOf(p);
  let q = p; if (info.masters.some(m => m.name === ax.name)) q = removeMaster(q, ax.name);
  // corners between two curves are written out, so that every master has the same points
  q.glyphs.forEach((g, gid) => {
    if (g.removed || !g.contours?.length) return; const e = explicitContours(g.contours); if (e === g.contours) return;
    // the masters that fitted the letter so far get the same points; where that can't be, it keeps its own
    const fits = Object.entries(g.meta?.masters || {}).filter(([, m]) => sameShape(m.contours, g.contours)).map(([name, m]) => [name, { ...m, contours: explicitContours(m.contours) }]);
    if (fits.some(([, m]) => !sameShape(m.contours, e))) return;
    q = setOutline(q, gid, { contours: e }); fits.forEach(([name, m]) => { q = setMasterGlyph(q, gid, name, m); });
  });
  const { project } = addMaster(q, { name: ax.name, location: { [ax.tag]: 100 }, axis: { tag: ax.tag, name: ax.name, default: 0 } }); q = project;
  const band = headlineBand(q); const x = q.os2?.sxHeight || q.upm * 0.5; let glyphs = 0;
  q.glyphs.forEach((g, gid) => {
    if (g.removed || !g.contours?.length || gid === 0) return; const lined = band && g.contours.length && !g.unicodes.some(cp => cp < 0x250);
    const cs = atAxisEnd(id, g.contours, g.advance, { upm: q.upm, top: lined ? band.hi + 2 : Math.max(x, q.upm * 0.4) + 10, amount, seed: seedOf(g.name) }); q = setMasterGlyph(q, gid, ax.name, { contours: cs, advance: g.advance }); glyphs++;
  });
  return { project: q, glyphs, axis: ax };
};
