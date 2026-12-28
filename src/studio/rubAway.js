// The Eraser on the canvas: its settings as the canvas uses them, what it covers while the hand is at it, and what it does
// when the hand lifts. The cutting itself is in engine/eraser.js, the shapes of tips, boxes and gaps in engine/rubTips.js.

import { applyErasePatch, eraserBand, firstShape } from '../fontlab/engine/eraser';
import { boxBand, gapBand, leadsOf, pointsUnder, rubBrush, straightTo, stripBand } from '../fontlab/engine/rubTips';
import { fitLoop } from '../fontlab/engine/curveFit';
import { mirrorContours } from '../fontlab/engine/mirror';
import { signedArea } from '../fontlab/engine/outline';
import { eraseStroke } from '../fontlab/engine/strokeEdit';
import { strokePiece } from '../fontlab/engine/live';
import { deletePoints } from '../fontlab/editorOps';
import { sameOutline } from './commands';
import { eraserMode } from './tools';

const xy = (q) => ({ x: q.x, y: q.y });
const far = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/** The Eraser of a tab: { way, lead, brush, soft, first, pressure }. `brush`: the tip as a brush, null for the plain round one. */
export const rubOf = (tab, inHand) => {
  const way = eraserMode(tab); const leads = leadsOf(way).map(l => l[0]); const lead = leads.includes(tab.eraserLead) ? tab.eraserLead : leads[0] || 'gap';
  const swept = lead === 'free' || lead === 'line'; const cuts = way === 'area' || way === 'back'; const pressure = !!tab.eraserPressure && lead === 'free';
  const brush = !swept || !cuts ? null : tab.eraserTip === 'nib' && !inHand.motif ? inHand : rubBrush({ tip: tab.eraserTip, angle: tab.eraserAngle ?? (tab.eraserTip === 'flat' ? 45 : 0), pressure, ends: tab.eraserEnds });
  return { way, lead, brush, pressure: pressure && !!brush, soft: way === 'area' || way === 'gap' ? Math.max(0, tab.eraserSoft || 0) : 0, first: !!tab.eraserFirst && way !== 'back' };
};

/** The hand's places as the lead has them: a straight rub is its two ends. */
export const ledPoints = (rub, d) => {
  if (rub.lead === 'free' && !d.straight) return d.pts;
  if ((rub.lead === 'free' || rub.lead === 'line') && d.pts.length > 1) return [d.pts[0], { ...d.pts[d.pts.length - 1], ...straightTo(d.pts[0], d.pts[d.pts.length - 1], !!d.shift) }];
  return d.pts;
};

/** What a box, a loop or a gap covers as it stands, as contours (with the other sides of a mirror); null for a rub along a line, [] when it covers nothing yet. */
export const ledBand = (rub, d, contours, width, axis, scale, done = false) => {
  const a = d.pts[0]; const b = d.pts[d.pts.length - 1]; let band = null;
  if (rub.lead === 'box') band = boxBand(a, b, !!d.shift);
  else if (rub.lead === 'loop') {
    const pts = d.pts.map(xy).filter((p, i, l) => !i || far(p, l[i - 1]) > 0.5 / scale);
    if (pts.length > 3) { const c = done ? fitLoop(pts, { tolerance: Math.max(1, 1.5 / scale) }) : pts.map(p => ({ x: Math.round(p.x), y: Math.round(p.y), on: true })); band = c?.length > 2 && Math.abs(signedArea(c)) > 4 ? [c] : null; }
  } else if (rub.lead === 'gap') { const to = straightTo(a, b, !!d.shift); band = far(a, b) * scale > 14 ? stripBand(a, to, width) : gapBand(contours, a, width); }
  else return null;
  if (!band) return [];
  // (all the same way round, or two that lie on one another would leave a hole)
  return [...band, ...(axis ? mirrorContours(band, axis).flat() : [])].map(c => (signedArea(c) < 0 ? c.slice().reverse() : c));
};

/** Little squares at the points that will go, as one path. */
export const rubMarks = (contours, keys, size) => [...keys].map((k) => { const [ci, i] = k.split(':').map(Number); const p = contours[ci][i]; return `M${p.x - size} ${p.y - size}h${2 * size}v${2 * size}h${-2 * size}z`; }).join('');

