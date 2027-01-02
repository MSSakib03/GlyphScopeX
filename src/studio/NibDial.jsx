// The nib dial: a round dial with the nib's edge drawn on it as a bar, lying on the baseline as the pen is
// held. The bar is turned with the pointer or the arrow keys; the angle is written under it, anticlockwise
// from the baseline, as calligraphers say it.

import React, { useRef, useState } from 'react';
import { cn } from '../utils/utils';
import { useT } from '../fontlab/i18n';
import { NIB_ANGLES, angleOnDial } from './brushList';

/** The nib alone, small: for the button that opens its settings. */
export const NibMark = ({ angle = 0, thinness = 0.1, size = 20, off = false, className }) => {
  const r = size / 2; const long = r * 0.86; const thick = Math.max(1.6, long * 2 * Math.min(1, thinness) * 0.5);
  return (
    <svg width={size} height={size} viewBox={`${-r} ${-r} ${size} ${size}`} className={cn('shrink-0', className)} aria-hidden="true">
      <circle r={r - 0.75} fill="none" stroke="currentColor" strokeOpacity={0.35} strokeWidth={1} />
      <line x1={-r + 2} x2={r - 2} y1={0} y2={0} stroke="currentColor" strokeOpacity={0.25} strokeWidth={1} strokeDasharray="1.5 1.5" />
      <rect x={-long} y={-thick / 2} width={long * 2} height={thick} rx={thick > 3 ? 0.6 : 0} transform={`rotate(${-angle})`} fill="currentColor" fillOpacity={off ? 0.35 : 1} />
    </svg>
  );
};

/**
 * @param angle     degrees of the nib's edge, anticlockwise from the baseline (0–179)
 * @param thinness  the nib's short side as a share of its long side (how thick the bar is drawn)
 * @param onChange  (degrees) → void
 * @param off       the nib turns with the line: its angle is not held, the dial is pale
 * @param onThinness (share) → void: the bar's long side can be dragged to make the nib thicker or thinner
 * @param size      the dial across, in pixels
 */
