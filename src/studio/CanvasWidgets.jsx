// The small panels that float over the drawing window, as in FontLab: the glyph's name and metrics
// at the bottom (in the status line on a desk), the variations sliders, the letters a conjunct is built from,
// the right-click menu, and what an empty glyph offers to begin with.

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Copy, PenTool, Brush, ImagePlus, Combine, LayoutGrid, SlidersHorizontal, ArrowRight, Eraser, X, Undo2, Redo2, Trash2, Maximize, MoreHorizontal } from 'lucide-react';
import { cn } from '../utils/utils';
import { useT } from '../fontlab/i18n';
import { contoursToPath } from '../fontlab/engine/outline';
import { mastersOf, interpolateGlyph } from '../fontlab/engine/masters';
import NumberField from './NumberField';
import { GlyphThumb } from './FontTab';
import Stand from './Stand';
import { useStands } from './uprightText';
import { useCharName } from './useCharName';
import { dialogOpen, useTakesFocus } from './tools';
import { useLive } from './liveStore';
import { glyphStatus, goesLeft, spacingPatch } from './glyphStatus';

const box = 'rounded-lg border border-gray-200 dark:border-gray-700 bg-white/95 dark:bg-gray-900/95 shadow-md backdrop-blur-sm';
const num = { className: 'flex items-center gap-1 shrink-0', inputClassName: '!mt-0 !py-0.5 w-[3.6rem] text-center' };
const slim = { className: 'flex items-center gap-0.5 shrink-0', inputClassName: '!mt-0 !py-0.5 !px-0.5 w-[2.6rem] text-center' }; // on a phone, so that the next letter stays inside the bar

/** The step buttons' words: the arrows go through the order of Progress, as "Next" does (glyphStatus.js `stepIn`). */
const PREV = 'Previous letter'; const NEXT = 'Next letter';
const big = '[@media(pointer:coarse)]:w-10 [@media(pointer:coarse)]:h-10'; // a finger needs 40 px

/**
 * Name, code point, side bearings and width of the glyph being drawn, as a slim bar at the foot of the canvas: on a phone, a
 * tablet and in a narrow window. On a desk they are in the status line (`StatusGlyph`).
 * `busy`: a store that is true while a stroke is drawn: the bar is out of the way then, and back when the hand is lifted.
 */
