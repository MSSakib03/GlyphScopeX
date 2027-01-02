// The parts the two tracing dialogs share: the dialog itself (a full screen on a phone), a slider a thumb can
// take, a tick box, the picture with what is drawn over it, and the handles that cut and square it.

import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { Button, DialogPanel } from '../components/UIComponents';
import { cn } from '../utils/utils';
import { cornersFit, dragCrop } from './traceFlow';
import { paintPicture, dragOn } from './traceCanvas';
import { radioKeys } from './tools';

/**
 * A tracing dialog: a sheet over the whole screen on a phone, a panel on anything wider. Enter does `onEnter`
 * unless the key belongs to what has the focus (a button, a box where text is typed over several lines).
 */
export const TraceShell = ({ title, closeLabel, onClose, onEnter, footer, children, name }) => {
  const onKey = (e) => {
    if (e.key !== 'Enter' || e.defaultPrevented || e.isComposing || e.shiftKey) return;
    if (e.target.closest?.('button, a, textarea, select, [data-own-enter]')) return;
    e.preventDefault(); onEnter?.();
  };
  return (
    <div className="fixed inset-0 z-[70] bg-gray-950/40 flex items-stretch sm:items-start justify-center sm:pt-[3vh] sm:px-3" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <DialogPanel role="dialog" aria-modal="true" aria-label={title} data-trace-dialog={name} onKeyDown={onKey}
        className="w-full sm:max-w-5xl 2xl:max-w-6xl h-[100dvh] sm:h-auto sm:max-h-[94dvh] flex flex-col bg-white dark:bg-gray-900 sm:rounded-xl sm:border border-gray-200 dark:border-gray-700 shadow-2xl overflow-hidden">
        <div className="flex items-center pl-4 pr-1 h-12 border-b border-gray-100 dark:border-gray-800 shrink-0">
          <h2 className="flex-1 min-w-0 truncate text-sm font-semibold text-gray-900 dark:text-white">{title}</h2>
          <button type="button" onClick={onClose} aria-label={closeLabel} className="w-10 h-10 flex items-center justify-center rounded-lg text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-100 hover:bg-gray-100 dark:hover:bg-gray-800"><X size={18} /></button>
        </div>
        {children}
        {footer && <div className="flex flex-wrap items-center justify-end gap-2 px-3 sm:px-4 py-2.5 border-t border-gray-100 dark:border-gray-800 shrink-0 sheet-panel">{footer}</div>}
      </DialogPanel>
    </div>
  );
};

/** A footer button: 40 px tall, so a thumb finds it. */
export const BigButton = ({ className, ...rest }) => <Button {...rest} className={cn('min-h-10', className)} />;

const RANGE = 'flex-1 min-w-0 h-10 [@media(pointer:fine)]:h-8 appearance-none bg-transparent cursor-pointer disabled:opacity-40 disabled:cursor-default focus:outline-none '
  + '[&::-webkit-slider-runnable-track]:h-1.5 [&::-webkit-slider-runnable-track]:rounded-full [&::-webkit-slider-runnable-track]:bg-gray-200 dark:[&::-webkit-slider-runnable-track]:bg-gray-700 '
  + '[&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-6 [&::-webkit-slider-thumb]:h-6 [&::-webkit-slider-thumb]:-mt-[9px] [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-solid [&::-webkit-slider-thumb]:border-brand-600 [&::-webkit-slider-thumb]:shadow '
  + 'focus-visible:[&::-webkit-slider-thumb]:ring-4 focus-visible:[&::-webkit-slider-thumb]:ring-brand-500/30 '
  + '[&::-moz-range-track]:h-1.5 [&::-moz-range-track]:rounded-full [&::-moz-range-track]:bg-gray-200 dark:[&::-moz-range-track]:bg-gray-700 '
  + '[&::-moz-range-thumb]:w-5 [&::-moz-range-thumb]:h-5 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:bg-white [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-solid [&::-moz-range-thumb]:border-brand-600';

/** A slider with its name before it and its value after: the thumb is 24 px, the row 40. */
export const Slide = ({ label, value, min, max, step = 1, onChange, show, disabled = false, after = null }) => (
  <div className="flex items-center gap-2 min-h-10 [@media(pointer:fine)]:min-h-8">
    <span className="w-[5.5rem] shrink-0 text-xs text-gray-600 dark:text-gray-300">{label}</span>
    <input type="range" min={min} max={max} step={step} value={value} disabled={disabled} aria-label={label} onChange={(e) => onChange(Number(e.target.value))} className={RANGE} />
    <span className="w-10 shrink-0 text-right text-[11px] tabular-nums text-gray-500 dark:text-gray-400">{show ?? value}</span>
    {after}
  </div>
);

/** A tick box with its words: the whole row takes the tap. */
export const Tick = ({ checked, onChange, children, disabled = false }) => (
  <label className={cn('flex items-center gap-2 min-h-10 [@media(pointer:fine)]:min-h-7 text-xs text-gray-700 dark:text-gray-200', disabled && 'opacity-50')}>
    <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} className="w-4 h-4 accent-brand-600 shrink-0" />
    <span>{children}</span>
  </label>
);

