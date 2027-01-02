// Under a field where the font is tried: which key gives which letter, folded away. The keyboards that are common for the
// script (keyboards.js), and first this device's own where the browser tells what its keys give. A key that is pressed here
// types its letter too, so one can try a font without that keyboard.

import React, { useEffect, useMemo, useState } from 'react';
import { ChevronRight, Delete } from 'lucide-react';
import { cn } from '../utils/utils';
import { useT } from '../fontlab/i18n';
import { SCRIPT_BY_ID, scriptOf } from '../fontlab/engine/scripts';
import { fieldCls } from './styles';
import { ROWS, keyboardsFor, keysOf, ownKeyboard } from './keyboards';
import { faceOf } from './typedInto';

const LAYERS = ['Plain', 'With Shift', 'With AltGr'];

/** script: the script typed here; lacks: (text) => the letters the font has not; onType: a letter for the field, null for one letter back. */
const TypingHelp = ({ script, lacks = () => [], onType, startOpen = false }) => {
  const t = useT(); const [open, setOpen] = useState(startOpen); const [own, setOwn] = useState(null); const [id, setId] = useState(null); const [layer, setLayer] = useState(0);
  useEffect(() => { let on = true; if (open) navigator.keyboard?.getLayoutMap?.().then(m => on && setOwn(ownKeyboard(m, c => scriptOf(c.codePointAt(0)) === script))).catch(() => {}); return () => { on = false; }; }, [open, script]);
  const boards = useMemo(() => [...(own ? [own] : []), ...keyboardsFor(script)], [own, script]); const board = boards.find(b => b.id === id) || boards[0]; const keys = useMemo(() => (board ? keysOf(board) : []), [board]); const at = board && layer < board.keys.length ? layer : 0;
  const canAsk = script === 'Latn' && typeof navigator !== 'undefined' && !!navigator.keyboard?.getLayoutMap; if (!boards.length && !canAsk) return null;
  return (
    <details open={open} onToggle={e => setOpen(e.currentTarget.open)} data-typing-help className="group touch-40 rounded-md border border-gray-200 dark:border-gray-800">
      <summary className="flex items-center gap-1.5 px-3 min-h-9 text-xs text-gray-700 dark:text-gray-200 cursor-pointer select-none list-none [&::-webkit-details-marker]:hidden"><ChevronRight size={14} className="shrink-0 transition-transform group-open:rotate-90" />{t('Which key gives which letter')}</summary>
      {open && board && (
        <div className="px-3 pb-3 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            {boards.length > 1 ? <select aria-label={t('Keyboard')} value={board.id} onChange={e => { setId(e.target.value); setLayer(0); }} className={cn(fieldCls, 'w-auto max-w-full py-1')}>{boards.map(b => <option key={b.id} value={b.id}>{t(b.name)}</option>)}</select> : <span className="text-xs font-medium text-gray-900 dark:text-white">{t(board.name)}</span>}
            {board.keys.length > 1 && <div role="group" aria-label={t('Keys held down')} className="flex rounded-md border border-gray-200 dark:border-gray-700 overflow-hidden">{LAYERS.slice(0, board.keys.length).map((l, i) => <button key={l} type="button" aria-pressed={at === i} onClick={() => setLayer(i)} className={cn('px-2 h-8 text-xs', at === i ? 'bg-brand-600 text-onpress' : 'text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800')}>{t(l)}</button>)}</div>}
            {onType && !board.joins && <button type="button" aria-label={t('One letter back')} title={t('One letter back')} onClick={() => onType(null)} className="w-9 h-8 flex items-center justify-center rounded-md border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200"><Delete size={15} /></button>}
          </div>
          <div dir="ltr" className="overflow-x-auto custom-scrollbar pb-1"><div className="min-w-max space-y-1">
            {ROWS.map(([a, b], r) => <div key={a} className="flex gap-1" style={{ paddingLeft: [0, 20, 28, 40][r] }}>{keys.slice(a, b).map((k) => {
              const g = k.gives[at]; const no = g && lacks(g.text).length > 0; const types = g && !g.dead && !board.joins && onType;
              return (
                <button key={k.code} type="button" disabled={!types} onClick={() => onType(g.text)} aria-label={g ? t('{key} gives {letter}', { key: k.cap, letter: faceOf(g.text) }) : t('{key} gives no letter', { key: k.cap })} title={!g ? undefined : g.dead ? t('Pressed first, then the letter that carries it') : no ? t('Not in the font yet') : undefined}
                  className={cn('relative w-10 h-11 shrink-0 rounded border flex items-end justify-center pb-1 text-lg leading-none', g ? 'border-gray-300 dark:border-gray-600 text-gray-950 dark:text-gray-50' : 'border-gray-100 dark:border-gray-800', no && 'border-dashed', types && 'hover:border-brand-500 active:bg-brand-50 dark:active:bg-brand-950')}>
                  <span className="absolute top-0.5 left-1 text-[11px] leading-none text-gray-500 dark:text-gray-400 font-sans">{k.cap}</span>{g && <span className={cn('max-w-full overflow-hidden whitespace-nowrap', faceOf(g.text).length > 3 && 'text-[11px]')}>{faceOf(g.text)}</span>}
                </button>
              );
            })}</div>)}
          </div></div>
          <p className="text-[11px] text-gray-600 dark:text-gray-400">{board.joins ? t('The keyboard joins these letters into syllables as you type.') : t('Turn the keyboard on in the settings of your device to type with it. Here a key types its letter when you press it.')}{keys.some(k => k.gives[at] && lacks(k.gives[at].text).length > 0) && ` ${t('Dashed: not in the font yet.')}`}</p>
        </div>
      )}
      {open && !board && <p className="px-3 pb-3 text-xs text-gray-600 dark:text-gray-400">{t('The browser does not say what the keys of {script} give on this device.', { script: SCRIPT_BY_ID[script]?.name || script })}</p>}
    </details>
  );
};

export default TypingHelp;
