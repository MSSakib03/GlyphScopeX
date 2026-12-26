// The Stroke tool on the canvas: the line each live stroke was painted along, the dots that bend the one
// in hand, and for a brush of the second engine a bar across each node with a handle at both ends that
// makes the stroke thicker or thinner there. While a stroke is bent or widened it is kept in a store of
// its own (`live`), so that only this small part is drawn again with every move.

import React, { memo, useMemo } from 'react';
import { useLive } from './liveStore';
import { brushPreview } from '../fontlab/engine/brushes';
import { openLine, strokeKnots } from '../fontlab/engine/live';
import { HANDLE_OFF, handlesOf, widthMarks } from './strokeWidth';

const ghost = (it, x, y, s, shapeOf) => { try { return brushPreview(openLine(it.line), it.size, it.brush, { raw: openLine(it.raw || it.line), steadyBy: it.steady || 0, x, y, scale: s, shapeOf, nibs: it.nibs || null }); } catch { return ''; } };

/** The stroke that is being drawn again: tinted, with a broken edge, so that the hand sees what its new line takes the place of. */
export const StrokeShape = memo(({ item, x, y, s, shapeOf }) => <path data-redo-stroke d={ghost(item, x, y, s, shapeOf)} className="fill-amber-300/50 dark:fill-amber-400/40 stroke-amber-600 dark:stroke-amber-400 pointer-events-none" strokeWidth={1.25} strokeDasharray="5 4" />);
StrokeShape.displayName = 'StrokeShape';
/** A stroke as it will be, while it is being laid down again (the Brush tool). */
export const StrokeGhost = ({ live, x, y, s, shapeOf, className = 'fill-brand-600/50' }) => {
  const it = useLive(live);
  return it ? <path d={ghost(it, x, y, s, shapeOf)} className={className} /> : null;
};

/**
 * @param strokes   the live strokes of the letter, where they stand now
 * @param pickedId  the one in hand
 * @param live      a store with the stroke as it is while it is changed, or null
 * @param x, y, s   where the letter's origin is on the screen, and how many pixels a unit is
 * @param finger    the pointer is a finger: bigger handles
 */
const StrokeLayerPlain = ({ strokes, pickedId, live, x, y, s, shapeOf, finger = false }) => {
  const now = useLive(live);
  const picked = strokes.find(it => it.id === pickedId) || null;
  const shown = now && now.id === pickedId ? now : picked;
  const marks = useMemo(() => (shown ? widthMarks(shown) : []), [shown]);
  const knots = useMemo(() => (shown ? strokeKnots(shown) : []), [shown]);
  const X = (gx) => x + gx * s; const Y = (gy) => y - gy * s; const big = finger ? 1.5 : 1;
  return (
    <g className="pointer-events-none" data-stroke-layer>
      {now && <path d={ghost(now, x, y, s, shapeOf)} className="fill-brand-600/50" />}
      {strokes.map((it) => { const on = it.id === pickedId; const l = on && shown ? shown : it; return <polyline key={it.id} points={l.line.map(([gx, gy]) => `${X(gx)},${Y(gy)}`).join(' ')} fill="none" strokeLinecap="round" strokeWidth={on ? 2 : 1.2} className={on ? 'stroke-brand-500' : 'stroke-white dark:stroke-gray-900'} strokeDasharray={on ? undefined : '4 3'} />; })}
      {marks.map((m) => {
        const [a, b] = handlesOf(m, HANDLE_OFF / s);
        return (
          <g key={`w${m.i}`} data-width-mark={m.i}>
            <line x1={X(a.x)} y1={Y(a.y)} x2={X(b.x)} y2={Y(b.y)} className="stroke-white dark:stroke-gray-900" strokeWidth={3} strokeLinecap="round" />
            <line x1={X(a.x)} y1={Y(a.y)} x2={X(b.x)} y2={Y(b.y)} className="stroke-amber-500" strokeWidth={1.25} />
            {[a, b].map(h => <rect key={h.side} data-width-handle={`${m.i}:${h.side}`} x={X(h.x) - 4.5 * big} y={Y(h.y) - 4.5 * big} width={9 * big} height={9 * big} rx={1.5} transform={`rotate(45 ${X(h.x)} ${Y(h.y)})`} className="fill-amber-500 stroke-white dark:stroke-gray-900" strokeWidth={1.5} />)}
          </g>
        );
      })}
      {knots.map(q => <circle key={q.i} data-stroke-knot={q.i} cx={X(q.x)} cy={Y(q.y)} r={5 * big} className="fill-white stroke-brand-600" strokeWidth={2} />)}
    </g>
  );
};
export const StrokeLayer = memo(StrokeLayerPlain);
