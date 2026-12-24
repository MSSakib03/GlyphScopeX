// The small panels that float over the drawing window, as in FontLab: the glyph's name and metrics
// at the bottom, a solid preview, the variations sliders, the letters a conjunct is built from,
// the right-click menu, and what an empty glyph offers to begin with.

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { PenTool, Brush, ImagePlus, Combine, LayoutGrid, SlidersHorizontal, ArrowRight, Eraser, Shapes, X } from 'lucide-react';
import { cn } from '../utils/utils';
import { useT } from '../fontlab/i18n';
import { charOf, hex } from '../fontlab/labUtils';
import { contoursToPath } from '../fontlab/engine/outline';
import { mastersOf, interpolateGlyph } from '../fontlab/engine/masters';
import NumberField from './NumberField';
import { GlyphThumb } from './FontTab';
import { useCharName } from './useCharName';
import { dialogOpen, useTakesFocus } from './tools';

const box = 'rounded-lg border border-gray-200 dark:border-gray-700 bg-white/95 dark:bg-gray-900/95 shadow-md backdrop-blur-sm';
const num = { className: 'flex items-center gap-1 shrink-0', inputClassName: '!mt-0 !py-0.5 w-[3.6rem] text-center' };
const slim = { className: 'flex items-center gap-0.5 shrink-0', inputClassName: '!mt-0 !py-0.5 !px-0.5 w-[2.6rem] text-center' }; // on a phone, so that the next letter stays inside the bar

/** Name, code point, side bearings and width of the glyph being drawn. */
export const GlyphWidget = ({ g, advance, lsb, rsb, onSpacing, onStep, upNext, onOpenGlyph, room = 999, low = false }) => {
  const t = useT();
  const tight = room < 480; const field = tight ? slim : num; const sides = room >= 350;
  const title = useCharName(g.unicodes[0]) || (g.meta?.conjunct?.text ? `${t('Conjunct')} ${g.meta.conjunct.text}` : g.name);
  return (
    <div className={cn(box, low ? 'absolute bottom-1 right-1 z-10 flex items-center gap-1 px-1 h-8' : 'absolute bottom-2 left-1/2 -translate-x-1/2 z-10 flex items-center px-1.5 h-10 max-w-[calc(100%-1rem)]', !low && (tight ? 'gap-1.5' : 'gap-3'))} role="group" aria-label={t('Glyph')}>
      <button type="button" onClick={() => onStep(-1)} title={`${t('Previous glyph')} (,)`} aria-label={t('Previous glyph')} className="shrink-0 w-7 h-7 -mr-1.5 rounded-md text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-white">‹</button>
      <span className={cn('text-xl leading-none text-gray-900 dark:text-white', tight && 'min-w-0 max-w-[3.5rem] whitespace-nowrap overflow-hidden leading-[2rem]')}>{charOf(g) || g.meta?.conjunct?.text || ''}</span>
      <span className={cn('min-w-0 leading-tight max-sm:hidden', (low || room < 620) && 'hidden')}><span className="block truncate max-w-[11rem] text-xs font-semibold text-gray-800 dark:text-gray-100">{title}</span><span className="block truncate max-w-[11rem] text-[10px] text-gray-500 dark:text-gray-400 tabular-nums">{[title !== g.name && g.name, g.unicodes[0] !== undefined && hex(g.unicodes[0])].filter(Boolean).join(' · ') || t('No character')}</span></span>
      {!low && lsb !== null && sides && <NumberField label="⇤" ariaLabel={t('Left side')} title={t('Left side')} value={lsb} onChange={(v) => onSpacing({ lsb: v, rsb })} {...field} />}
      {!low && <NumberField label="↔" ariaLabel={t('Width')} title={t('Width')} value={advance ?? g.advance} min={0} onChange={(v) => onSpacing({ advance: v })} {...field} />}
      {!low && rsb !== null && sides && <NumberField label="⇥" ariaLabel={t('Right side')} title={t('Right side')} value={rsb} onChange={(v) => onSpacing({ lsb, rsb: v })} {...field} />}
      <button type="button" onClick={() => onStep(1)} title={`${t('Next glyph')} (.)`} aria-label={t('Next glyph')} className="shrink-0 w-7 h-7 -ml-1.5 rounded-md text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-white">›</button>
      {!low && upNext && <button type="button" onClick={() => onOpenGlyph(upNext.gid)} title={t('The next letter to draw')} className="shrink-0 flex items-center gap-1 h-7 px-2.5 max-sm:px-2 sm:-mr-1 rounded-full bg-brand-600 hover:bg-brand-700 text-white text-xs font-medium whitespace-nowrap"><span className="max-sm:hidden">{t('Next')}</span> <span className="text-base leading-none">{upNext.ch}</span><ArrowRight size={12} /></button>}
    </div>
  );
};