const SidesNote = ({ note }) => { const t = useT(); return note ? <span data-sides-note className="shrink-0 text-[11px] text-amber-700 dark:text-amber-300 whitespace-nowrap" title={t(note.about)}>{t(note.text)}</span> : null; };
export const GlyphWidget = ({ note = null, g, advance, inkBox = null, onSpacing, onStep, upNext, onOpenGlyph, room = 999, low = false, busy = null }) => {
  const t = useT(); const away = useLive(busy || NEVER); const left = goesLeft(g);
  const tight = room < 480; const field = tight ? slim : num; const sides = room >= 350;
  const st = glyphStatus(g, { advance, inkBox, charName: useCharName(g.unicodes[0]) }); const lsb = st.fields.find(f => f.key === 'lsb')?.value ?? null; const rsb = st.fields.find(f => f.key === 'rsb')?.value ?? null;
  const step = 'shrink-0 w-7 h-7 rounded-md text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-white';
  return (
    <div className={cn(box, 'touch-40 transition-opacity duration-150', away && 'opacity-0 pointer-events-none', low ? 'absolute bottom-1 right-1 z-10 flex items-center gap-1 px-1 h-8' : 'absolute bottom-2 left-1/2 -translate-x-1/2 z-10 flex items-center px-1.5 h-10 [@media(pointer:coarse)]:h-11 max-w-[calc(100%-1rem)]', !low && (tight ? 'gap-1.5' : 'gap-3'))} role="group" aria-label={t('Glyph')} data-glyph-bar="float">
      {!(left && upNext && !low) && <button type="button" onClick={() => onStep(left ? 1 : -1)} title={left ? `${t(NEXT)} (.)` : `${t(PREV)} (,)`} aria-label={t(left ? 'Next glyph' : 'Previous glyph')} className={cn(step, '-mr-1.5', !low && big)}>‹</button>}
      <span className={cn('text-xl leading-none text-gray-900 dark:text-white', tight && 'min-w-0 max-w-[3.5rem] whitespace-nowrap overflow-hidden leading-[2rem]')}><Stand>{st.char}</Stand></span>
      <span className={cn('min-w-0 leading-tight max-sm:hidden', (low || room < 620) && 'hidden')}><span className="block truncate max-w-[11rem] text-xs font-semibold text-gray-800 dark:text-gray-100">{st.title}</span><span className="block truncate max-w-[11rem] text-[10px] text-gray-500 dark:text-gray-400 tabular-nums">{t(st.sub)}</span></span>
      {!low && st.fields.filter(f => f.key === 'advance' || sides).map(f => <NumberField key={f.key} label={f.sign} ariaLabel={t(f.label)} title={t(f.label)} value={f.value} min={f.min} onChange={(v) => onSpacing(spacingPatch(f.key, v, { lsb, rsb }))} {...field} />)}
      {!low && !tight && <SidesNote note={note} />}
      {!(!left && upNext && !low) && <button type="button" onClick={() => onStep(left ? -1 : 1)} title={left ? `${t(PREV)} (,)` : `${t(NEXT)} (.)`} aria-label={t(left ? 'Previous glyph' : 'Next glyph')} className={cn(step, '-ml-1.5', !low && big)}>›</button>}
      {!low && upNext && <button type="button" onClick={() => onOpenGlyph(upNext.gid)} title={t('The next letter to draw')} className="shrink-0 flex items-center gap-1 h-7 [@media(pointer:coarse)]:h-9 px-2.5 max-sm:px-2 sm:-mr-1 rounded-full bg-brand-600 hover:bg-press/85 text-onpress text-xs font-medium whitespace-nowrap"><span className="max-sm:hidden">{t('Next')}</span> <span className="text-base leading-none"><Stand>{upNext.ch}</Stand></span><ArrowRight size={12} /></button>}
    </div>
  );
};
/**
 * A row of small buttons beside what is chosen: over the box, under it, or in a column at its side, wherever they stand clear of
 * it; nowhere when there is no such place. `box`: { x0, y0, x1, y1 } on screen; `top`: where the bar over the canvas ends;
 * `foot`: how much of the foot is taken; `actions`: [id, icon, name, do].
 */
export const SelectionPill = ({ box: b, size, top, foot = 8, touch = false, actions }) => {
  const t = useT(); const d = touch ? 40 : 28; const long = actions.length * (d + 2) + 6; const gap = 24;
  const cx = Math.max(28, Math.min(size.w - long - 52, (b.x0 + b.x1) / 2 - long / 2)); const midY = Math.max(top + 4, Math.min(size.h - foot - long, (b.y0 + b.y1) / 2 - long / 2));
  const at = b.y0 - gap - d - 6 >= top + 2 ? { left: cx, top: b.y0 - gap - d - 6 } : b.y1 + gap + d + 6 <= size.h - foot ? { left: cx, top: b.y1 + gap } : b.x1 + gap + d + 6 <= size.w - 50 ? { left: b.x1 + gap, top: midY, col: true } : b.x0 - gap - d - 6 >= 28 ? { left: b.x0 - gap - d - 6, top: midY, col: true } : null;
  if (!at) return null;
  return (
    <div data-pill role="toolbar" aria-label={t('What can be done with the selection')} style={{ left: at.left, top: at.top }} className={cn(box, 'absolute z-10 flex gap-0.5 p-0.5', at.col && 'flex-col')}>
      {actions.map(([id, icon, name, go]) => { const PillIcon = icon; return <button key={id} type="button" data-pill-do={id} onClick={go} title={t(name)} aria-label={t(name)} style={{ width: d, height: d }} className={cn('flex items-center justify-center rounded-md hover:bg-gray-100 dark:hover:bg-gray-800', id === 'delete' ? 'text-red-600 dark:text-red-400' : 'text-gray-700 dark:text-gray-200')}><PillIcon size={touch ? 17 : 15} /></button>; })}
    </div>
  );
};
/** A guide's place typed at the guide itself. */
export const GuidePlace = ({ x, y, size, label, value, onChange, onClose }) => {
  const card = useRef(null); useEffect(() => { const f = card.current?.querySelector('input'); f?.focus(); f?.select(); const away = (e) => { if (card.current?.contains(e.target)) return; f?.blur(); /* (leaving the field applies what is typed: once the card is gone nobody would hear of it) */ onClose(); }; window.addEventListener('pointerdown', away, true); return () => window.removeEventListener('pointerdown', away, true); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return <div ref={card} data-guide-place style={{ left: Math.max(28, Math.min(size.w - 190, x)), top: Math.max(4, Math.min(size.h - 60, y)) }} className={cn(box, 'touch-40 absolute z-30 px-2.5 py-1.5')} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } else if (e.key === 'Enter') setTimeout(onClose); }}><NumberField label={label} value={value} onChange={onChange} {...num} /></div>;
};