/** The heading of one step: its number in a ring, its name, and a word of help. */
export const Step = ({ n, title, hint, children }) => (
  <section className="space-y-1">
    <h3 className="flex items-center gap-2 text-xs font-semibold text-gray-900 dark:text-white">
      {n !== undefined && <span className="w-5 h-5 rounded-full bg-brand-600 text-onpress text-[11px] flex items-center justify-center shrink-0">{n}</span>}{title}
    </h3>
    {hint && <p className="text-[11px] leading-snug text-gray-500 dark:text-gray-400">{hint}</p>}
    {children}
  </section>
);

/** A word of warning, or of advice. */
export const Note = ({ tone = 'warn', children }) => (
  <p role={tone === 'warn' ? 'status' : undefined} className={cn('text-xs leading-snug rounded-lg px-2.5 py-2', tone === 'warn' ? 'bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300' : 'bg-gray-50 text-gray-600 dark:bg-gray-800/60 dark:text-gray-300')}>{children}</p>
);

/** Work that is going on, with how far it is and a way to stop it. */
export const Working = ({ text, done = 0, total = 0, onCancel, cancelLabel }) => (
  <div role="status" className="flex items-center gap-3 flex-1 min-w-0">
    <div className="flex-1 min-w-0">
      <p className="text-xs text-gray-700 dark:text-gray-200 truncate">{text}</p>
      <div className="mt-1 h-1.5 rounded-full bg-gray-200 dark:bg-gray-700 overflow-hidden"><div className={cn('h-full bg-brand-600 rounded-full transition-all', !total && 'w-1/3 animate-pulse')} style={total ? { width: `${Math.round((100 * done) / total)}%` } : undefined} /></div>
    </div>
    {onCancel && <BigButton variant="secondary" onClick={onCancel}>{cancelLabel}</BigButton>}
  </div>
);

/**
 * A picture as large as its room allows, with a drawing over it in the picture's own pixels.
 * `children(s)`: what is drawn over it (SVG), `s` = screen pixels for one pixel of the picture; `html(s)`: parts
 * laid over it that are not SVG. `pad`: room kept round it, for handles and names that reach over its edge.
 */