/** The glyph as it will print, small and solid, with the size of its ink. */
export const MiniPreview = ({ path, bounds, frame, advance }) => {
  const h = frame.top - frame.bottom; const w = Math.max(advance, h * 0.7);
  return (
    <div className={cn(box, 'absolute bottom-2 left-7 z-10 w-24 p-1 pointer-events-none max-lg:hidden')} aria-hidden="true">
      <svg viewBox={`${advance / 2 - w / 2} ${-frame.top} ${w} ${h}`} className="w-full h-16 text-gray-950 dark:text-white"><path d={path} transform="scale(1,-1)" fill="currentColor" /></svg>
      {bounds && <span className="block text-center text-[10px] text-gray-500 dark:text-gray-400 tabular-nums">{Math.round(bounds.xMax - bounds.xMin)} × {Math.round(bounds.yMax - bounds.yMin)}</span>}
    </div>
  );
};

/** The glyph between its masters: a slider for each axis and the result (FontLab's Variations). */
export const VariationsWidget = ({ project, gid, frame, top }) => {
  const t = useT();
  const info = useMemo(() => mastersOf(project), [project]);
  const [loc, setLoc] = useState({});
  const made = useMemo(() => interpolateGlyph(project, gid, loc), [project, gid, loc]);
  const h = frame.top - frame.bottom; const w = Math.max(made?.advance || 0, h * 0.8);
  return (
    <div style={{ top }} className={cn(box, 'absolute right-12 z-10 w-44 p-2 space-y-1.5 max-sm:hidden')} role="group" aria-label={t('Variations')}>
      <span className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400"><SlidersHorizontal size={11} /> {t('Variations')}</span>
      {made ? <svg viewBox={`${made.advance / 2 - w / 2} ${-frame.top} ${w} ${h}`} className="w-full h-20 text-gray-950 dark:text-white"><path d={contoursToPath(made.contours, 1)} transform="scale(1,-1)" fill="currentColor" /></svg>
        : <p className="text-[11px] text-amber-700 dark:text-amber-400">{t('Its points don’t match the main master')}</p>}
      {info.axes.map(a => (
        <label key={a.tag} className="flex items-center gap-1.5 text-[10px] text-gray-500 dark:text-gray-400"><span className="w-10 truncate" title={a.name}>{a.name || a.tag}</span>
          <input type="range" min={a.min} max={a.max} step={(a.max - a.min) / 100 || 1} value={loc[a.tag] ?? a.default} onChange={(e) => setLoc(l => ({ ...l, [a.tag]: Number(e.target.value) }))} className="flex-1 min-w-0 accent-brand-600" /><span className="w-7 text-right tabular-nums">{Math.round(loc[a.tag] ?? a.default)}</span></label>
      ))}
    </div>
  );
};

/** The letters a conjunct is made of, kept in sight while it is drawn. */
export const SourcesStrip = ({ project, conjunct, frame, onOpenGlyph, onBuild, top }) => {
  const t = useT();
  const gids = conjunct.parts.map(p => project.glyphs.findIndex(g => !g.removed && g.name === p.glyph)).filter(i => i >= 0);
  return (
    <div style={{ top }} className={cn(box, 'absolute left-7 z-10 flex flex-col gap-1.5 p-2')} role="group" aria-label={t('Built from')}>
      <div className="flex gap-1.5">
        {gids.map((gid, i) => <button key={i} type="button" onClick={() => onOpenGlyph(gid)} title={t('Draw this letter')} className="w-20 h-20 p-1 rounded-md border border-gray-200 dark:border-gray-700 hover:border-brand-400 text-gray-900 dark:text-white"><GlyphThumb project={project} gid={gid} frame={frame} className="w-full h-full" /></button>)}
      </div>
      <button type="button" onClick={onBuild} className="flex items-center justify-center gap-1.5 h-7 rounded-md bg-brand-600 hover:bg-brand-700 text-white text-[11px] font-medium"><Combine size={13} /> {t('Build from these letters')}</button>
    </div>
  );
};

/** Brings the ways to draw back at any time, whatever was chosen before. `top`: the place under the tool's options. */
export const WaysButton = ({ onOpen, aside, top }) => {
  const t = useT();
  return <button type="button" onClick={onOpen} title={t('Choose another way to draw this glyph')} style={{ top }} className={cn(box, 'absolute z-10 flex items-center gap-1.5 h-8 px-2.5 text-xs font-medium text-brand-700 dark:text-brand-300 hover:bg-brand-50 dark:hover:bg-gray-800', aside ? 'right-60' : 'right-14')}><Shapes size={14} /> {t('Ways to draw')}</button>;
};

