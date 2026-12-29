// Small parts of the canvas that belong to the Pen: the stretch the next click would draw (it follows the
// pointer by itself, the canvas around it is not drawn again), and the chip beside the shape in hand with what
// keys do elsewhere: take a point back, close the shape, leave it as it is.

import React from 'react';
import { Check, CornerDownLeft, Undo2, X } from 'lucide-react';
import { cn } from '../utils/utils';
import { useT } from '../fontlab/i18n';
import { useLive } from './liveStore';
import { Beside } from './PointAids';
import { easyNext } from './easyPenTool';

/**
 * The Easy curve as the next click would leave it, drawn thin over the shape; near the first point: the shape as
 * closing would leave it, with a sign.
 * @param at       the store of the pointer ({ sx, sy, touch, shift, alt })
 * @param knots    the knots of the shape in hand
 * @param lines    whether clicks set corners (Alt: the other kind)
 * @param busy     () → whether something is being dragged (then nothing is shown)
 * @param toUnits  (pointer, last knot) → the place in the letter's units (Shift and snapping are the canvas's)
 * @param toScreen (knot) → [x, y] on the screen
 * @param transform the letter's place on the screen, for a path in its units
 */
export const EasyPreview = ({ at, knots, lines, busy, toUnits, toScreen, transform, closeAt = 11 }) => {
  const t = useT(); const c = useLive(at);
  if (!c || c.touch || !knots.length || busy()) return null;
  const first = toScreen(knots[0]); const closing = knots.length > 2 && Math.hypot(first[0] - c.sx, first[1] - c.sy) <= closeAt;
  if (!closing && knots.some((k) => { const p = toScreen(k); return Math.hypot(p[0] - c.sx, p[1] - c.sy) <= 9; })) return null; // (on a point: that is taken hold of, nothing is added)
  const to = toUnits(c, knots[knots.length - 1]); const d = easyNext(knots, to, lines !== !!c.alt, closing); if (!d) return null;
  const end = closing ? first : toScreen(to);
  return (
    <g className="pointer-events-none" data-pen-next={closing ? 'close' : 'next'}>
      <g transform={transform}><path d={d} fill="none" vectorEffect="non-scaling-stroke" strokeWidth={1.5} strokeDasharray={closing ? undefined : '5 4'} className={closing ? 'stroke-green-600 dark:stroke-green-400' : 'stroke-brand-500 dark:stroke-brand-400'} /></g>
      {closing
        ? <><circle cx={first[0]} cy={first[1]} r={11} className="fill-green-500/40 stroke-green-600" strokeWidth={2.5} />
          <Beside x={first[0]} y={first[1]}><text x={16} y={-12} className="fill-green-700 dark:fill-green-300 text-[11px] font-medium" style={{ paintOrder: 'stroke' }} stroke="var(--canvas-paper, #fff)" strokeWidth={3}>{t('Close the shape')}</text></Beside></>
        : (lines !== !!c.alt
          ? <rect x={end[0] - 3.5} y={end[1] - 3.5} width={7} height={7} className="fill-white dark:fill-gray-950 stroke-brand-500" strokeWidth={1.5} />
          : <circle cx={end[0]} cy={end[1]} r={4} className="fill-white dark:fill-gray-950 stroke-brand-500" strokeWidth={1.5} />)}
    </g>
  );
};

/**
 * The chip beside the shape the pen is drawing: Back · (Smooth / Corner) · Close · Done. Nothing here needs a key.
 * It stands at the foot of the canvas, in the middle, where a thumb finds it and no next point is hidden by it; when
 * the drawing comes down there, it goes to the top.
 * @param last  the last point of the shape on the screen ({ x, y })
 * @param size  the canvas ({ w, h }); `top`: what the options bar takes of it
 * @param touch 40 px buttons; else 28
 * @param corner whether the point in hand is a corner (null: this way of the pen has no such choice)
 */
