// What stands beside points and curves while they are changed: the place of a point as it is dragged, the line between
// the two handles of a curve (pulled, it makes the curve rounder or squarer), and the weak spots of an outline, each
// with a button that mends it. What they show is worked out in pointEdits.js.

import React from 'react';
import { Wrench } from 'lucide-react';
import { useT } from '../fontlab/i18n';
import { cn } from '../utils/utils';
import { textWide } from './textWide';
import { useLive } from './liveStore';
import { MARK_LOOKS } from './lightDrag';

/** What is said beside a place of the page: it stands upright there, at the same distance, however the page is turned (viewTurn.js). Inside, 0, 0 is the place. */
export const Beside = ({ x, y, children }) => <g transform={`translate(${x},${y})`}><g className="stands">{children}</g></g>;

/** A small dark tag at a place on the screen, kept inside the canvas. */
export const PlaceTag = ({ x, y, text, size, touch = false }) => {
  const w = textWide(text) + 12; const up = touch ? 56 : 14; // (over the finger, not under it)
  const left = Math.max(4, Math.min(size.w - w - 4, touch ? x - w / 2 : x + 14)); const top = y - up - 18 < 4 ? y + 18 : y - up - 18;
  return (
    <g data-place-tag={text} className="pointer-events-none" transform={`translate(${left},${top})`}>
      <rect width={w} height={18} rx={4} className="fill-gray-900/85 dark:fill-gray-100/90" />
      <text x={w / 2} y={13} textAnchor="middle" className="fill-white dark:fill-gray-900 text-[11px] font-medium tabular-nums">{text}</text>
    </g>
  );
};

/** The marks of all points of a heavy letter. `paths`: from `markPaths`. */
export const HeavyMarks = ({ paths }) => MARK_LOOKS.map(({ k, look, width }) => <path key={k} data-heavy={k} d={paths.get(k) || ''} className={look} strokeWidth={width} />);

/** `PlaceTag` while a heavy letter is dragged (lightDrag.js). `at`: a store with { x, y, text } or null. */
export const LightTag = ({ at, size, touch }) => { const v = useLive(at); return v && <PlaceTag {...v} size={size} touch={touch} />; };

/** The line between the handles of each chosen curve, with its tension in the middle. `lines`: from `tensionLines`. */
export const TensionLines = ({ lines, X, Y, touch = false }) => lines.map(l => (
  <g key={`${l.ci}:${l.i}`} data-tension={l.percent} className="cursor-move">
    <line x1={X(l.a.x)} y1={Y(l.a.y)} x2={X(l.b.x)} y2={Y(l.b.y)} className="stroke-amber-600/70 dark:stroke-amber-400/70 pointer-events-none" strokeWidth={1} strokeDasharray="3 3" />
    <circle cx={X(l.mid.x)} cy={Y(l.mid.y)} r={touch ? 8 : 4.5} className="fill-amber-300 dark:fill-amber-400 stroke-amber-800" strokeWidth={1.25} />
    <Beside x={X(l.mid.x)} y={Y(l.mid.y)}><text x={touch ? 12 : 8} y={-6} className="fill-amber-800 dark:fill-amber-300 text-[10px] font-semibold tabular-nums pointer-events-none">{l.percent}%</text></Beside>
  </g>
));

/** The worst places of the outline, three at most, named where they are; a press mends one. `top`: where the bar over the canvas ends. `spots`: from `weakSpots`; `at`: a place of the letter in the window. */
export const WeakSpots = ({ spots, at, size, top = 4, onMend }) => {
  const t = useT(); const used = []; const step = globalThis.matchMedia?.('(pointer: coarse)').matches ? 44 : 34; // (under a finger they are 40 px tall)
  return spots.map((q) => {
    const w = 76 + t(q.label, q.vars).length * 6; /* as wide as its words, so that none ends outside the window */ const spot = at(q.at); const x = Math.max(4, Math.min(size.w - w, spot.x + 12)); let y = Math.max(top, Math.min(size.h - 44, spot.y - 14));
    while (used.some(u => Math.abs(u.y - y) < step && Math.abs(u.x - x) < w)) y += step; // one beside another, never over it
    used.push({ x, y });
    return (
      <React.Fragment key={`${q.ci}:${q.i}:${q.kind}`}>
        <span aria-hidden="true" className="absolute z-10 w-3 h-3 -ml-1.5 -mt-1.5 rounded-full border-2 border-red-600 dark:border-red-400 pointer-events-none" style={{ left: spot.x, top: spot.y }} />
        <button type="button" data-weak-spot={q.kind} onPointerDown={(e) => e.stopPropagation()} onClick={() => onMend(q)} title={t('{what}: mend it', { what: t(q.label, q.vars) })}
          className={cn('absolute z-10 h-7 [@media(pointer:coarse)]:h-10 px-2 flex items-center gap-1.5 rounded-md border border-red-300 dark:border-red-800 bg-white/95 dark:bg-gray-900/95 shadow-sm text-[11px] whitespace-nowrap text-gray-800 dark:text-gray-100 hover:bg-red-50 dark:hover:bg-gray-800')} style={{ left: x, top: y }}>
          {t(q.label, q.vars)}<span className="flex items-center gap-1 font-semibold text-brand-700 dark:text-brand-300"><Wrench size={11} />{t('Mend')}</span>
        </button>
      </React.Fragment>
    );
  });
};
