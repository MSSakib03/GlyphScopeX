// The Preview panel along the bottom (FontLab's Preview): a line of your own text set in the font
// as it is now, solid and large, with its features and kerning.

import React, { useState } from 'react';
import { ChevronDown, Contrast } from 'lucide-react';
import { cn } from '../utils/utils';
import { useT } from '../fontlab/i18n';
import { IconBtn } from './ui';

const PreviewPanel = ({ family, text, onText, fallback, onClose }) => {
  const t = useT();
  const [size, setSize] = useState(56);
  const [dark, setDark] = useState(false);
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
