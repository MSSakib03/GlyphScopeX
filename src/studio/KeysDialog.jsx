// Every key of the Studio in one window ("?"), to look through, to search and to change (keyList.js makes the list, keySet.js holds what was changed).

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { RotateCcw, Search, X } from 'lucide-react';
import { Button, DialogPanel } from '../components/UIComponents';
import { useT } from '../fontlab/i18n';
import { assignKey, comboOf, heldKey } from '../fontlab/labPrefs';
import { keyText, showKeys } from './commands';
import { ownKeys, setOwnKeys, useKeySet } from './keySet';
import { EVERYWHERE } from './tools';
import { findKeys, keyGroups } from './keyList';
import { fingerOnly } from './traceFlow';
import { fieldCls } from './styles';
import { cn } from '../utils/utils';

// (not the Kbd of ui.jsx, which a phone hides: this window is about the keys)
const Keys = ({ keys }) => <span className="shrink-0 flex gap-1">{keys.map(k => <kbd key={k} className="px-1 py-px rounded border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 text-[11px] font-sans text-gray-600 dark:text-gray-300">{showKeys(k)}</kbd>)}</span>;
const quiet = 'min-h-8 px-2 rounded-md text-xs font-medium text-brand-700 dark:text-brand-300 hover:bg-brand-50 dark:hover:bg-gray-800';

/** The row being changed: it waits for a key and says what comes of it. */
const Asking = ({ row, said, clash, onTake, onNone, onUsual, onLeave }) => {
  const t = useT(); const free = row.keys.find(k => !heldKey(k));
  return (
    <div data-key-ask className="my-1 p-2.5 rounded-lg border border-brand-400 bg-brand-50/60 dark:bg-gray-800 space-y-2">
      <p className="text-xs font-medium text-gray-900 dark:text-white">{t('{n}: press the new key', { n: t(row.does) })}</p>
      {clash && <><p role="status" className="text-xs text-gray-700 dark:text-gray-200">{t('{k} is the key of {n}.', { k: showKeys(clash.combo), n: t(clash.does) })}</p>
        <div className="flex flex-wrap gap-1.5">
          <Button size="sm" onClick={() => onTake('take')}>{t('Use it here')}</Button>
          {free && <Button size="sm" variant="outline" onClick={() => onTake('swap')}>{t('Swap the two')}</Button>}
        </div><p className="text-[11px] text-gray-600 dark:text-gray-300">{free ? t('Used here, {n} has no key; swapped, it gets {k}.', { n: t(clash.does), k: showKeys(free) }) : t('{n} then has no key.', { n: t(clash.does) })}</p></>}
      {said && !clash && <p role="status" className="text-xs text-gray-700 dark:text-gray-200">{said}</p>}
      <div className="flex flex-wrap -mx-1">
        {row.changed && <button type="button" className={quiet} onClick={onUsual}>{row.usual.length ? t('Back to {k}', { k: showKeys(row.usual[0]) }) : t('Back to no key')}</button>}
        {free && <button type="button" className={quiet} onClick={onNone}>{t('No key')}</button>}
        <button type="button" className={quiet} onClick={onLeave}>{t('Cancel')}</button>
      </div>
    </div>
  );
};