/** The ways to draw a glyph: shown by itself while the glyph is empty, and from its button later. */
export const StartCard = ({ sheet = false, tool, drawn, hasPicture, onBrush, onDraw, onPicture, onSheet, onConjuncts, onClear, onClose, top }) => {
  const t = useT(); const card = useRef(null);
  useEffect(() => {
    // the card is open by itself, so it leaves Esc to a dialog, a field or a panel that is in use
    const esc = (e) => { if (e.key !== 'Escape' || dialogOpen() || !(e.target === document.body || e.target.matches?.('svg[role="application"]') || card.current?.contains(e.target))) return; e.stopPropagation(); onClose(); };
    window.addEventListener('keydown', esc, true);
    return () => window.removeEventListener('keydown', esc, true);
  }, [onClose]);
  const now = tool === 'brush' ? onBrush : tool === 'pen' ? onDraw : hasPicture && tool === 'image' ? onPicture : null;
  const rows = [
    [Brush, 'Write it', 'With the brush, over the pale letter', onBrush],
    [PenTool, 'Draw its outline', 'With the pen, point by point', onDraw],
    [ImagePlus, 'Upload a picture', 'A photo or scan of the letter on paper', onPicture],
    [LayoutGrid, 'Trace a whole page', 'Many letters written on one sheet', onSheet],
    ...(onConjuncts ? [[Combine, 'Build it from its letters', 'Place, resize and join the letters', onConjuncts]] : []),
    ...(drawn ? [[Eraser, 'Clear and start again', 'Takes this drawing away; Undo brings it back', onClear]] : []),
  ];
  // on a phone a sheet from the bottom, over the whole width: there all the choices are in sight
  const body = (
    <div ref={card} style={sheet ? undefined : { top, maxHeight: `calc(100% - ${top + 8}px)` }} className={cn(box, sheet ? 'fixed inset-x-0 bottom-0 z-[60] rounded-b-none !bg-white dark:!bg-gray-900 p-3 pb-5 max-h-[85dvh] overflow-y-auto overscroll-contain shadow-2xl' : 'absolute right-14 z-20 w-64 p-2 overflow-y-auto')} role="group" aria-label={t('Ways to draw')}>
      <div className="flex items-center justify-between pl-2 pt-1 pb-1.5 text-[13px] font-semibold text-gray-900 dark:text-white">{t(drawn ? 'How do you want to go on?' : 'How do you want to begin?')}
        <button type="button" onClick={onClose} title={`${t('Close')} (Esc)`} aria-label={t('Close')} className="p-1 rounded text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-white"><X size={14} /></button></div>
      {rows.map((row) => { const [, title, hint, go] = row; const RowIcon = row[0]; return (
        <button key={title} type="button" onClick={go} aria-current={now === go || undefined} className={cn('w-full flex items-center gap-3 p-2 rounded-lg text-left hover:bg-brand-50 dark:hover:bg-gray-800', now === go && 'bg-brand-50 dark:bg-gray-800')}>
          <span className="w-9 h-9 shrink-0 rounded-lg bg-brand-600 text-white flex items-center justify-center"><RowIcon size={17} /></span>
          <span><span className="block text-[13px] font-medium text-gray-900 dark:text-white">{t(title)}{now === go && <span className="ml-1.5 text-[10px] font-normal text-brand-700 dark:text-brand-300">{t('in use')}</span>}</span><span className="block text-[11px] text-gray-500 dark:text-gray-400">{t(hint)}</span></span>
        </button>
      ); })}
    </div>
  );
  return sheet ? createPortal(<><div className="fixed inset-0 z-[59] bg-black/20" onClick={onClose} aria-hidden="true" />{body}</>, document.body) : body;
};

/** The right-click menu: rows of [label, action, disabled?] or '-'. */
export const CanvasMenu = ({ x, y, rows, held = false, onClose }) => {
  const t = useT();
  const pressed = useRef(!held); // opened under a resting finger: lifting it chooses nothing
  const ref = useTakesFocus(); const first = rows.findIndex(row => row !== '-' && !row[2]);
  const move = (e) => {
    if (e.key === 'Tab') { onClose(); return; }
    const all = [...e.currentTarget.querySelectorAll('[role="menuitem"]:not([disabled])')]; const at = all.indexOf(document.activeElement);
    const to = { ArrowDown: at + 1, ArrowUp: at < 0 ? all.length - 1 : at - 1, Home: 0, End: all.length - 1 }[e.key];
    if (to === undefined || !all.length) return;
    e.preventDefault(); all[(to + all.length) % all.length].focus();
  };
  useEffect(() => {
    const away = (e) => { if (!ref.current?.contains(e.target)) onClose(); };
    const esc = (e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    window.addEventListener('pointerdown', away, true); window.addEventListener('keydown', esc, true);
    return () => { window.removeEventListener('pointerdown', away, true); window.removeEventListener('keydown', esc, true); };
  }, [onClose, ref]);
  return (
    <div ref={ref} role="menu" tabIndex={-1} aria-label={t('What you can do here')} onKeyDown={move} onPointerDownCapture={() => { pressed.current = true; }} style={{ left: x, top: y }} className={cn(box, 'absolute z-30 w-52 py-1 bg-white dark:bg-gray-900 focus:outline-none')}>
      {rows.map((row, i) => (row === '-' ? <div key={i} className="my-1 border-t border-gray-100 dark:border-gray-800" /> : (
        <button key={i} type="button" role="menuitem" tabIndex={-1} data-first={i === first ? '' : undefined} disabled={row[2]} onClick={(e) => { if (!pressed.current && e.detail) return; onClose(); row[1](); }} className="w-full px-3 py-1.5 text-left text-[13px] text-gray-700 dark:text-gray-200 hover:bg-brand-50 dark:hover:bg-gray-800 focus-visible:bg-brand-50 dark:focus-visible:bg-gray-800 disabled:opacity-40">{t(row[0])}</button>
      )))}
    </div>
  );
};
