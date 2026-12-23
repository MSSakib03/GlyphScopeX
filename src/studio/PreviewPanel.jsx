// The Preview panel along the bottom (FontLab's Preview): a line of your own text set in the font
// as it is now, solid and large, with its features and kerning.

import React, { useState } from 'react';
import { ChevronDown, Contrast, PenTool } from 'lucide-react';
import { cn } from '../utils/utils';
import { useT } from '../fontlab/i18n';
import { IconBtn } from './ui';
import { GHOST_FONT } from './ghost';

const PreviewPanel = ({ family, text, onText, fallback, onClose, blank = false, next = null, onDraw, pale = '' }) => {
  const t = useT();
  const [size, setSize] = useState(56);
  const [dark, setDark] = useState(false);
  // nothing to show before the first letter is drawn: one line that says so
  // beside the canvas it keeps its height, so the first stroke doesn't move the letter being drawn
  if (blank) {
    return (
      <section className={cn('shrink-0 flex items-center gap-2', pale ? 'h-[124px]' : 'h-9', 'pl-3 pr-1 border-t border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 text-xs text-gray-500 dark:text-gray-400')} aria-label={t('Preview')}>
        <span className="flex-1 min-w-0 truncate">{pale && <span className="block truncate pb-1 text-4xl leading-normal text-gray-300 dark:text-gray-700" style={{ fontFamily: GHOST_FONT }} aria-hidden="true">{pale}</span>}<span className="font-medium text-gray-700 dark:text-gray-200">{t('Preview')}</span> · {t('Your font shows here as soon as a letter is drawn.')}</span>
        {next && <button type="button" onClick={() => onDraw(next.gid)} className="flex items-center gap-1.5 h-7 px-2.5 rounded-md text-brand-700 dark:text-brand-300 font-medium hover:bg-brand-50 dark:hover:bg-gray-800"><PenTool size={13} /> {t('Draw {n}', { n: next.ch })}</button>}
        <IconBtn icon={ChevronDown} label="Hide the preview" onClick={onClose} className="w-7 h-7" size={14} />
      </section>
    );
  }
  return (
    <section className="h-[124px] shrink-0 flex border-t border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900" aria-label={t('Preview')}>
      <div className="w-7 shrink-0 flex flex-col items-center border-r border-gray-200 dark:border-gray-800 py-1">
        <IconBtn icon={ChevronDown} label="Hide the preview" onClick={onClose} className="w-6 h-6" size={14} />
        <span className="flex-1 flex items-center text-[10px] font-semibold uppercase tracking-widest text-gray-400 [writing-mode:vertical-rl] rotate-180">{t('Preview')}</span>
      </div>
      <div className={cn('flex-1 min-w-0 flex items-center overflow-x-auto overflow-y-hidden no-scrollbar px-4', dark ? 'bg-gray-950 text-white' : 'bg-white dark:bg-gray-950 text-gray-950 dark:text-gray-50')}>
        <input value={text ?? fallback} onChange={(e) => onText(e.target.value)} placeholder={t('Type to preview')} aria-label={t('Preview text')} spellCheck={false}
          className="w-full h-full bg-transparent border-0 focus:outline-none focus:ring-0 p-0 placeholder:text-gray-300 dark:placeholder:text-gray-700" style={{ fontFamily: family ? `"${family}"` : undefined, fontSize: size, lineHeight: 1.5 }} />
      </div>
      <div className="w-9 shrink-0 flex flex-col items-center gap-1 py-1.5 border-l border-gray-200 dark:border-gray-800">
        <IconBtn icon={Contrast} label="Light on dark" active={dark} onClick={() => setDark(d => !d)} className="w-7 h-7" size={14} />
        <input type="range" min={20} max={96} value={size} onChange={(e) => setSize(Number(e.target.value))} aria-label={t('Size')} title={`${size} px`} className="accent-brand-600 h-16 w-4" style={{ writingMode: 'vertical-lr', direction: 'rtl' }} />
      </div>
    </section>
  );
};

export default PreviewPanel;
