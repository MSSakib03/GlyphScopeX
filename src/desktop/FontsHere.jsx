// Open a font that is installed on this computer: a button, and the list with a search behind it.
import React, { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { LoaderCircle, Search, Type, X } from 'lucide-react';
import { DialogPanel } from '../components/UIComponents';
import { cn, plural } from '../utils/utils';
import { canListFonts, fontFile, listFonts, matching } from './installedFonts';

const SHOWN = 200;

const ListDialog = ({ onFiles, onClose, asked }) => {
  const [list, setList] = useState(null); const [wrong, setWrong] = useState(null); const [find, setFind] = useState(''); const [busy, setBusy] = useState(null); const words = useDeferredValue(find); const live = useRef(true);
  useEffect(() => { live.current = true; asked.then(l => live.current && setList(l), err => live.current && setWrong(`The fonts could not be listed: ${err.message}.`)); return () => { live.current = false; }; }, [asked]);
  const found = useMemo(() => (list ? matching(list, words) : []), [list, words]);
  const open = async (f) => { setBusy(f.key); setWrong(null); try { const file = await fontFile(f); if (!live.current) return; onClose(); onFiles([file]); } catch (err) { console.error(err); if (live.current) { setWrong(`“${f.family} ${f.style}” could not be opened: ${err.message}.`); setBusy(null); } } };
  return createPortal(
    <div className="fixed inset-0 z-[100] bg-gray-950/40 flex items-start justify-center pt-[7vh] px-3" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }} onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); onClose(); } e.stopPropagation(); }}>
      <DialogPanel role="dialog" aria-modal="true" aria-label="Fonts on this computer" className="flex flex-col w-full max-w-md max-h-[80dvh] rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 shadow-2xl overflow-hidden">
        <div className="shrink-0 flex items-center px-4 h-11 border-b border-gray-100 dark:border-gray-800">
          <h2 className="flex-1 text-sm font-semibold text-gray-900 dark:text-white">Fonts on this computer</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="p-2 rounded text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"><X size={16} /></button>
        </div>
        <label className="shrink-0 flex items-center gap-2 mx-4 my-3 px-2.5 rounded-lg border border-gray-300 dark:border-gray-700 focus-within:border-brand-400"><Search size={15} className="shrink-0 text-gray-500 dark:text-gray-400" aria-hidden="true" />
          <input autoFocus value={find} onChange={(e) => setFind(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && found.length && find === words && !busy) open(found[0]); }} aria-label="Search the fonts" placeholder="Search by name" className="flex-1 min-w-0 h-10 bg-transparent text-sm text-gray-900 dark:text-gray-100 focus:outline-none" /></label>
        {wrong && <p role="alert" className="px-4 pb-2 text-xs text-red-700 dark:text-red-400">{wrong}</p>}
        {!list && !wrong && <p role="status" className="px-4 pb-4 text-sm text-gray-500 dark:text-gray-400">Looking for the fonts…</p>}
        {list && <p role="status" className="px-4 pb-1 text-xs text-gray-500 dark:text-gray-400">{found.length ? plural(found.length, 'font') : 'No font has this name.'}{found.length > SHOWN && `, the first ${SHOWN} are shown. Search to see the others.`}</p>}
        <ul className="flex-1 min-h-0 overflow-y-auto custom-scrollbar px-2 pb-2">
          {found.slice(0, SHOWN).map(f => (
            <li key={f.key}><button type="button" disabled={!!busy} onClick={() => open(f)} className="w-full min-h-10 flex items-center gap-2 px-2 rounded-lg text-left text-sm text-gray-900 dark:text-gray-100 hover:bg-gray-50 dark:hover:bg-gray-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500">
              <span className="flex-1 min-w-0 truncate">{f.family} <span className="text-gray-500 dark:text-gray-400">{f.style}</span></span>{busy === f.key && <LoaderCircle size={14} className="animate-spin" aria-label="Opening" />}
            </button></li>
          ))}
        </ul>
      </DialogPanel>
    </div>, document.body);
};

/** `onFiles([File])` gets the chosen font. Nothing stands here where the fonts can't be listed. */
const FontsHere = ({ onFiles, disabled, className, label = 'Fonts on this computer' }) => {
  const [asked, setAsked] = useState(null);
  if (!canListFonts()) return null;
  return <>
    <button type="button" disabled={disabled} onClick={() => { const l = listFonts(); l.catch(() => {}); setAsked(l); }} className={cn('inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-brand-700 dark:text-brand-300 bg-brand-50 dark:bg-brand-950/40 hover:bg-brand-100 dark:hover:bg-brand-900/50 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500', className)}><Type size={14} aria-hidden="true" /> {label}</button>
    {asked && <ListDialog asked={asked} onFiles={onFiles} onClose={() => setAsked(null)} />}
  </>;
};
export default FontsHere;
