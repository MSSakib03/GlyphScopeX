// The brush picker: every brush in its group as a tile with a stroke of its own, a search, the brushes used
// last and the starred ones. On a desk it opens under the options; on a phone it is a sheet from the bottom.

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import toast from 'react-hot-toast';
import { Search, Star, Trash2, X } from 'lucide-react';
import { cn } from '../utils/utils';
import { useT } from '../fontlab/i18n';
import { PATTERNS, listOwnBrushes, removeOwnBrush, saveOwnBrush } from '../fontlab/engine/brushes';
import { PANEL_OPEN } from './folded';
import { KitSteps } from './StyleKit';
import { OWN_BRUSHES, answersPressure, askSample, brushGroups, brushKey, brushesOf, noteRecent, paintSample, recentKeys, sameBrush, sampleKept, searchBrushes, starredKeys, toggleStar } from './brushList';

const ofGlyph = (b) => typeof b?.motif === 'string' && b.motif.startsWith('glyph:');
/**
 * A stroke painted with a brush, as a small picture. It is worked out once for a brush and kept; `now`: at
 * once and each time (the settings, where the stroke follows every change). `shapeOf` gives the glyph a
 * pattern may repeat.
 */
export const BrushSample = ({ brush, size = 11, className, shapeOf = null, now = false }) => {
  const [, again] = useState(0);
  const own = useMemo(() => (now || ofGlyph(brush) ? paintSample(brush, size, shapeOf) : null), [now, brush, size, shapeOf]);
  useEffect(() => {
    if (own !== null || sampleKept(brush, size) !== undefined) return undefined;
    return askSample(brush, size, shapeOf, () => again(n => n + 1)).drop;
  }, [own, brush, size, shapeOf]);
  const d = own ?? sampleKept(brush, size);
  return <svg viewBox="0 0 140 40" className={cn('w-full h-10', className)} aria-hidden="true">{d ? <path d={d} fill="currentColor" /> : <path d="M14 20h112" stroke="currentColor" strokeOpacity={0.12} strokeWidth={6} strokeLinecap="round" fill="none" />}</svg>;
};

/** The tile under, over or beside the one that has the keys. */
const nextTile = (root, from, key) => {
  const all = [...root.querySelectorAll('[data-brush]')]; const at = all.indexOf(from); if (at < 0) return all[0] || null;
  if (key === 'ArrowRight') return all[at + 1] || null;
  if (key === 'ArrowLeft') return all[at - 1] || null;
  if (key === 'Home') return all[0];
  if (key === 'End') return all[all.length - 1];
  const b = from.getBoundingClientRect(); const mid = b.left + b.width / 2; const down = key === 'ArrowDown'; let best = null;
  all.forEach((el) => {
    const q = el.getBoundingClientRect(); const dy = down ? q.top - b.bottom : b.top - q.bottom; if (dy < -2) return;
    const dx = Math.abs(q.left + q.width / 2 - mid); const far = dy * 4 + dx; // the nearest row first, in it the tile most nearly in line
    if (!best || far < best.far) best = { el, far };
  });
  return best?.el || null;
};

/**
 * @param brush      the brush in hand
 * @param onPick     (brush) → void: it is chosen (the picker is then closed by whoever opened it)
 * @param sheet      on a phone: a sheet from the bottom with rows a finger can hit
 * @param glyphNames the font's drawn glyphs, any of which a pattern may repeat
 */
