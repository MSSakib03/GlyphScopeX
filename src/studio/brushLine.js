// What the Brush makes of a hand's line before it is painted, as the Pencil does (pencilLine.js): the hook a pen makes as it
// lands and lifts goes, a rest of the hand is a corner, and the shake is taken out by the tool in the hand and its pace.

import { calmEnds } from '../fontlab/engine/strokeEnds';
import { cornersAtRests } from '../fontlab/engine/pauseCorners';
import { paceOf, steadyFor } from '../fontlab/engine/steadyPace';

/**
 * The hand's line made ready when it is let go: calm at both ends, a corner at each rest.
 * @param pts   [{ x, y, t?, p?, turn? }] in font units
 * @param zoom  pixels per font unit
 * @returns the line; the very same array when there was nothing to mend
 */
export const readyStroke = (pts, zoom, { pause = true, calm = true } = {}) => {
  if (pts.length < 4) return pts;
  const line = calm ? calmEnds(calmEnds(pts, 12 / zoom, { ends: 'start' }), 6 / zoom, { ends: 'end' }) : pts; // (less at the end: the ink stops where the pen left)
  return pause && line.some(p => p.t != null) ? cornersAtRests(line, { scale: zoom }).pts : line;
};

/** How far the shake is taken out, in units along the line. `follow`: by the pointer and, once the stroke is there (`pts`), by its pace; without it the same for every hand. */
export const strokeSteady = (level, zoom, { pointerType = 'pen', pts = null, follow = true } = {}) => {
  if (!follow) return (level * 6) / zoom;
  return steadyFor({ level, zoom, pointerType, speed: pts ? paceOf(pts, zoom) : null });
};

/** How far the farthest place of the hand's line lies from the line that was made of it (units): whether there is anything to show. */
export const changedBy = (raw, line) => {
  if (!raw?.length || !line?.length) return 0; let most = 0;
  const step = Math.max(1, Math.floor(raw.length / 160));
  for (let i = 0; i < raw.length; i += step) {
    const p = raw[i]; let best = Infinity;
    for (let j = 0; j + 1 < line.length || j === 0; j++) {
      const a = line[j]; const b = line[j + 1] || a; const dx = b.x - a.x; const dy = b.y - a.y; const L = dx * dx + dy * dy; const t = L ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L)) : 0;
      best = Math.min(best, Math.hypot(a.x + dx * t - p.x, a.y + dy * t - p.y));
    }
    most = Math.max(most, best);
  }
  return most;
};