const NibDial = ({ angle, thinness = 0.1, onChange, onThinness = null, off = false, size = 132, chips = NIB_ANGLES }) => {
  const t = useT(); const el = useRef(null); const held = useRef(false);
  const r = size / 2; const long = r - 16; const thick = Math.max(3, Math.min(long * 1.2, long * 2 * thinness));
  const at = (e) => { const b = el.current.getBoundingClientRect(); return angleOnDial(e.clientX - (b.left + b.width / 2), e.clientY - (b.top + b.height / 2), e.shiftKey ? 1 : 5); };
  const turn = (e) => { const a = at(e); if (a !== null && a !== angle) onChange(a); };
  const fingers = useRef(new Map()); const twist = useRef(null); const fat = useRef(false);
  /** The way from one finger to the other, in degrees: two fingers laid on the dial turn the nib by as much as they turn. */
  const between = () => { const [a, b] = [...fingers.current.values()]; return (Math.atan2(-(b.y - a.y), b.x - a.x) * 180) / Math.PI; };
  const onBar = (e) => { const b = el.current.getBoundingClientRect(); const x = e.clientX - (b.left + b.width / 2); const y = e.clientY - (b.top + b.height / 2); const a = (angle * Math.PI) / 180; return { along: x * Math.cos(a) - y * Math.sin(a), across: Math.abs(x * Math.sin(a) + y * Math.cos(a)) }; };
  const down = (e) => { if (e.button) return; e.preventDefault(); held.current = true; el.current.setPointerCapture?.(e.pointerId); el.current.focus({ preventScroll: true });
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (fingers.current.size === 2) { twist.current = { from: between(), angle }; fat.current = false; return; }
    const q = onBar(e); fat.current = !!onThinness && Math.abs(q.along) < long * 0.35 && Math.abs(q.across - thick / 2) < 12; if (!fat.current) turn(e); };
  const move = (e) => {
    if (!held.current) return; if (fingers.current.has(e.pointerId)) fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (twist.current && fingers.current.size === 2) { onChange(((Math.round(twist.current.angle + between() - twist.current.from) % 180) + 180) % 180); return; }
    if (fat.current) { onThinness(Math.max(0.02, Math.min(1, Math.round((onBar(e).across / long) * 100) / 100))); return; } if (!twist.current) turn(e);
  };
  const up = (e) => { fingers.current.delete(e.pointerId); if (!fingers.current.size) { held.current = false; twist.current = null; fat.current = false; } };
  const [typed, setTyped] = useState(null); const take = () => { const v = Number(typed); setTyped(null); if (typed !== null && typed.trim() !== '' && Number.isFinite(v)) onChange(((Math.round(v) % 180) + 180) % 180); };
  const keys = (e) => {
    const by = { ArrowLeft: 1, ArrowUp: 1, ArrowRight: -1, ArrowDown: -1, PageUp: 15, PageDown: -15 }[e.key]; // (anticlockwise is more)
    if (!by && e.key !== 'Home' && e.key !== 'End') return;
    e.preventDefault(); e.stopPropagation();
    const to = e.key === 'Home' ? 0 : e.key === 'End' ? 179 : (((angle + by * (e.shiftKey && Math.abs(by) === 1 ? 5 : 1)) % 180) + 180) % 180;
    onChange(to);
  };
  const ticks = Array.from({ length: 12 }, (_, i) => i * 15);
  return (
    <div className="flex items-center gap-3">
      <div className="shrink-0 flex flex-col items-center gap-1">
        <svg ref={el} width={size} height={size} viewBox={`${-r} ${-r} ${size} ${size}`} role="slider" tabIndex={0} aria-label={t('Pen angle')} aria-valuemin={0} aria-valuemax={179} aria-valuenow={angle} aria-valuetext={t('{n}° from the baseline', { n: angle })}
          onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={keys} data-nib-dial
          className={cn('touch-none select-none cursor-grab active:cursor-grabbing rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 text-gray-900 dark:text-gray-100', off && 'opacity-60')}>
          <circle r={r - 1} className="fill-gray-50 dark:fill-gray-950 stroke-gray-300 dark:stroke-gray-600" strokeWidth={1} />
          {ticks.map(a => <line key={a} x1={r - (a % 45 ? 5 : 9)} x2={r - 2} y1={0} y2={0} transform={`rotate(${-a})`} className="stroke-gray-400 dark:stroke-gray-500" strokeWidth={1} />)}
          {ticks.map(a => <line key={`o${a}`} x1={-(r - (a % 45 ? 5 : 9))} x2={-(r - 2)} y1={0} y2={0} transform={`rotate(${-a})`} className="stroke-gray-400 dark:stroke-gray-500" strokeWidth={1} />)}
          {/* the baseline the letter stands on */}
          <line x1={-r + 12} x2={r - 12} y1={0} y2={0} className="stroke-amber-500/70" strokeWidth={1} strokeDasharray="3 3" />
          <g transform={`rotate(${-angle})`}>
            <rect x={-long} y={-thick / 2} width={long * 2} height={thick} rx={1} fill="currentColor" />
            {onThinness && [-1, 1].map(d => <rect key={d} data-nib-thickness x={-9} y={d * (thick / 2) - 3} width={18} height={6} rx={3} className="fill-amber-400 stroke-white dark:stroke-gray-900" strokeWidth={1} />)}
            <circle cx={long} cy={0} r={7} className="fill-white dark:fill-gray-900 stroke-brand-600" strokeWidth={2.5} />
            <circle cx={-long} cy={0} r={4} className="fill-white dark:fill-gray-900 stroke-brand-600" strokeWidth={2} />
          </g>
        </svg>
        {typed === null ? <button type="button" data-nib-angle onClick={() => setTyped(String(angle))} title={t('Type the angle')} className="min-w-10 h-6 max-md:h-10 rounded text-[12px] font-semibold tabular-nums text-gray-800 dark:text-gray-100 hover:bg-gray-100 dark:hover:bg-gray-800">{angle}°</button>
          : <input autoFocus inputMode="numeric" aria-label={t('Pen angle')} value={typed} onFocus={(e) => e.target.select()} onChange={(e) => setTyped(e.target.value)} onBlur={take} onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setTyped(null); }} className="w-12 h-6 max-md:h-10 rounded border border-gray-300 dark:border-gray-600 bg-transparent text-center text-[12px] py-0 px-1" />}
      </div>
      <div className="min-w-0 space-y-1.5">
        <p className={cn('text-[11px] leading-snug text-gray-500 dark:text-gray-400', size < 120 && 'sr-only')}>{t(off ? 'This nib turns with the line, so its angle is not held.' : 'Turn the bar: it is the edge of your nib on the baseline. Strokes along it are thin, across it thick.')}</p>
        <div className="flex flex-wrap gap-1" role="group" aria-label={t('Usual pen angles')}>
          {chips.map(([deg, label, about]) => <button key={deg} type="button" onClick={() => onChange(deg)} aria-pressed={angle === deg} title={t(about)} className={cn('h-7 max-md:h-10 max-md:min-w-10 px-2 rounded-full border text-[11px] tabular-nums', angle === deg ? 'bg-brand-600 border-brand-600 text-onpress' : 'border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:border-brand-400')}>{t(label)}</button>)}
        </div>
      </div>
    </div>
  );
};

export default NibDial;