export const PictureStage = ({ pic, label, children, html = null, className, pad = 16 }) => {
  const room = useRef(null); const canvas = useRef(null); const { data = null, width = 0, height = 0 } = pic || {}; const [size, setSize] = useState(null);
  useEffect(() => {
    const el = room.current; if (!el) return undefined;
    const fit = () => setSize((old) => { const w = el.clientWidth; const h = el.clientHeight; return old && old.w === w && old.h === h ? old : { w, h }; });
    fit(); const ro = new ResizeObserver(fit); ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const s = pic && size && size.w > 4 * pad && size.h > 4 * pad ? Math.min((size.w - 2 * pad) / pic.width, (size.h - 2 * pad) / pic.height) : 0;
  const shown = s > 0;
  useEffect(() => {
    if (!data || !shown || !canvas.current) return undefined;
    let live = true; paintPicture(canvas.current, { data, width, height }, () => live);
    return () => { live = false; };
  }, [data, width, height, shown]); // (by the pixels: painted once for a picture, not again at every move of a handle or a slider)
  return (
    <div ref={room} className={cn('relative w-full h-full min-h-0 flex items-center justify-center overflow-hidden', className)}>
      {shown && (
        <div className="relative shrink-0 shadow-sm" style={{ width: Math.round(pic.width * s), height: Math.round(pic.height * s) }}>
          <canvas ref={canvas} role="img" aria-label={label} className="absolute inset-0 w-full h-full bg-white" />
          <svg data-stage-svg viewBox={`0 0 ${pic.width} ${pic.height}`} preserveAspectRatio="none" className="on-paper absolute inset-0 w-full h-full overflow-visible touch-none select-none">{children?.(s)}</svg>
          {html?.(s)}
        </div>
      )}
    </div>
  );
};

const HANDLES = [['nw', 0, 0], ['n', 0.5, 0], ['ne', 1, 0], ['e', 1, 0.5], ['se', 1, 1], ['s', 0.5, 1], ['sw', 0, 1], ['w', 0, 0.5]];
const CURSOR = { nw: 'nwse-resize', se: 'nwse-resize', ne: 'nesw-resize', sw: 'nesw-resize', n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize' };
const NUDGE = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

/**
 * The cut of a picture: what lies outside is dimmed, and eight handles pull its sides and corners (each takes a
 * tap 40 px wide; the arrow keys move the one that has the focus). `crop`: shares of the picture, 0 to 1.
 */
export const CropHandles = ({ w, h, s, crop, onChange, names }) => {
  const x0 = crop.x0 * w; const y0 = crop.y0 * h; const x1 = crop.x1 * w; const y1 = crop.y1 * h; const u = 1 / s;
  const begin = (handle) => (e) => { const from = crop; dragOn(e, { s, onMove: (dx, dy) => onChange(dragCrop(from, handle, dx / w, dy / h)) }); };
  const key = (handle) => (e) => { const d = NUDGE[e.key]; if (!d) return; e.preventDefault(); const step = (e.shiftKey ? 10 : 2) * u; onChange(dragCrop(crop, handle, (d[0] * step) / w, (d[1] * step) / h)); };
  return (
    <g>
      <path d={`M0 0H${w}V${h}H0ZM${x0} ${y0}V${y1}H${x1}V${y0}Z`} fillRule="evenodd" className="fill-gray-950/45 pointer-events-none" />
      <rect x={x0} y={y0} width={x1 - x0} height={y1 - y0} fill="transparent" className="stroke-white cursor-move" strokeWidth={1.5 * u} strokeDasharray={`${5 * u} ${4 * u}`} onPointerDown={begin('move')} />
      {HANDLES.map(([id, fx, fy]) => {
        const cx = x0 + (x1 - x0) * fx; const cy = y0 + (y1 - y0) * fy;
        return (
          <g key={id} role="slider" tabIndex={0} aria-label={names[id]} aria-valuenow={Math.round(100 * (id.includes('w') ? crop.x0 : id.includes('e') ? crop.x1 : id.includes('n') ? crop.y0 : crop.y1))} aria-valuemin={0} aria-valuemax={100}
            onPointerDown={begin(id)} onKeyDown={key(id)} style={{ cursor: CURSOR[id] }} className="outline-none group">
            <circle cx={cx} cy={cy} r={20 * u} fill="transparent" />
            <rect x={cx - 6 * u} y={cy - 6 * u} width={12 * u} height={12 * u} rx={2 * u} className="fill-paper stroke-brand-600 group-focus-visible:stroke-amber-500" strokeWidth={2 * u} />
          </g>
        );
      })}
    </g>
  );
};

/** Four corners to put on the corners of the paper: the shape between them is pulled square. */
export const CornerHandles = ({ w, h, s, corners, onChange, names }) => {
  const u = 1 / s; const ok = cornersFit(corners);
  const clampTo = (p) => ({ x: Math.max(0, Math.min(w, p.x)), y: Math.max(0, Math.min(h, p.y)) });
  const set = (i, p) => onChange(corners.map((c, k) => (k === i ? clampTo(p) : c)));
  const begin = (i) => (e) => { const from = corners[i]; dragOn(e, { s, onMove: (dx, dy) => set(i, { x: from.x + dx, y: from.y + dy }) }); };
  const key = (i) => (e) => { const d = NUDGE[e.key]; if (!d) return; e.preventDefault(); const step = (e.shiftKey ? 10 : 2) * u; set(i, { x: corners[i].x + d[0] * step, y: corners[i].y + d[1] * step }); };
  return (
    <g>
      <path d={`M0 0H${w}V${h}H0ZM${corners.map(c => `${c.x} ${c.y}`).join('L')}Z`} fillRule="evenodd" className="fill-gray-950/45 pointer-events-none" />
      <path d={`M${corners.map(c => `${c.x} ${c.y}`).join('L')}Z`} fill="none" className={ok ? 'stroke-brand-500' : 'stroke-red-500'} strokeWidth={2 * u} />
      {corners.map((c, i) => (
        <g key={i} role="slider" tabIndex={0} aria-label={names[i]} aria-valuenow={Math.round(c.x)} aria-valuemin={0} aria-valuemax={Math.round(w)} onPointerDown={begin(i)} onKeyDown={key(i)} className="outline-none group cursor-grab">
          <circle cx={c.x} cy={c.y} r={22 * u} fill="transparent" />
          <circle cx={c.x} cy={c.y} r={9 * u} className="fill-white/90 stroke-brand-600 group-focus-visible:stroke-amber-500" strokeWidth={2.5 * u} />
          <circle cx={c.x} cy={c.y} r={1.8 * u} className="fill-brand-700" />
        </g>
      ))}
    </g>
  );
};

const choiceKeys = radioKeys();
/** A row of choices where one is taken, each 40 px tall under a finger: one stop for Tab, the arrow keys go through them. */
export const Choice = ({ options, value, onChange, label }) => (
  <div role="radiogroup" aria-label={label} onKeyDown={choiceKeys} className="flex flex-wrap gap-1.5">
    {options.map(o => (
      <button type="button" key={o.value} role="radio" aria-checked={value === o.value} tabIndex={value === o.value ? 0 : -1} disabled={o.disabled} title={o.title} onClick={() => onChange(o.value)}
        className={cn('flex-1 min-w-[7rem] min-h-10 px-2.5 py-1.5 rounded-lg border text-left text-xs leading-tight transition-colors disabled:opacity-40',
          value === o.value ? 'border-brand-600 bg-brand-50 text-brand-900 dark:bg-brand-950/50 dark:text-brand-100 dark:border-brand-500' : 'border-gray-200 text-gray-700 hover:border-gray-300 dark:border-gray-700 dark:text-gray-200 dark:hover:border-gray-600')}>
        <span className="block font-medium">{o.label}</span>
        {o.hint && <span className="block text-[11px] text-gray-500 dark:text-gray-400">{o.hint}</span>}
      </button>
    ))}
  </div>
);