/**
 * On a touch screen: what the thumb needs most, at the corners of the canvas. Undo and Redo on the side of the hand that holds the
 * screen, Fit and (when something is chosen) Delete on the other. Out of the way while a stroke is drawn, as the bar beside them.
 * `raise`: how far above the foot they stand (over the glyph's bar where that takes the width).
 */
export const CornerButtons = ({ busy = null, raise = 8, left = false, undo, redo, onUndo, onRedo, onFit, onMenu = null, onDelete = null }) => {
  const t = useT(); const away = useLive(busy || NEVER);
  const btn = 'w-11 h-11 flex items-center justify-center rounded-full border border-gray-200 dark:border-gray-700 bg-white/90 dark:bg-gray-900/90 shadow-sm text-gray-700 dark:text-gray-200 disabled:opacity-35';
  const group = (side, children) => <div style={{ bottom: raise }} className={cn('absolute z-10 flex gap-1.5 transition-opacity duration-150', side === 'left' ? 'left-6' : 'right-1.5', away && 'opacity-0 pointer-events-none')}>{children}</div>;
  return (
    <>
      {group(left ? 'right' : 'left', <><button type="button" data-corner="undo" disabled={!undo} onClick={onUndo} aria-label={undo ? `${t('Undo')} ${undo}` : t('Undo')} className={btn}><Undo2 size={18} /></button><button type="button" data-corner="redo" disabled={!redo} onClick={onRedo} aria-label={redo ? `${t('Redo')} ${redo}` : t('Redo')} className={btn}><Redo2 size={18} /></button></>)}
      {group(left ? 'left' : 'right', <>{onDelete && <button type="button" data-corner="delete" onClick={onDelete} aria-label={t('Delete what is selected')} className={cn(btn, '!text-red-600 dark:!text-red-400')}><Trash2 size={18} /></button>}{onMenu && <button type="button" data-corner="menu" onClick={onMenu} aria-label={t('What can be done here')} title={t('The menu a finger held still opens')} className={btn}><MoreHorizontal size={18} /></button>}<button type="button" data-corner="fit" onClick={onFit} aria-label={t('Fit in the window')} className={btn}><Maximize size={17} /></button></>)}
    </>
  );
};
const NEVER = { get: () => false, subscribe: () => () => {} };

const inLine = { className: 'flex items-center gap-1 shrink-0', inputClassName: '!mt-0 !py-0 !px-1 h-5 w-[3.4rem] text-center !text-[11px] !rounded' };
/**
 * The same on a desk, as part of the status line at the foot of the window, so that nothing floats on the letter: the glyph small and
 * solid (larger when pointed at), its names and code, the three fields of its sides to type in, the size of its ink, the steps.
 */
