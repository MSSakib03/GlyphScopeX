// The turn of the canvas (viewTurn.js): a button in the strip of icons at the right edge that says the angle while the page is
// turned, and the small card it opens. On a phone the same card stands in the sheet of what the canvas shows.

import React, { useRef, useState } from 'react';
import { RotateCcw, RotateCw } from 'lucide-react';
import { cn } from '../utils/utils';
import { useT } from '../fontlab/i18n';
import NumberField from './NumberField';
import { useLive } from './liveStore';
import { useDismiss } from './useDismiss';
import { stepTurn, wholeTurn } from './viewTurn';

const btn = 'h-8 [@media(pointer:coarse)]:h-10 min-w-8 [@media(pointer:coarse)]:min-w-10 px-2 flex items-center justify-center rounded-md text-xs font-medium tabular-nums text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 disabled:opacity-40';

/** `turn`: { deg, live (a store of the angle while the hand turns), set(deg | null), home, downwards, upright, onUpright }. */
export const TurnCard = ({ turn }) => {
  const t = useT(); const { deg, set, home } = turn;
  return (
    <div data-turn-card className="px-3 py-2 space-y-1.5">
      <p className="text-xs font-semibold text-gray-900 dark:text-white">{t('Turn the canvas')}</p>
      <div className="flex items-end gap-1">
        <button type="button" data-turn="left" onClick={() => set(stepTurn(deg, -1))} aria-label={t('15° to the left')} title={t('15° to the left')} className={btn}><RotateCcw size={15} /></button>
        <NumberField label={t('Angle, degrees')} value={Math.round(deg * 10) / 10} step={1} onChange={(v) => set(wholeTurn(v))} title={t('The angle of the canvas, clockwise')} className="w-24" />
        <button type="button" data-turn="right" onClick={() => set(stepTurn(deg, 1))} aria-label={t('15° to the right')} title={t('15° to the right')} className={btn}><RotateCw size={15} /></button>
        <button type="button" data-turn="back" disabled={deg === home} onClick={() => set(home ? null : 0)} title={t(home ? 'Upright, as the script is written' : 'As it was: not turned')} className={cn(btn, 'whitespace-nowrap text-brand-700 dark:text-brand-300')}>{t('Back to {n}°', { n: home })}</button>
      </div>
      {turn.downwards && <label className="flex items-center gap-2 min-h-8 [@media(pointer:coarse)]:min-h-10 text-xs text-gray-700 dark:text-gray-200"><input type="checkbox" data-upright checked={turn.upright} onChange={(e) => turn.onUpright(e.target.checked)} />{t('Stand this script upright, as it is written')}</label>}
      <p className="text-[11px] leading-snug text-gray-500 dark:text-gray-400"><span className="for-keys">{t('Hold 4 and drag; Shift goes in steps of 15°. ')}</span>{t('Two fingers turn it too. Only the view turns: the letter in the font stays as it is.')}</p>
    </div>
  );
};

export const TurnButton = ({ turn, leftHand = false, high = 28 }) => {
  const t = useT(); const [open, setOpen] = useState(false); const box = useRef(null); useDismiss(open, () => setOpen(false), box);
  const now = useLive(turn.live); const deg = now ?? turn.deg; const says = `${Math.round(deg)}°`; const name = deg ? t('The canvas is turned by {n}', { n: says }) : t('Turn the canvas');
  return (
    <div ref={box} className="relative">
      <button type="button" data-turn-button={Math.round(deg * 10) / 10} aria-haspopup="dialog" aria-expanded={open} aria-label={name} onClick={() => setOpen(o => !o)} style={{ height: high }}
        className={cn('group/aid relative w-7 [@media(pointer:coarse)]:w-10 shrink-0 flex items-center justify-center rounded-md', deg ? 'text-[11px] font-semibold tabular-nums tracking-tighter text-brand-700 dark:text-brand-300 bg-brand-50/60 dark:bg-gray-800 hover:bg-brand-50 dark:hover:bg-gray-700' : 'text-gray-400 dark:text-gray-500 hover:text-gray-700 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800')}>
        {deg ? says : <RotateCw size={14} />}
        {!open && <span aria-hidden className={cn('hidden [@media(hover:hover)]:group-hover/aid:block group-focus-visible/aid:block absolute', leftHand ? 'left-full ml-2' : 'right-full mr-2', 'px-2 py-1 rounded-md bg-gray-900 dark:bg-gray-100 text-white dark:text-gray-900 text-[11px] font-medium whitespace-nowrap pointer-events-none')}>{name}</span>}
      </button>
      {open && <div role="dialog" aria-label={t('Turn the canvas')} onPointerDown={(e) => e.stopPropagation()} className={cn('absolute bottom-0 z-30 w-64 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-md', leftHand ? 'left-full ml-2' : 'right-full mr-2')}><TurnCard turn={turn} /></div>}
    </div>
  );
};