const BrushPicker = ({ kit = null, script = undefined, brush, onPick, onClose, glyphNames = [], shapeOf = null, sheet = false, panel = false }) => {
  const t = useT(); const box = useRef(null); const field = useRef(null);
  const [query, setQuery] = useState(''); const [own, setOwn] = useState(() => listOwnBrushes()); const [stars, setStars] = useState(() => starredKeys());
  // (one kept or replaced under “Your own brush”, which stands beside this in the Tool tab, is here at once)
  useEffect(() => { const on = () => setOwn(listOwnBrushes()); window.addEventListener(OWN_BRUSHES, on); return () => window.removeEventListener(OWN_BRUSHES, on); }, []);
  const [recent] = useState(() => recentKeys()); const [own1, setOwn1] = useState(''); const known = glyphNames.includes(own1.trim());
  const groups = useMemo(() => searchBrushes([...(own.length ? [{ id: 'own', title: 'Your brushes', brushes: own }] : []), ...brushGroups(script)], query), [own, query, script]);
  const all = useMemo(() => [...own, ...brushGroups(script).flatMap(g => g.brushes)], [own, script]);
  const rows = useMemo(() => (query.trim() ? [] : [['recent', 'Recent', brushesOf(recent, all)], ['stars', 'Favourites', brushesOf([...stars].reverse(), all)]].filter(r => r[2].length)), [query, recent, stars, all]);
  const found = groups.reduce((n, g) => n + g.brushes.length, 0);
  // the keyboard goes to the search when it opens, and back to where it was when it closes
  useEffect(() => { if (panel) return undefined; const was = document.activeElement; field.current?.focus({ preventScroll: true }); return () => { if (was?.isConnected && was !== document.body) was.focus?.({ preventScroll: true }); }; }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // (on a desk it opens with the brush in hand in sight; with one of the old brushes in hand it opens at the top, where the pens are)
  useEffect(() => { if (!sheet) box.current?.querySelector('[data-group]:not([data-group="Classic"]) [data-brush][aria-pressed="true"]')?.scrollIntoView?.({ block: 'nearest' }); }, [sheet]);
  // in the Tool tab it begins with the few that are used most: the brush in hand, the latest, then the pens of the script
  const [few, setFew] = useState(panel);
  useEffect(() => { if (!panel) return undefined; const on = (e) => { if (e.detail === 'tool-brush') setFew(false); }; window.addEventListener(PANEL_OPEN, on); return () => window.removeEventListener(PANEL_OPEN, on); }, [panel]);
  const [first] = useState(() => { if (!panel) return []; const seen = new Set(); return [...brushesOf(recentKeys(), all), ...own, ...brushGroups(script).flatMap(g => g.brushes)].filter(b => { const k = brushKey(b); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 8); }); const usual = first.some(b => brushKey(b) === brushKey(brush)) ? first : [brush, ...first].slice(0, 8); // (they keep their places while one after the other is tried)
  const pick = (b) => { noteRecent(b); onPick(b); };
  const drop = (b) => {
    const gone = listOwnBrushes().find(x => x.id === b.id);
    setOwn(removeOwnBrush(b.id));
    if (!gone) return;
    toast((tt) => (
      <span className="flex items-center gap-3">
        {t('Deleted “{n}”.', { n: gone.name })}
        <button type="button" className="font-semibold text-brand-600 dark:text-brand-400 hover:underline" onClick={() => { toast.dismiss(tt.id); saveOwnBrush(gone.name, gone); setOwn(listOwnBrushes()); }}>{t('Undo')}</button>
      </span>
    ), { duration: 10000 });
  };
  const keys = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(); return; }
    const inField = e.target === field.current; const tile = e.target.closest?.('[data-brush]');
    if (inField && e.key === 'Enter') { e.preventDefault(); box.current.querySelector('[data-group] [data-brush]')?.click(); return; }
    if (inField && e.key === 'ArrowDown') { e.preventDefault(); box.current.querySelector('[data-brush]')?.focus(); return; }
    if (!tile || !['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
    e.preventDefault(); e.stopPropagation();
    const to = nextTile(box.current, tile, e.key);
    if (to) { to.focus({ preventScroll: true }); to.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }); } else if (e.key === 'ArrowUp') field.current?.focus();
  };
  const small = sheet ? 'w-10 h-10' : 'w-6 h-6';
  const tile = (b, slim = false) => {
    const on = sameBrush(brush, b) || (brushKey(brush) === brushKey(b) && !slim); const starred = stars.includes(brushKey(b));
    return (
      <div key={`${slim ? 'r' : ''}${brushKey(b)}`} className={cn('relative group', slim && 'shrink-0 w-[8.5rem]')}>
        <button type="button" data-brush={brushKey(b)} onClick={() => pick(b)} aria-pressed={on} title={b.about || b.name}
          className={cn('w-full h-full p-1.5 rounded-md border text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500', sheet && 'min-h-[4.5rem]', on ? 'border-brand-500 bg-brand-50 dark:bg-brand-900/30' : 'border-gray-200 dark:border-gray-700 hover:border-brand-400')}>
          <BrushSample brush={b} shapeOf={shapeOf} className={cn('text-gray-800 dark:text-gray-100', slim ? '!h-8' : '!h-9')} />
          <span className={cn('block text-[11px] leading-tight font-medium text-gray-800 dark:text-gray-100', panel && !slim ? 'line-clamp-2' : 'truncate', !slim && (sheet ? 'pr-8' : 'pr-5'))}>{b.name}</span>
          {!slim && !panel && b.about && <span className="mt-px text-[11px] leading-tight text-gray-500 dark:text-gray-400 line-clamp-2">{b.about}</span>}
          {!slim && answersPressure(b) && <span data-pressure className="mt-0.5 inline-block px-1 rounded bg-brand-50 dark:bg-brand-900/40 text-[11px] font-medium text-brand-700 dark:text-brand-300" title={t('Thicker where a pen is pressed harder. A mouse or a finger cannot press: some of these brushes then swell on the way down instead.')}>{t('Answers to pressure')}</span>}
        </button>
        {!slim && <button type="button" onClick={() => setStars(toggleStar(b))} aria-pressed={starred} aria-label={t(starred ? 'Take {name} out of your favourites' : 'Add {name} to your favourites', { name: b.name })} title={t(starred ? 'A favourite: tap to take it out' : 'Make it a favourite')}
          className={cn('absolute top-0.5 right-0.5 flex items-center justify-center rounded', small, starred ? 'text-amber-500' : 'text-gray-300 dark:text-gray-600 hover:text-amber-500', !starred && !sheet && 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100')}><Star size={sheet ? 16 : 13} fill={starred ? 'currentColor' : 'none'} /></button>}
        {!slim && b.own && <button type="button" onClick={() => drop(b)} aria-label={t('Delete the brush {name}', { name: b.name })} title={t('Delete this brush')} className={cn('absolute bottom-0.5 right-0.5 flex items-center justify-center rounded text-gray-400 dark:text-gray-500 hover:text-red-600', small)}><Trash2 size={sheet ? 15 : 12} /></button>}
      </div>
    );
  };
  if (few) return (
    <div role="group" aria-label={t('Usual brushes')} data-brush-few>
      <div className="grid grid-cols-4 gap-1">{usual.map(b => { const on = brushKey(brush) === brushKey(b); return <button key={brushKey(b)} type="button" data-brush={brushKey(b)} onClick={() => pick(b)} aria-pressed={on} aria-label={b.name} title={b.about ? `${b.name}: ${b.about}` : b.name} className={cn('h-10 px-1 rounded-lg border', on ? 'border-brand-500 bg-brand-50 dark:bg-brand-900/30' : 'border-gray-200 dark:border-gray-700 hover:border-brand-400')}><BrushSample brush={b} shapeOf={shapeOf} className="!h-8 text-gray-800 dark:text-gray-100" /></button>; })}</div>
      <button type="button" data-all-brushes onClick={() => setFew(false)} className="mt-1 -ml-2 h-8 px-2 rounded-lg text-xs font-medium text-brand-700 dark:text-brand-300 hover:bg-brand-50 dark:hover:bg-gray-800">{t('All brushes')}</button>
    </div>
  );
  const head = 'text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400';
  const body = (
    <div ref={box} onKeyDown={keys} role={panel ? 'group' : 'dialog'} aria-label={t('Brushes')} data-brush-picker
      className={cn('pointer-events-auto flex flex-col min-h-0 border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900', sheet ? 'fixed inset-x-0 bottom-0 z-[60] h-[72dvh] rounded-t-xl shadow-2xl' : '!border-0 h-[22rem] -mx-1')}>
      <div className={cn('shrink-0 flex items-center gap-2 border-b border-gray-100 dark:border-gray-800', sheet ? 'p-2.5' : 'p-2')}>
        {!panel && <span className="text-xs font-semibold text-gray-800 dark:text-gray-100 shrink-0">{t('Brushes')}</span>}
        <label className="flex-1 min-w-0 flex items-center gap-1.5 px-2 rounded-md border border-gray-200 dark:border-gray-700 focus-within:border-brand-500 text-gray-500 dark:text-gray-400">
          <Search size={13} className="shrink-0" />
          <input ref={field} type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('Search: reed, marker, dotted…')} aria-label={t('Search the brushes')} className={cn('flex-1 min-w-0 bg-transparent border-0 outline-none focus:ring-0 p-0 text-xs text-gray-800 dark:text-gray-100 placeholder:text-gray-400', sheet ? 'h-10' : 'h-7')} />
        </label>
        {!panel && <button type="button" onClick={onClose} aria-label={t('Close')} title={`${t('Close')} (Esc)`} className={cn('shrink-0 flex items-center justify-center rounded text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-100', sheet ? 'w-10 h-10' : 'w-7 h-7')}><X size={sheet ? 18 : 14} /></button>}
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain custom-scrollbar p-2 space-y-2.5">
        {kit && !query.trim() && <section aria-label={kit.title}><h3 className={cn(head, 'mb-1')}>{kit.title}</h3><KitSteps kit={kit} sheet onDone={onClose} /></section>}
        {rows.map(([id, title, list]) => (
          <section key={id} aria-label={t(title)}>
            <h3 className={cn(head, 'mb-1')}>{t(title)}</h3>
            <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">{list.map(b => tile(b, true))}</div>
          </section>
        ))}
        {groups.map(g => (
          <section key={g.id} data-group={g.id} aria-label={t(g.title)}>
            <h3 className={cn(head, 'mb-1')}>{t(g.title)}</h3>
            <div className={cn('grid gap-1.5', 'grid-cols-2')}>{g.brushes.map(b => tile(b))}</div>
            {g.id === 'Patterns' && glyphNames.length > 0 && (
              <form onSubmit={(e) => { e.preventDefault(); const n = own1.trim(); if (known) pick({ ...PATTERNS[0], id: `pat-glyph-${n}`, name: n, motif: `glyph:${n}` }); }} className="mt-2 space-y-1">
                <label className="block text-[11px] text-gray-500 dark:text-gray-400" htmlFor="own-motif">{t('Or repeat a shape you drew: the name of its glyph')}</label>
                <div className="flex gap-1.5"><input id="own-motif" value={own1} onChange={(e) => setOwn1(e.target.value)} list="own-motif-names" placeholder="A" className={cn('flex-1 min-w-0 px-2 rounded-md border border-gray-200 dark:border-gray-700 bg-transparent text-xs', sheet ? 'h-10' : 'h-7')} /><datalist id="own-motif-names">{glyphNames.slice(0, 400).map(n => <option key={n} value={n} />)}</datalist>
                  <button type="submit" disabled={!known} className="px-2.5 rounded-md text-[11px] font-semibold bg-brand-600 text-onpress hover:bg-press/85 disabled:opacity-40">{t('Use it')}</button></div>
              </form>
            )}
          </section>
        ))}
        {!found && <p className="py-6 text-center text-xs text-gray-500 dark:text-gray-400" role="status">{t('No brush is called that. Try “pen”, “nib” or “brush”.')}</p>}
      </div>
    </div>
  );
  return sheet ? createPortal(<><div className="fixed inset-0 z-[59] bg-black/20" onClick={onClose} aria-hidden="true" />{body}</>, document.body) : body;
};

export default BrushPicker;
