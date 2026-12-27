// "Surprise me" on the Designs page (Z13): two or three designs that suit the script, with settings from the safe part of their
// sliders, chosen by chance. The same number gives the same choice again, so a look can be gone back to.

import { DESIGN_BY_ID, cleanSettings, designGroups } from '../fontlab/engine/designs';
import { rng } from '../fontlab/engine/warps';

// designs that go together from different corners: how a stroke ends, how heavy and how wide it is, how it stands, what is done to its face
const CORNERS = [['ends', 'corners', 'knots', 'serifs', 'feet', 'brush-ends'], ['weight', 'width', 'contrast', 'round'], ['slant', 'dots', 'head-cut', 'head-brush', 'head-reach', 'bowl-depth', 'top-height'], ['inline', 'hollow', 'wear', 'shadow', 'stencil']];
/**
 * @param {object} p  @param {number} seed
 * @returns {{ id: string, settings: object }[]}  two or three, at most one from each corner; loud ones (a hollow face, a shadow) only now and then
 */
export const surprise = (p, seed) => {
  const rand = rng(seed); for (let i = 0; i < 3; i++) rand(); const have = new Set(designGroups(p).flatMap(g => g.designs).filter(d => d.how === 'outline').map(d => d.id)); const loud = rand() < 0.3; const out = [];
  CORNERS.forEach((ids, k) => { const can = ids.filter(id => have.has(id)); if (!can.length || (k === 3 ? !loud : rand() < 0.22 && out.length + (CORNERS.length - 1 - k) > 2)) return; const d = DESIGN_BY_ID[can[Math.floor(rand() * can.length)]]; const s = {};
    (d.controls || []).forEach((c) => { if (c.kind === 'choice') { s[c.key] = c.options[Math.floor(rand() * c.options.length)][0]; return; } const [lo, hi] = c.safe || [c.min + (c.max - c.min) * 0.15, c.min + (c.max - c.min) * 0.7]; const step = c.step || 1; let v = lo + rand() * (hi - lo); if (c.safe && Math.abs(v) < (hi - lo) * 0.12 && lo < 0) v = v < 0 ? lo * 0.6 : hi * 0.6; s[c.key] = Math.round(v / step) * step; });
    out.push({ id: d.id, settings: cleanSettings(d, s) }); });
  return out.slice(0, 3);
};
/** "Soft corners, Lighter or bolder" */
export const surpriseText = (list) => list.map(x => DESIGN_BY_ID[x.id].name).join(', ');