export const StatusGlyph = ({ note = null, g, advance, inkBox = null, onSpacing, onStep, upNext, onOpenGlyph, path = '', frame = null }) => {
  const t = useT(); const left = goesLeft(g);
  const st = glyphStatus(g, { advance, inkBox, charName: useCharName(g.unicodes[0]) }); const lsb = st.fields.find(f => f.key === 'lsb')?.value ?? null; const rsb = st.fields.find(f => f.key === 'rsb')?.value ?? null;
  const h = frame ? frame.top - frame.bottom : 1000; const w = Math.max(g.advance, h * 0.7); const stands = useStands('', g); const view = !frame ? '0 0 1 1' : stands ? `${frame.bottom} ${g.advance / 2 - w / 2} ${h} ${w}` : `${g.advance / 2 - w / 2} ${-frame.top} ${w} ${h}`; const lie = `${stands ? 'rotate(90) ' : ''}scale(1,-1)`;
  const step = 'shrink-0 w-5 h-5 rounded text-[13px] leading-none text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 hover:text-gray-900 dark:hover:text-white';
  return (
    <span className="flex items-center gap-2 min-w-0" role="group" aria-label={t('Glyph')} data-glyph-bar="status">
      {!(left && upNext) && <button type="button" onClick={() => onStep(left ? 1 : -1)} title={left ? `${t(NEXT)} (.)` : `${t(PREV)} (,)`} aria-label={t(left ? 'Next glyph' : 'Previous glyph')} className={step}>‹</button>}
      {inkBox && frame && <span className="group/thumb relative shrink-0 flex items-center" aria-hidden="true">
        <svg viewBox={view} className="w-5 h-5 rounded-sm bg-gray-100 dark:bg-gray-800 text-gray-950 dark:text-white"><path d={path} transform={lie} fill="currentColor" /></svg>
        <span className={cn(box, 'hidden group-hover/thumb:block absolute bottom-7 left-0 z-40 w-28 p-1 pointer-events-none')}><svg viewBox={view} className="w-full h-20 text-gray-950 dark:text-white"><path d={path} transform={lie} fill="currentColor" /></svg><span className="block text-center text-[10px] text-gray-500 dark:text-gray-400 tabular-nums">{st.ink}</span></span>
      </span>}
      <span className="shrink-0 text-[14px] leading-none text-gray-900 dark:text-white"><Stand>{st.char}</Stand></span>
      <span className="min-w-0 truncate"><span className="font-medium text-gray-800 dark:text-gray-200">{st.title}</span><span className="max-[1180px]:hidden"> · {t(st.sub)}</span></span>
      <span data-steps-aside="narrow" className="contents">{/* (on a tablet they make room for a message, except while a number is written) */}
        {st.fields.map(f => <NumberField key={f.key} label={f.sign} ariaLabel={t(f.label)} title={t(f.label)} value={f.value} min={f.min} onChange={(v) => onSpacing(spacingPatch(f.key, v, { lsb, rsb }))} {...inLine} />)}
        <SidesNote note={note} />
      </span>
      {st.ink && <span className="shrink-0 max-2xl:hidden" title={t('The size of the ink: width × height')}>{t('ink')} {st.ink}</span>}
      {!(!left && upNext) && <button type="button" onClick={() => onStep(left ? -1 : 1)} title={left ? `${t(PREV)} (,)` : `${t(NEXT)} (.)`} aria-label={t(left ? 'Previous glyph' : 'Next glyph')} className={step}>›</button>}
      {upNext && <button type="button" onClick={() => onOpenGlyph(upNext.gid)} title={t('The next letter to draw')} className="shrink-0 flex items-center gap-1 h-5 px-2 rounded-full bg-brand-600 hover:bg-press/85 text-onpress text-[11px] font-medium whitespace-nowrap">{t('Next')} <span className="text-[13px] leading-none">{upNext.ch}</span><ArrowRight size={11} /></button>}
    </span>
  );
};

