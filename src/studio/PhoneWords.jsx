// On a phone, while a letter is drawn (Q1, Q6): two buttons at the edge of the drawing. One shows the letter in words, in a line
// that lies over the row of tabs, so that it covers nothing of the drawing and nothing changes size. The other, held down,
// shows the letter as it prints, black and without its points; letting go brings them back.

import React, { useEffect, useMemo, useState } from 'react';
import { Eye, WholeWord, X } from 'lucide-react';
import { cn } from '../utils/utils';
import { useT } from '../fontlab/i18n';
import { lacksIn, lineFor, lettersOf, showsGlyph, wordsHolding } from './wordBank';
import { holdSolid } from './holdSolid';

const KEY = 'gsx.studio.phonewords';
const was = () => { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } };
const PhoneWords = ({ project, gid, family, left = false }) => {
  const t = useT(); const [open, setOpen] = useState(was); const [at, setAt] = useState({ gid, k: 0 }); const [place, setPlace] = useState(null); const g = gid === null || gid === undefined ? null : project.glyphs[gid]; const ch = g?.unicodes?.length ? String.fromCodePoint(g.unicodes[0]) : '';
  const lines = useMemo(() => { if (!ch.trim()) return []; const w = wordsHolding(project, ch); const all = [...w.start, ...w.middle, ...w.end]; const good = all.filter(x => !lacksIn(project, x, ch)); return [...new Set([lineFor(project, ch), ...(good.length ? good : all), ch.repeat(3)])].filter(Boolean).slice(0, 12); }, [project, ch]);
  const k = at.gid === gid ? at.k % Math.max(1, lines.length) : 0; const line = lines[k] || '';
  // the row of tabs is measured when the line opens and when the window turns: the line lies exactly over it
  useEffect(() => { if (!open) return undefined; const see = () => { const r = document.querySelector('[aria-label="Open views"]')?.getBoundingClientRect(); setPlace(r && r.height > 30 ? { top: Math.round(r.top), height: Math.round(Math.max(44, r.height)) } : { top: 96, height: 48 }); }; see(); window.addEventListener('resize', see); return () => window.removeEventListener('resize', see); }, [open]);
  const flip = (on) => { setOpen(on); try { localStorage.setItem(KEY, on ? '1' : '0'); } catch { /* private mode */ } };
  useEffect(() => () => holdSolid(false), []);
  const btn = 'h-11 w-11 flex items-center justify-center rounded-full border shadow-sm select-none touch-none'; const calm = 'border-gray-200 dark:border-gray-700 bg-white/95 dark:bg-gray-900/95 text-gray-700 dark:text-gray-200';
  return (
    <>
      <div className={cn('fixed z-20 flex flex-col gap-2', left ? 'left-2' : 'right-2')} style={{ bottom: 'calc(166px + env(safe-area-inset-bottom))' }}>
        <button type="button" aria-label={t('Hold to see the letter as it prints')} title={t('Hold: as it prints')} onPointerDown={(e) => { e.preventDefault(); e.currentTarget.setPointerCapture?.(e.pointerId); holdSolid(true); }} onPointerUp={() => holdSolid(false)} onPointerCancel={() => holdSolid(false)} onLostPointerCapture={() => holdSolid(false)} onContextMenu={e => e.preventDefault()} onKeyDown={(e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); e.stopPropagation(); holdSolid(true); } }} onKeyUp={(e) => { if (e.key === ' ' || e.key === 'Enter') { e.stopPropagation(); holdSolid(false); } }} data-hold-eye className={cn(btn, calm, 'active:bg-gray-900 active:text-white')}><Eye size={18} /></button>
        {lines.length > 0 && <button type="button" aria-pressed={open} aria-label={t('The letter in words')} onClick={() => flip(!open)} data-phone-words-button className={cn(btn, open ? 'border-brand-600 bg-brand-600 text-white' : calm)}><WholeWord size={18} /></button>}
      </div>
      {open && place && line && (
        <div data-phone-words className="fixed inset-x-0 z-30 flex items-stretch border-b border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950" style={place} role="group" aria-label={t('The letter in words')}>
          <button type="button" onClick={() => setAt({ gid, k: k + 1 })} aria-label={`${line}. ${t('Tap for other words')}`} dir="auto" className="flex-1 min-w-0 overflow-hidden whitespace-nowrap px-3 text-left text-gray-500 dark:text-gray-400" style={{ fontFamily: family ? `"${family}"` : undefined, fontSize: Math.round(place.height * 0.62), lineHeight: `${place.height}px` }}>{lettersOf(line).map((c, i) => <span key={i} className={showsGlyph(g, c) ? 'text-gray-950 dark:text-white' : undefined}>{c}</span>)}</button>
          <button type="button" onClick={() => flip(false)} aria-label={t('Close the words')} className="w-11 shrink-0 flex items-center justify-center text-gray-600 dark:text-gray-300"><X size={16} /></button>
        </div>
      )}
    </>
  );
};

export default PhoneWords;