export const PenChip = ({ last, size, top = 0, busy, touch, points, canClose, onBack, onClose, onDone, corner = null, onCorner }) => {
  const t = useT(); const h = touch ? 40 : 28; const wide = (corner === null ? 0 : touch ? 148 : 124) + (touch ? 232 : 196);
  const x = Math.max(6, (size.w - wide) / 2); const foot = size.h - h - (touch ? 16 : 12);
  const near = last.y > foot - 56 && last.x > x - 56 && last.x < x + wide + 56; const y = near ? top + 8 : foot;
  const btn = cn('flex items-center justify-center gap-1 rounded-md font-medium disabled:opacity-40 shrink-0', touch ? 'h-10 min-w-10 px-3 text-xs' : 'h-7 px-2 text-[11px]');
  const stop = (e) => e.stopPropagation();
  return (
    <div data-pen-chip className={cn('absolute z-20 flex items-center gap-0.5 p-0.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white/95 dark:bg-gray-900/95 shadow-md transition-opacity', busy && 'opacity-0 pointer-events-none')}
      style={{ left: x, top: y }} onPointerDown={stop} onPointerUp={stop} onMouseDown={stop} onClick={stop} onDoubleClick={stop} onContextMenu={stop} role="toolbar" aria-label={t('The shape being drawn')}>
      <button type="button" className={cn(btn, 'text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800')} onClick={onBack} title={`${t('Take the last point back')} (Backspace)`}><Undo2 size={touch ? 15 : 13} />{t('Back')}</button>
      {corner !== null && (
        <div className="flex bg-gray-100 dark:bg-gray-800 p-0.5 rounded-md shrink-0" role="radiogroup" aria-label={t('Kind of the point in hand')}>
          {[[false, 'Smooth'], [true, 'Corner']].map(([is, label]) => <button key={label} type="button" role="radio" aria-checked={corner === is} onClick={() => onCorner(is)} className={cn('rounded', touch ? 'h-10 px-2.5 text-xs' : 'h-6 px-2 text-[11px]', corner === is ? 'bg-white dark:bg-gray-950 text-brand-700 dark:text-brand-300 shadow-sm font-medium' : 'text-gray-600 dark:text-gray-300')}>{t(label)}</button>)}
        </div>
      )}
      <button type="button" className={cn(btn, 'text-brand-700 dark:text-brand-300 hover:bg-brand-50 dark:hover:bg-gray-800')} onClick={onClose} disabled={!canClose} title={t('Close the shape: Enter, or a click on the first point')}><CornerDownLeft size={touch ? 15 : 13} />{t('Close')}</button>
      <button type="button" className={cn(btn, 'bg-brand-600 text-white hover:bg-brand-700')} onClick={onDone} disabled={points < 2} title={t('Leave the shape as it is: Esc')}><Check size={touch ? 15 : 13} />{t('Done')}</button>
    </div>
  );
};

/**
 * "Simplify": a slider from true to the shape to as few points as can be, the count of points before and after
 * beside it while the canvas shows what would be left. Nothing is changed until Apply.
 * @param before, after  points on the curve now, and as the slider's place would leave them
 */