/** What was rubbed out since `had.before` and is not there now. */
export const missingOf = (shapes, had, key) => (had.after.length ? shapes.run('combine', { a: had.before, b: had.after, op: 'difference' }, { key }) : Promise.resolve(had.before))
  .then(cs => cs.filter(c => Math.abs(signedArea(c)) > 6));

const nothing = { held: new Set(), lines: { cuts: new Map(), held: new Set() }, res: { changed: false, put: (cs, open) => ({ contours: cs, open, changed: false }) } };

/**
 * What the eraser does to the layer as it is now, away from the page. → { lines, held, res: { changed, put(contours, open) } }
 * @param had   { before, after }: the drawing as it was before the first rub, for "Bring back"
 */
export const askRub = async ({ rub, rubbed, band: led, width, now, sketch, shapes, shapeOf, partLines, loadTools, had, key }) => {
  if (led && !led.length) return nothing;
  let band = led;
  if (rub.brush) { band = (await Promise.all(rubbed.map(l => shapes.paint(strokePiece({ line: l, raw: l, size: width, brush: rub.brush }), shapeOf, { key })))).flat(); if (!band.length) return nothing; }
  const plain = rubbed.map(l => l.map(xy));
  if (rub.way === 'back') {
    if (!had || !sameOutline(had.after, now.contours)) return nothing;
    const over = band || plain.flatMap(l => eraserBand(l, width)); const gone = await missingOf(shapes, had, key); if (!gone.length || !over.length) return nothing;
    const left = (await shapes.run('combine', { a: gone, b: over, op: 'difference' }, { key })).filter(c => Math.abs(signedArea(c)) > 6);
    const made = left.length ? applyErasePatch(had.before, await shapes.run('erase', { contours: had.before, points: [], width: 1, mode: 'area', open: [], band: left }, { key })) : had.before;
    const changed = !sameOutline(made, now.contours); return { ...nothing, res: { changed, put: (cs, open) => (sameOutline(cs, had.after) ? { contours: changed ? made : cs, open, changed } : null) } };
  }
  const path = led ? [] : plain; const mine = rub.first && !sketch ? firstShape(now.contours, led ? [plain[0][0]] : plain.flat(), width) : null; const only = mine ? new Set(mine.map(i => now.contours[i])) : null;
  if (rub.way === 'points') {
    const under = (cs) => { const keys = pointsUnder(cs, path.flat(), width, led); if (only) [...keys].forEach((k) => { if (!only.has(cs[Number(k.split(':')[0])])) keys.delete(k); }); return keys; };
    return { ...nothing, res: { changed: true, put: (cs, open) => { const keys = sketch ? new Set() : path.reduce((all, l) => { pointsUnder(cs, l, width).forEach(k => all.add(k)); return all; }, led ? under(cs) : new Set()); if (only) [...keys].forEach((k) => { if (!only.has(cs[Number(k.split(':')[0])])) keys.delete(k); }); return keys.size ? { contours: deletePoints(cs, keys), open, changed: true } : { contours: cs, open, changed: false }; } } };
  }
  const area = rub.way === 'area' || rub.way === 'gap'; const lines = area ? partLines(it => eraseStroke(it, plain, width, band), only) : nothing.lines;
  const held = new Set([...lines.held, ...(only ? now.contours.filter(c => !only.has(c)) : [])]); const rest = held.size ? now.contours.filter(c => !held.has(c)) : now.contours;
  const [res] = await Promise.all([shapes.erase(rest, band ? [] : plain, width, { mode: area ? 'area' : rub.way, open: now.open, band, soft: rub.soft }, { key }), lines.cuts.size ? loadTools() : null]);
  return { lines, held, res };
};

/** What of the eraser's settings counts in the way chosen: a width, a tip, and so on. */
export const rubShows = (tab) => { const { way, lead } = rubOf(tab, {}); const swept = lead === 'free' || lead === 'line'; const cuts = way === 'area' || way === 'back'; return { way, lead, wide: swept || lead === 'gap', tip: swept && cuts, soft: way === 'area' || way === 'gap', first: way !== 'back' }; };
