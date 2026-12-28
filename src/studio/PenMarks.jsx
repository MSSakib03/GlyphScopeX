// The marks of the line the pen is drawing: its knots (Curves through points), or its last point with the handles (Points and
// handles). While a knot or a handle is pulled in a heavy letter only these are drawn again, not the canvas (lightDrag.js).
import React from 'react';
import { cn } from '../utils/utils';
import { penMarksOf } from '../fontlab/engine/penTool';
import { knotsOf } from './easyPenTool';
import { useLive } from './liveStore';

/** @param at  a liveStore: { contours, pen } as the hand has them now, or null; X, Y: units → px */
export const PenKnots = ({ at, contours, pen, X, Y, phone }) => {
  const now = useLive(at) || { contours, pen };
  const knots = knotsOf(now.contours[now.pen.ci], now.pen); const pick = Math.min(now.pen.pick ?? Infinity, knots.length - 1); const P = (k) => [X(k.x), Y(k.y)]; const z = phone ? 6.5 : 5;
  return (
    <g className="pointer-events-none" data-pen-knots={knots.length}>
      {knots.length > 2 && <circle cx={P(knots[0])[0]} cy={P(knots[0])[1]} r={phone ? 18 : 11} className="fill-green-500/20 stroke-green-600" strokeWidth={2} />}
      {knots.map((k, i) => { const [x, y] = P(k); const cls = cn('stroke-brand-600 dark:stroke-brand-400', i === pick ? 'fill-brand-600 dark:fill-brand-400' : 'fill-white dark:fill-gray-950'); return k.corner ? <rect key={i} x={x - z + 0.5} y={y - z + 0.5} width={2 * z - 1} height={2 * z - 1} className={cls} strokeWidth={2} /> : <circle key={i} cx={x} cy={y} r={z} className={cls} strokeWidth={2} />; })}
    </g>
  );
};

/** The last point's handles and the ring round the first point. `sees`: what the canvas worked out when it was drawn. */
export const PenHandles = ({ at, sees, X, Y }) => {
  const now = useLive(at); const m = (now && penMarksOf(now.contours, now.pen)) || sees; const [a, b, c] = [m.last, m.handle, m.before].map(p => p && [X(p.x), Y(p.y)]);
  return (
    <>
      {b && <g><line x1={(c || a)[0]} y1={(c || a)[1]} x2={b[0]} y2={b[1]} className="stroke-brand-500" strokeWidth={1} /><circle cx={b[0]} cy={b[1]} r={4} className="fill-white stroke-brand-600" strokeWidth={1.5} /></g>}
      {m.first && <circle cx={X(m.first.x)} cy={Y(m.first.y)} r={sees.closing ? 11 : 8} className={sees.closing ? 'fill-green-500/30 stroke-green-600' : 'fill-none stroke-green-600/60'} strokeWidth={2} />}
    </>
  );
};
