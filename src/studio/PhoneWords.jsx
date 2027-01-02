// On a phone, while a letter is drawn (Q1, Q6): a button in the top row, beside Pages, shows the letter in words, in a line
// that lies over the row of tabs, so that it covers nothing of the drawing and nothing changes size. The eye at the end of
// that line, held down, shows the letter as it prints, black and without its points; letting go brings them back.
// (Nothing of it floats on the drawing.)

import { rowOfTabs } from './tabsRow';
import React, { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Eye, WholeWord, X } from 'lucide-react';
import { cn } from '../utils/utils';
import { useT } from '../fontlab/i18n';
import { lacksIn, lineFor, lettersOf, showsGlyph, wordsHolding } from './wordBank';
import { holdSolid } from './holdSolid';
import { QuietMark } from './QuietWord';
import { columnSize, useStands } from './uprightText';

const KEY = 'gsx.studio.phonewords';
/** Open until it is closed: words in the font are always in sight while one draws. */
const was = () => { try { return localStorage.getItem(KEY) !== '0'; } catch { return true; } };
/** The place in the top row where the button stands (StudioToolbar.jsx). */
export const WORDS_SLOT = 'phone-words-slot';
const PhoneWords = ({ advice = false, project, gid, family }) => {
  const t = useT(); const [told, setTold] = useState(null); const says = told && told.g === project.glyphs[gid] ? told.says : null; const [open, setOpen] = useState(was); const [at, setAt] = useState({ gid, k: 0 }); const [place, setPlace] = useState(null); const g = gid === null || gid === undefined ? null : project.glyphs[gid]; const ch = g?.unicodes?.length ? String.fromCodePoint(g.unicodes[0]) : '';
  const lines = useMemo(() => { if (!ch.trim()) return []; const w = wordsHolding(project, ch); const all = [...w.start, ...w.middle, ...w.end]; const good = all.filter(x => !lacksIn(project, x, ch)); return [...new Set([lineFor(project, ch), ...(good.length ? good : all), ch.repeat(3)])].filter(Boolean).slice(0, 12); }, [project, ch]);
  const inked = !!(g?.contours?.length || g?.components?.length);
  const k = at.gid === gid ? at.k % Math.max(1, lines.length) : 0; const line = lines[k] || ''; const stands = useStands(line);
  // the row of tabs is measured when the line opens and when the window turns: the line lies exactly over it
  useEffect(() => { if (!open) return undefined; const see = () => { setPlace(rowOfTabs()); }; see(); const row = document.querySelector('[aria-label="Open views"]')?.parentElement; const grows = row && globalThis.ResizeObserver ? new ResizeObserver(see) : null; grows?.observe(row); /* (the row gets its height for a finger a little after the window has turned) */ window.addEventListener('resize', see); return () => { grows?.disconnect(); window.removeEventListener('resize', see); }; }, [open]);
  const flip = (on) => { setOpen(on); try { localStorage.setItem(KEY, on ? '1' : '0'); } catch { /* private mode */ } };
  useEffect(() => () => holdSolid(false), []);
  const [slot, setSlot] = useState(null); useLayoutEffect(() => { setSlot(document.getElementById(WORDS_SLOT)); }, []); // eslint-disable-line react-hooks/set-state-in-effect -- (the place is there once the toolbar is drawn)
  return (
    <>
      {slot && lines.length > 0 && createPortal(<button type="button" aria-pressed={open} aria-label={t('The letter in words')} onClick={() => flip(!open)} data-phone-words-button className={cn('shrink-0 w-10 h-10 flex items-center justify-center rounded-lg', open ? 'bg-brand-600 text-onpress' : 'text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800')}><WholeWord size={18} /></button>, slot)}
      {open && place && line && (
        <div data-phone-words className="fixed inset-x-0 z-30 flex items-stretch border-b border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950" style={place} role="group" aria-label={t('The letter in words')}>
          {!inked ? <span className="flex-1 min-w-0 self-center px-3 text-xs text-gray-500 dark:text-gray-400">{t('Draw the letter: it shows here in words.')}</span> : says ? <span role="status" data-quiet-says className="flex-1 min-w-0 self-center px-3 text-xs leading-tight text-gray-800 dark:text-gray-100">{says}</span> :
          <button type="button" onClick={() => setAt({ gid, k: k + 1 })} aria-label={`${line}. ${t('Tap for other words')}`} dir="auto" data-columns={stands || undefined} className={cn('flex-1 min-w-0 overflow-hidden px-3 text-left text-gray-500 dark:text-gray-400', !stands && 'whitespace-nowrap')} style={{ fontFamily: family ? `"${family}"` : undefined, ...(stands ? { writingMode: 'vertical-lr', fontSize: columnSize(project, line, place.height - 6, 28), lineHeight: 1.6 } : { fontSize: Math.round(place.height * 0.62), lineHeight: `${place.height}px` }) }}>{lettersOf(line).map((c, i) => <span key={i} className={showsGlyph(g, c) ? 'text-gray-950 dark:text-white' : undefined}>{c}</span>)}</button>}
          {inked && <QuietMark project={project} gid={gid} on={advice} said={says} onSay={(words) => setTold(words ? { g, says: words } : null)} />}
          <button type="button" aria-label={t('Hold to see the letter as it prints')} title={t('Hold: as it prints')} onPointerDown={(e) => { e.preventDefault(); e.currentTarget.setPointerCapture?.(e.pointerId); holdSolid(true); }} onPointerUp={() => holdSolid(false)} onPointerCancel={() => holdSolid(false)} onLostPointerCapture={() => holdSolid(false)} onContextMenu={e => e.preventDefault()} onKeyDown={(e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); e.stopPropagation(); holdSolid(true); } }} onKeyUp={(e) => { if (e.key === ' ' || e.key === 'Enter') { e.stopPropagation(); holdSolid(false); } }} data-hold-eye className="w-11 shrink-0 flex items-center justify-center text-gray-600 dark:text-gray-300 select-none touch-none active:bg-gray-900 active:text-white"><Eye size={18} /></button>
          <button type="button" onClick={() => flip(false)} aria-label={t('Close the words')} className="w-11 shrink-0 flex items-center justify-center text-gray-600 dark:text-gray-300"><X size={16} /></button>
        </div>
      )}
    </>
  );
};

export default PhoneWords;