/** The glyph between its masters: a slider for each axis and the result (FontLab's Variations). In the right panel, under Masters. */
export const Variations = ({ project, gid }) => {
  const t = useT();
  const info = useMemo(() => mastersOf(project), [project]);
  const [loc, setLoc] = useState({});
  const made = useMemo(() => interpolateGlyph(project, gid, loc), [project, gid, loc]);
  const frame = { top: project.hhea?.ascender || project.upm * 0.8, bottom: project.hhea?.descender || -project.upm * 0.2 }; const h = frame.top - frame.bottom; const w = Math.max(made?.advance || 0, h * 0.8);
  return (
    <div data-variations className="mt-2 space-y-1.5" role="group" aria-label={t('Between the masters')}>
      <span className="flex items-center gap-1 text-[11px] text-gray-500 dark:text-gray-400"><SlidersHorizontal size={11} /> {t('Between the masters')}</span>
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
      <button type="button" onClick={onBuild} className="flex items-center justify-center gap-1.5 h-7 rounded-md bg-brand-600 hover:bg-press/85 text-onpress text-[11px] font-medium"><Combine size={13} /> {t('Build from these letters')}</button>
    </div>
  );
};

/** The ways to draw a glyph: shown by itself while the glyph is empty, and from its button later. */
export const StartCard = ({ kit = null, sheet = false, from = null, tool, drawn, hasPicture, onBrush, onDraw, onPicture, onSheet, onConjuncts, onClear, onClose, top }) => {
  const t = useT(); const card = useRef(null);
  useEffect(() => {
    // the card is open by itself, so it leaves Esc to a dialog, a field or a panel that is in use
    const esc = (e) => { if (e.key !== 'Escape' || dialogOpen() || !(e.target === document.body || e.target.matches?.('svg[role="application"]') || e.target.closest?.('[data-ways]') || card.current?.contains(e.target))) return; e.stopPropagation(); onClose(); };
    window.addEventListener('keydown', esc, true);
    return () => window.removeEventListener('keydown', esc, true);
  }, [onClose]);
  const now = tool === 'brush' ? onBrush : tool === 'pen' ? onDraw : hasPicture && tool === 'image' ? onPicture : null;
  const rows = [
    ...(from && !drawn ? [[Copy, t('Begin from {n}', { n: from.from }), from.how, from.run]] : []),
    kit?.tool ? [LayoutGrid, ...kit.begin, kit.run] : [Brush, 'Write it', kit ? t('With the pens of {n}, over the pale letter', { n: t(kit.name) }) : 'With the brush, over the pale letter', onBrush],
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
          <span className="w-9 h-9 shrink-0 rounded-lg bg-brand-600 text-onpress flex items-center justify-center"><RowIcon size={17} /></span>
          <span><span className="block text-[13px] font-medium text-gray-900 dark:text-white">{t(title)}{now === go && <span className="ml-1.5 text-[10px] font-normal text-brand-700 dark:text-brand-300">{t('in use')}</span>}</span><span className="block text-[11px] text-gray-500 dark:text-gray-400">{t(hint)}</span></span>
        </button>
      ); })}
    </div>
  );
  return sheet ? createPortal(<><div className="fixed inset-0 z-[59] bg-black/20" onClick={onClose} aria-hidden="true" />{body}</>, document.body) : body;
};

/** The right-click menu: rows of [label, action, disabled?] or '-'. */
export const CanvasMenu = ({ x, y, rows, held = false, tall = null, onClose }) => {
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
    <div ref={ref} role="menu" tabIndex={-1} aria-label={t('What you can do here')} onKeyDown={move} onPointerDownCapture={() => { pressed.current = true; }} style={{ left: x, top: y, maxHeight: tall || undefined }} className={cn(box, 'absolute z-30 w-60 py-1 bg-white dark:bg-gray-900 focus:outline-none overflow-y-auto overscroll-contain')}>
      {rows.map((row, i) => (row === '-' ? <div key={i} className="my-1 border-t border-gray-100 dark:border-gray-800" /> : (
        <button key={i} type="button" role="menuitem" tabIndex={-1} data-first={i === first ? '' : undefined} disabled={row[2]} onClick={(e) => { if (!pressed.current && e.detail) return; onClose(); row[1](); }} className={cn(held && 'min-h-10', 'w-full px-3 py-1.5 text-left text-[13px] text-gray-700 dark:text-gray-200 hover:bg-brand-50 dark:hover:bg-gray-800 focus-visible:bg-brand-50 dark:focus-visible:bg-gray-800 disabled:opacity-40')}>{t(row[0])}</button>
      )))}
    </div>
  );
};