export const SimplifyStrip = ({ amount, before, after, size, touch, onAmount, onApply, onCancel }) => {
  const t = useT(); const wide = Math.min(size.w - 12, touch ? 348 : 430); const stop = (e) => e.stopPropagation();
  const btn = cn('flex items-center justify-center gap-1 rounded-md font-medium shrink-0', touch ? 'h-10 px-3 text-xs' : 'h-7 px-2 text-[11px]');
  return (
    <div data-simplify className="absolute z-20 flex flex-wrap items-center gap-x-2 gap-y-1 p-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white/95 dark:bg-gray-900/95 shadow-md"
      style={{ left: Math.max(6, (size.w - wide) / 2), width: wide, bottom: touch ? 16 : 12 }} onPointerDown={stop} onPointerUp={stop} onMouseDown={stop} onClick={stop} onDoubleClick={stop} onContextMenu={stop} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onCancel(); } else if (e.key === 'Enter') { e.stopPropagation(); if (!e.target.closest('button')) onApply(); /* (a button does what it says) */ } }} role="group" aria-label={t('Simplify')}>
      <span className="text-[11px] font-medium text-gray-700 dark:text-gray-200 shrink-0">{t('Simplify')}</span>
      <input type="range" min={0} max={100} value={amount} autoFocus onChange={(e) => onAmount(Number(e.target.value))} aria-label={t('How far the shape may give')} title={t('To the left the shape is kept exactly; to the right it gives a little for fewer points')} className={cn('flex-1 min-w-24 accent-brand-600', touch && 'h-10')} />
      <span data-simplify-count className="text-[11px] tabular-nums text-gray-600 dark:text-gray-300 shrink-0" aria-live="polite">{t('{a} → {b} points', { a: before, b: after })}</span>
      <span className="flex items-center gap-1 ml-auto">
        <button type="button" className={cn(btn, 'text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800')} onClick={onCancel} title="Esc"><X size={13} />{t('Cancel')}</button>
        <button type="button" className={cn(btn, 'bg-brand-600 text-white hover:bg-brand-700 disabled:opacity-40')} onClick={onApply} disabled={after >= before}><Check size={13} />{t('Apply')}</button>
      </span>
    </div>
  );
};

/** The sign that a line under way will close: a green ring at its start, with a word. */
export const CloseSign = ({ at }) => {
  const t = useT(); const c = useLive(at); if (!c) return null;
  return (
    <g className="pointer-events-none" data-close-sign>
      <circle cx={c.x} cy={c.y} r={11} className="fill-green-500/30 stroke-green-600" strokeWidth={2.5} />
      <Beside x={c.x} y={c.y}><text x={16} y={-12} className="fill-green-700 dark:fill-green-300 text-[11px] font-medium" style={{ paintOrder: 'stroke' }} stroke="var(--canvas-paper, #fff)" strokeWidth={3}>{t('Closes here')}</text></Beside>
    </g>
  );
};

/**
 * The places a live shape is pulled by: its size, corner radius, a star's inner corners, and a turn above its top.
 * @param at      the store of the recipe while a handle is dragged (null: the shape as it stands)
 * @param handles (recipe) → [{ id, x, y }] in the letter's units
 * @param X, Y    units → the screen
 */
export const ShapeHandles = ({ at, recipe, handles, X, Y, touch }) => {
  const t = useT(); const live = useLive(at); const list = handles(live || recipe); const z = touch ? 8 : 5;
  const names = { size: 'Size', radius: 'Corner radius', inner: 'Inner corners', thickness: 'Thickness', turn: 'Turn' };
  const turn = list.find(h => h.id === 'turn'); const s = live || recipe; const mid = { x: s.x + s.w / 2, y: s.y + s.h / 2 };
  return (
    <g data-shape-handles>
      {turn && <line x1={X(mid.x)} y1={Y(mid.y)} x2={X(turn.x)} y2={Y(turn.y)} className="stroke-brand-500/60 pointer-events-none" strokeWidth={1} strokeDasharray="3 3" />}
      {list.map(h => (h.id === 'size'
        ? <rect key={h.id} data-shape-handle={h.id} x={X(h.x) - z} y={Y(h.y) - z} width={2 * z} height={2 * z} className="fill-white dark:fill-gray-950 stroke-brand-600 dark:stroke-brand-400 pointer-events-none" strokeWidth={2}><title>{t(names[h.id])}</title></rect>
        : <circle key={h.id} data-shape-handle={h.id} cx={X(h.x)} cy={Y(h.y)} r={z} className={cn('stroke-brand-600 dark:stroke-brand-400 pointer-events-none', h.id === 'turn' ? 'fill-brand-600 dark:fill-brand-400' : 'fill-amber-300 dark:fill-amber-400')} strokeWidth={2}><title>{t(names[h.id])}</title></circle>))}
    </g>
  );
};