const KeysDialog = ({ commands, onClose }) => {
  const t = useT(); const set = useKeySet(); const [q, setQ] = useState(''); const [every, setEvery] = useState(false); const [asks, setAsks] = useState(null); const [said, setSaid] = useState(''); const [clash, setClash] = useState(null); const [before, setBefore] = useState(null);
  const own = useMemo(() => ownKeys(), [set]); // eslint-disable-line react-hooks/exhaustive-deps
  const whole = useMemo(() => keyGroups(commands, true).map(g => ({ ...g, rows: g.rows.map(r => ({ ...r, changed: own[r.id] !== undefined, fixed: r.usual.length > 0 && r.usual.every(heldKey) })) })), [commands, own]);
  const groups = useMemo(() => findKeys(every ? whole : whole.map(g => ({ ...g, rows: g.rows.filter(r => r.keys.length || r.changed) })).filter(g => g.rows.length), q), [whole, every, q]);
  const list = useMemo(() => whole.flatMap(g => g.rows), [whole]); const moves = EVERYWHERE.filter(r => !q.trim() || r.map(x => keyText(x)).join(' ').toLowerCase().includes(q.trim().toLowerCase()));
  const canChange = !fingerOnly(); const some = Object.keys(own).length > 0; const search = useRef(null);
  const open = (id) => { setAsks(id); setClash(null); setSaid(''); setBefore(null); };
  const give = (id, combo, how) => {
    const got = assignKey(own, list, id, combo, how);
    if (got.held) { setClash(null); setSaid(got.held === 'browser' ? t('{k} belongs to the browser. Press another key.', { k: showKeys(combo) }) : t('{k} is fixed: it does the same everywhere. Press another key.', { k: showKeys(combo) })); return; }
    if (got.clash) { setClash({ combo, does: got.clash.does }); setSaid(''); return; }
    setOwnKeys(got.map); setAsks(null); setClash(null); setBefore(null); const r = list.find(x => x.id === id); const now = combo === null ? r.usual[0] : combo;
    setSaid(now ? t('{n} now has {k}.', { n: t(r.does), k: showKeys(now) }) : t('{n} now has no key.', { n: t(r.does) }));
  };
  const heard = useRef(null);
  useEffect(() => { heard.current = (e) => {
    if (asks) {
      if (['Tab', 'Enter', ' '].includes(e.key) && !e.ctrlKey && !e.altKey && !e.metaKey && e.target?.closest?.('[data-key-ask]')) return; // (the buttons of the row, with the keyboard)
      e.preventDefault(); e.stopPropagation(); if (e.key === 'Escape') { open(null); return; }
      const combo = comboOf(e); if (combo && !e.repeat) give(asks, combo); return;
    }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(); }
  }; });
  useEffect(() => { const on = (e) => heard.current(e); window.addEventListener('keydown', on, true); return () => window.removeEventListener('keydown', on, true); }, []);
  const row = (r) => {
    if (asks === r.id) return <Asking row={r} said={said} clash={clash} onLeave={() => open(null)} onNone={() => give(r.id, '')} onUsual={() => give(r.id, null)} onTake={(from) => give(r.id, clash.combo, { from })} />;
    const inside = <><span className="flex-1 text-left">{t(r.does)}{r.changed && <span className="block text-[11px] text-brand-700 dark:text-brand-300">{r.usual.length ? t('Changed; usually {k}', { k: showKeys(r.usual[0]) }) : t('Changed; usually no key')}</span>}</span>{r.keys.length ? <Keys keys={r.keys} /> : <span className="text-[11px] text-gray-500 dark:text-gray-400">{t('No key')}</span>}</>;
    const look = 'w-[calc(100%+1rem)] flex items-center justify-between gap-3 min-h-8 px-2 -mx-2 rounded-md text-xs text-gray-700 dark:text-gray-200';
    return !canChange || r.fixed ? <div className={look} data-key-row={r.id} data-fixed={r.fixed || undefined} title={r.fixed && canChange ? t('This key is fixed') : undefined}>{inside}</div>
      : <button type="button" data-key-row={r.id} title={t('Change this key')} onClick={() => open(r.id)} className={cn(look, 'hover:bg-gray-100 dark:hover:bg-gray-800')}>{inside}</button>;
  };
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 max-sm:p-2 bg-gray-950/50 backdrop-blur-sm" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <DialogPanel role="dialog" aria-modal="true" aria-labelledby="keys-title" data-keys onKeyDown={e => e.stopPropagation()} className="touch-40 w-full max-w-4xl max-h-[92dvh] flex flex-col rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 shadow-2xl overflow-hidden">
        <div className="shrink-0 flex flex-wrap items-center gap-2 px-4 sm:px-6 py-3 border-b border-gray-100 dark:border-gray-800">
          <h2 id="keys-title" className="flex-1 min-w-[10rem] text-base font-semibold text-gray-900 dark:text-white">{t('Keyboard shortcuts')}</h2>
          <div className="relative w-56 max-sm:order-last max-sm:w-full"><Search size={14} className="absolute left-2 top-1/2 -translate-y-1/2 text-gray-500 dark:text-gray-400" /><input ref={search} autoFocus value={q} onFocus={() => asks && open(null)} onChange={e => setQ(e.target.value)} placeholder={t('Find a key or what it does')} aria-label={t('Find a key or what it does')} className={cn(fieldCls, 'pl-7')} /></div>
          <button type="button" onClick={onClose} aria-label={t('Close')} className="h-8 w-8 inline-flex items-center justify-center rounded-md text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800"><X size={18} /></button>
          {canChange && <div className="basis-full flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-600 dark:text-gray-300">
            <p role="status" className="flex-1 min-w-[12rem]">{!asks && said ? said : t('Press a row to give it another key. Enter, Esc, the arrows, 1 to 4 and undo, copy and paste are fixed.')}</p>
            <label className="inline-flex items-center gap-1.5 min-h-8"><input type="checkbox" checked={every} onChange={e => setEvery(e.target.checked)} className="accent-brand-600" />{t('Also commands without a key')}</label>
            {before ? <Button size="sm" variant="outline" onClick={() => { setOwnKeys(before); setBefore(null); setSaid(t('Your keys are back.')); }}>{t('Undo')}</Button>
              : some && <Button size="sm" variant="outline" onClick={() => { open(null); setBefore(own); setOwnKeys({}); setSaid(t('Every key is the usual one again.')); }}><RotateCcw size={13} aria-hidden="true" />{t('All usual keys')}</Button>}
          </div>}
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar px-4 sm:px-6 py-4 columns-1 sm:columns-2 lg:columns-3 gap-8">
          {groups.map(g => <section key={g.name} aria-label={t(g.name)} className="mb-5"><ul>{g.rows.map((r, i) => <li key={r.id} className="break-inside-avoid-column">{!i && <h3 className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">{t(g.name)}</h3> /* (with its first row: a heading never stands alone at the foot of a column) */}{row(r)}</li>)}</ul></section>)}
          {moves.length > 0 && <section className="mb-5"><h3 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">{t('With every drawing tool')}</h3><dl className="space-y-1.5">{moves.map(([act, does]) => <div key={act} className="text-xs break-inside-avoid"><dt className="font-medium text-gray-900 dark:text-white">{keyText(act)}</dt><dd className="text-gray-600 dark:text-gray-300">{keyText(does)}</dd></div>)}</dl></section>}
          {!groups.length && !moves.length && <p role="status" className="text-sm text-gray-600 dark:text-gray-300">{t('No key does that.')}</p>}
        </div>
      </DialogPanel>
    </div>
  );
};

export default KeysDialog;
