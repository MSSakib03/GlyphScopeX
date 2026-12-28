// What a layer's lasting effects make of its plain shapes (layerEffects.js). By itself, so that the worker can do it
// while a slider moves (shapeJobs.js).

import { pushed } from './carry';
import { signedArea } from './outline';
import { offsetOutline } from './pathops';
import { roundOff } from './roundOff';

/** Heavier with the very same points, for a letter that has other masters: they must go on fitting each other. Nothing where a thin stroke would turn inside out. */
const heavier = (contours, by) => { const out = pushed(contours, by).map(c => c.map(p => ({ ...p, x: Math.round(p.x), y: Math.round(p.y) }))); return out.some((c, i) => signedArea(c) * signedArea(contours[i]) <= 0) ? [] : out; };
/** Contours with the effects: first the weight, then the corners, last the slant (from the base line). `same`: the letter has other masters. */
export const withEffects = (contours, fx, { same = false } = {}) => {
  let cs = contours; if (fx.weight) cs = same ? heavier(cs, fx.weight) : offsetOutline(cs, fx.weight); if (fx.round) cs = roundOff(cs, fx.round);
  if (fx.slant) { const k = Math.tan((fx.slant * Math.PI) / 180); cs = cs.map(c => c.map(p => ({ ...p, x: Math.round(p.x + p.y * k) }))); }
  return cs;
};
