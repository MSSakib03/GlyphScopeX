// "What is this page for?": a small button on every page of the Studio that says, in a few lines, what the page
// is for and what the main things on it do. The words are those of the help beside the page (F1).

import React, { useEffect, useId, useRef, useState } from 'react';
import { CircleHelp } from 'lucide-react';
import { cn } from '../utils/utils';
import { useT } from '../fontlab/i18n';
import { fingerOnly, helpRows } from './traceFlow';
import { keyText, showKeys } from './commands';
import { keysNow, useKeySet } from './keySet';
import { PAGE_HELP } from './tools';

/** @param {{ page: string, side?: 'left'|'right', className?: string }} props  `side`: the edge of the button the card lines up with */
const PageWhat = ({ page, side = 'left', className }) => {
  const t = useT(); const it = PAGE_HELP[page]; useKeySet(); const helpKey = fingerOnly() ? '' : showKeys([].concat(keysNow('help', 'F1'))[0]); // (no key is named where there is none)
  const [open, setOpen] = useState(null); const box = useRef(null); const id = useId(); // open: where the card goes, or null
  const toggle = () => setOpen((o) => { if (o) return null; const r = box.current.getBoundingClientRect(); const w = Math.min(352, window.innerWidth - 16); const left = Math.max(8, Math.min(side === 'right' ? r.right - w : r.left, window.innerWidth - w - 8)); return window.innerHeight - r.bottom > 220 || r.top < 220 ? { left, top: r.bottom + 4, width: w, maxHeight: window.innerHeight - r.bottom - 12 } : { left, bottom: window.innerHeight - r.top + 4, width: w, maxHeight: r.top - 12 }; });
  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => { if (!box.current?.contains(e.target)) setOpen(null); }; const moved = (e) => { if (!box.current?.contains(e.target)) setOpen(null); };
    const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); setOpen(null); box.current?.querySelector('button')?.focus(); } };
    window.addEventListener('pointerdown', away, true); window.addEventListener('keydown', key, true); window.addEventListener('scroll', moved, true); window.addEventListener('resize', moved);
    return () => { window.removeEventListener('pointerdown', away, true); window.removeEventListener('keydown', key, true); window.removeEventListener('scroll', moved, true); window.removeEventListener('resize', moved); };
  }, [open]);
  if (!it) return null;
  return (
    <span ref={box} data-page-what={page} className={cn('relative inline-flex', className)}>
      <button type="button" aria-expanded={!!open} aria-controls={open ? id : undefined} onClick={toggle}
        className="inline-flex items-center gap-1.5 h-8 [@media(pointer:coarse)]:h-10 px-2 rounded-md text-xs font-medium text-brand-700 dark:text-brand-300 hover:bg-brand-50 dark:hover:bg-gray-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 whitespace-nowrap">
        <CircleHelp size={14} aria-hidden="true" /><span className={side === 'right' ? 'max-sm:sr-only' : undefined}>{t('What is this page for?')}</span>
      </button>
      {open && (
        <span id={id} role="note" style={open} className="fixed z-[75] block overflow-y-auto rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-xl p-3 text-left whitespace-normal">
          <span className="block text-sm font-semibold text-gray-900 dark:text-white">{t(it.name)}</span>
          <span className="block mt-1 text-sm leading-snug text-gray-700 dark:text-gray-200">{keyText(t(it.about))}</span>
          {it.how.length > 0 && <span className="block mt-2 space-y-1.5">{helpRows(it.how).map(([act, does]) => <span key={act} className="block text-xs leading-snug"><span className="font-medium text-gray-900 dark:text-white">{keyText(t(act))}</span><span className="text-gray-600 dark:text-gray-300">: {keyText(t(does))}</span></span>)}</span>}
          {helpKey && <span className="block mt-2 text-[11px] text-gray-500 dark:text-gray-400">{t('{k} keeps this open beside the page.', { k: helpKey })}</span>}
        </span>
      )}
    </span>
  );
};

export default PageWhat;
