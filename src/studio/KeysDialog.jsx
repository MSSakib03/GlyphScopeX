// Every key of the Studio in one window ("?"), to look through or to search (keyList.js makes the list).

import React, { useEffect, useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';
import { DialogPanel } from '../components/UIComponents';
import { useT } from '../fontlab/i18n';
import { keyText, showKeys } from './commands';
import { EVERYWHERE } from './tools';
import { findKeys, keyGroups } from './keyList';
import { Kbd } from './ui';
import { fieldCls } from './styles';
import { cn } from '../utils/utils';

const KeysDialog = ({ commands, onClose }) => {
  const t = useT(); const [q, setQ] = useState(''); const all = useMemo(() => keyGroups(commands), [commands]); const groups = useMemo(() => findKeys(all, q), [all, q]); const every = EVERYWHERE.filter(r => !q.trim() || r.join(' ').toLowerCase().includes(q.trim().toLowerCase()));
  useEffect(() => { const esc = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(); } }; window.addEventListener('keydown', esc, true); return () => window.removeEventListener('keydown', esc, true); }, [onClose]);
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 max-sm:p-2 bg-gray-950/50 backdrop-blur-sm" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <DialogPanel role="dialog" aria-modal="true" aria-labelledby="keys-title" data-keys onKeyDown={e => e.stopPropagation()} className="touch-40 w-full max-w-4xl max-h-[92dvh] flex flex-col rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 shadow-2xl overflow-hidden">
        <div className="shrink-0 flex flex-wrap items-center gap-2 px-4 sm:px-6 py-3 border-b border-gray-100 dark:border-gray-800">
          <h2 id="keys-title" className="flex-1 min-w-[10rem] text-base font-semibold text-gray-900 dark:text-white">{t('Keyboard shortcuts')}</h2>
          <div className="relative w-56 max-sm:order-last max-sm:w-full"><Search size={14} className="absolute left-2 top-1/2 -translate-y-1/2 text-gray-500 dark:text-gray-400" /><input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder={t('Find a key or what it does')} aria-label={t('Find a key or what it does')} className={cn(fieldCls, 'pl-7')} /></div>
          <button type="button" onClick={onClose} aria-label={t('Close')} className="h-8 w-8 inline-flex items-center justify-center rounded-md text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800"><X size={18} /></button>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar px-4 sm:px-6 py-4 columns-1 sm:columns-2 lg:columns-3 gap-6">
          {groups.map(g => <section key={g.name} className="mb-5 break-inside-avoid-column"><h3 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">{t(g.name)}</h3><ul className="space-y-1.5">{g.rows.map(r => <li key={r.id} className="flex items-baseline justify-between gap-3 text-xs text-gray-700 dark:text-gray-200 break-inside-avoid"><span>{t(r.does)}</span><span className="shrink-0 flex gap-1">{r.keys.map(k => <Kbd key={k}>{showKeys(k)}</Kbd>)}</span></li>)}</ul></section>)}
          {every.length > 0 && <section className="mb-5"><h3 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">{t('With every drawing tool')}</h3><dl className="space-y-1.5">{every.map(([act, does]) => <div key={act} className="text-xs break-inside-avoid"><dt className="font-medium text-gray-900 dark:text-white">{keyText(act)}</dt><dd className="text-gray-600 dark:text-gray-300">{keyText(does)}</dd></div>)}</dl></section>}
          {!groups.length && !every.length && <p role="status" className="text-sm text-gray-600 dark:text-gray-300">{t('No key does that.')}</p>}
        </div>
      </DialogPanel>
    </div>
  );
};

export default KeysDialog;
