// The font's numbers learnt from what its maker wrote (D115): how far the hand leans, how thick its strokes are and how
// high its letters stand. Read from the strokes and letters that are drawn; nothing is changed here but by `takeHand`.
//
//   slant    from the stretches of the painted strokes that run nearly upright: the angle that half of their length lies on
//            either side of. A hand that leans less than a degree and a half is upright
//   weight   the width the strokes were painted with, the one most of their length has
//   heights  the tops of the flat letters (x z v…, H I E…), or of the headline

import { strokesOf } from './live';
import { resolveContours } from './project';
import { exactBounds } from './outline';
import { headlineBand } from './headline';
import { setOS2, setPost } from './edits';
import { setSource, sourceOf } from './source';

const r = Math.round; const LEAN = 35; // degrees from upright: beyond it a stroke is not a stem
/** The value in the middle of the weight: [[value, weight], …]. */
const middle = (list) => { const l = list.slice().sort((a, b) => a[0] - b[0]); const all = l.reduce((s, q) => s + q[1], 0); let sum = 0; for (const [v, w] of l) { sum += w; if (sum >= all / 2) return v; } return null; };

/** The upright stretches of a stroke's line: [[degrees to the right, length], …]; `least`: how long one must be. */
export const uprights = (line, least) => {
  const out = []; let from = null; let last = null;
  const close = () => { if (from && last) { const dx = last[0] - from[0]; const dy = last[1] - from[1]; const l = Math.hypot(dx, dy); if (l >= least) out.push([(Math.atan2(dx * Math.sign(dy || 1), Math.abs(dy)) * 180) / Math.PI, l]); } from = null; };
  let way = 0;
  for (let i = 1; i < line.length; i++) {
    const [ax, ay] = line[i - 1]; const [bx, by] = line[i]; const dy = by - ay; const lean = (Math.atan2(Math.abs(bx - ax), Math.abs(dy)) * 180) / Math.PI;
    if (!dy || lean > LEAN) { if (Math.hypot(bx - ax, by - ay) > least * 0.06) close(); continue; } // (one tiny step aside is the shake of the hand)
    if (from && Math.sign(dy) !== way) close(); if (!from) { from = line[i - 1]; way = Math.sign(dy); } last = line[i];
  }
  close(); return out;
};

/**
 * What the font's drawings say.
 * @returns {{ key: 'slant'|'weight'|'xHeight'|'capHeight'|'headline', value: number, now: number|null, count: number, of: 'stroke'|'letter' }[]}  only what there is enough of to say
 */
export const learnHand = (p, brush = null) => {
  const leans = []; const widths = new Map(); let stems = 0; let strokes = 0; const least = p.upm * 0.12;
  p.glyphs.forEach((g) => {
    if (g.removed || !g.meta?.live?.length) return;
    strokesOf(g).forEach(({ item }) => { if (item.line.length < 2) return; const up = uprights(item.line, least); if (up.length) stems++; leans.push(...up); strokes++; const long = item.line.reduce((s, q, i, l) => (i ? s + Math.hypot(q[0] - l[i - 1][0], q[1] - l[i - 1][1]) : 0), 0); widths.set(item.size, (widths.get(item.size) || 0) + long); });
  });
  const out = []; const settings = sourceOf(p).settings || {}; const said = settings.slant ?? -(p.post?.italicAngle || 0);
  if (stems >= 3) { const v = Math.round(middle(leans) * 2) / 2; out.push({ key: 'slant', value: Math.abs(v) < 1.5 ? 0 : v, now: Math.round(said * 10) / 10 || 0, count: stems, of: 'stroke' }); }
  if (strokes >= 3) out.push({ key: 'weight', value: r([...widths].sort((a, b) => b[1] - a[1])[0][0]), now: brush, count: strokes, of: 'stroke' });
  const by = new Map(); p.glyphs.forEach((g, i) => { if (!g.removed && (g.contours?.length || g.components?.length)) g.unicodes.forEach(cp => by.has(cp) || by.set(cp, i)); });
  const high = (chars) => [...chars].flatMap((c) => { const i = by.get(c.codePointAt(0)); const b = i === undefined ? null : exactBounds(resolveContours(p, i)); return b ? [[r(b.yMax), 1]] : []; });
  [['xHeight', 'xzvwnmur', p.os2?.sxHeight], ['capHeight', 'HIETXZLNMKF', p.os2?.sCapHeight]].forEach(([key, chars, now]) => { const l = high(chars); if (l.length) out.push({ key, value: middle(l), now: now || null, count: l.length, of: 'letter' }); });
  const band = headlineBand(p); if (band) out.push({ key: 'headline', value: band.hi, thick: band.thick, now: settings.headline ?? null, count: null, of: 'letter' });
  return out;
};

/** The font with these numbers: { slant, xHeight, capHeight, headline, headThick }, those that are given. (The weight is the brush's, not the font's.) */
export const takeHand = (p, v) => {
  let q = p; const os2 = { ...(v.xHeight > 0 ? { sxHeight: r(v.xHeight) } : {}), ...(v.capHeight > 0 ? { sCapHeight: r(v.capHeight) } : {}) }; if (Object.keys(os2).length) q = setOS2(q, os2);
  const more = { ...(Number.isFinite(v.headline) ? { headline: r(v.headline) } : {}), ...(v.headThick > 0 ? { headThick: r(v.headThick) } : {}), ...(Number.isFinite(v.slant) ? { slant: v.slant || undefined } : {}) };
  if (Number.isFinite(v.slant)) q = setPost(q, { italicAngle: v.slant ? -v.slant : 0 }); return Object.keys(more).length ? setSource(q, { settings: { ...(sourceOf(q).settings || {}), ...more } }) : q;
};
