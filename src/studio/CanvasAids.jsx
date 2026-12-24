// What the drawing aids show on the canvas: the rulers with their marks and handles, the axis of the
// mirror, the word beside the pointer, and the magnifier over a finger.

import React, { useMemo } from 'react';
import { marksOf, rulerHandles, rulerPath, SHAPES } from '../fontlab/engine/rulers';
import { useT } from '../fontlab/i18n';

const LONG = [5, 8, 12]; // px, the small, middle and large marks

const OneRuler = ({ ruler, scale, X, Y, picked, size }) => {
  const t = useT();
  const path = rulerPath(ruler, X, Y);
  const marks = useMemo(() => marksOf(ruler, { scale }), [ruler, scale]);
  const seen = marks.map(m => ({ ...m, sx: X(m.x), sy: Y(m.y) })).filter(m => m.sx > -20 && m.sy > -20 && m.sx < size.w + 20 && m.sy < size.h + 20);
  const name = `${t('Ruler')}: ${t(SHAPES[ruler.shape].name)}`;
  return (
    <g role="group" aria-label={name} className="pointer-events-none" data-ruler={ruler.id}>
      <path d={path} fill="none" className={picked ? 'stroke-teal-500/30' : 'stroke-teal-500/15'} strokeWidth={14} strokeLinejoin="round" />
      <path d={seen.map(m => `M${m.sx.toFixed(1)} ${m.sy.toFixed(1)}l${(m.nx * LONG[m.size]).toFixed(1)} ${(-m.ny * LONG[m.size]).toFixed(1)}`).join('')} fill="none" className="stroke-teal-700/60 dark:stroke-teal-300/60" strokeWidth={1} />
      <path d={path} fill="none" className="stroke-teal-600 dark:stroke-teal-400" strokeWidth={1.6} strokeLinejoin="round" strokeDasharray={ruler.lock ? '7 4' : undefined} />
      {seen.filter(m => m.label && m.at).map(m => <text key={`${m.path}:${m.at}`} x={m.sx + m.nx * 20} y={m.sy - m.ny * 20 + 3} textAnchor="middle" className="fill-teal-700 dark:fill-teal-300 text-[9px] tabular-nums">{m.label}</text>)}
      {picked && rulerHandles(ruler).map(h => <circle key={h.id} cx={X(h.x)} cy={Y(h.y)} r={6} className="fill-white dark:fill-gray-950 stroke-teal-600 dark:stroke-teal-400" strokeWidth={2} />)}
      {picked && !ruler.lock && <circle cx={X(ruler.x)} cy={Y(ruler.y)} r={3} className="fill-teal-600 dark:fill-teal-400" />}
    </g>
  );
};
export const CanvasRulers = ({ rulers, pick, ...rest }) => <>{rulers.filter(r => !r.hide).map(r => <OneRuler key={r.id} ruler={r} picked={r.id === pick} {...rest} />)}</>;

/** The line, or both, that a drawing is mirrored at. */
export const MirrorAxis = ({ axis, X, Y, size }) => (
  <g className="stroke-fuchsia-500 pointer-events-none" strokeWidth={1.2} strokeDasharray="10 4 2 4">
    {Number.isFinite(axis.x) && <line x1={X(axis.x)} x2={X(axis.x)} y1={0} y2={size.h} />}
    {Number.isFinite(axis.y) && <line x1={0} x2={size.w} y1={Y(axis.y)} y2={Y(axis.y)} />}
  </g>
);

/** A word or a measure beside the pointer; above a finger, which covers what is under it. */
export const Note = ({ at, text, size }) => {
  const w = text.length * 6.6 + 14; const x = Math.max(4, Math.min(size.w - w - 4, at.touch ? at.sx - w / 2 : at.sx + 16)); const y = Math.max(26, at.touch ? at.sy - 62 : at.sy + 24);
  return <g className="pointer-events-none"><rect x={x} y={y - 14} width={w} height={20} rx={5} className="fill-gray-900/85 dark:fill-gray-100/90" /><text x={x + w / 2} y={y} textAnchor="middle" className="fill-white dark:fill-gray-900 text-[12px] font-semibold tabular-nums">{text}</text></g>;
};

const R = 48; const BIG = 3;
/** A round window over the finger with what lies under it, three times as large. `at`: the place shown, on screen. */
export const Loupe = ({ at, path, transform, size }) => {
  const x = Math.max(R + 4, Math.min(size.w - R - 4, at.sx)); const y = at.sy - R - 54 < 4 ? Math.min(size.h - R - 4, at.sy + R + 54) : at.sy - R - 54;
  return (
    <g className="pointer-events-none" aria-hidden="true">
      <clipPath id="loupe"><circle cx={x} cy={y} r={R} /></clipPath>
      <circle cx={x} cy={y} r={R} className="fill-white dark:fill-gray-950" />
      <g clipPath="url(#loupe)"><g transform={`translate(${x},${y}) scale(${BIG}) translate(${-at.sx},${-at.sy})`}><path d={path} transform={transform} className="fill-gray-300 dark:fill-gray-600 stroke-gray-900 dark:stroke-gray-100" strokeWidth={1.3} vectorEffect="non-scaling-stroke" /></g>
        <path d={`M${x - R} ${y}h${R - 7}M${x + 7} ${y}h${R - 7}M${x} ${y - R}v${R - 7}M${x} ${y + 7}v${R - 7}`} className="stroke-brand-500/50" strokeWidth={1} /><circle cx={x} cy={y} r={4.5} fill="none" className="stroke-brand-600 dark:stroke-brand-400" strokeWidth={2} /></g>
      <circle cx={x} cy={y} r={R} fill="none" className="stroke-gray-400 dark:stroke-gray-500" strokeWidth={2} />
    </g>
  );
};
