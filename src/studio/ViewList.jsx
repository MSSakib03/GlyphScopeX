// What the canvas shows: every aid with its name, what it is for, and a switch. The one list (viewAids.js) as it
// stands under "View" in the toolbar, beside the canvas and in the sheet of a phone.

import React from 'react';
import { cn } from '../utils/utils';
import { useT } from '../fontlab/i18n';
import { VIEW_AIDS, aidOn } from './viewAids';

const ViewList = ({ display, tool, onDisplay, wide = false }) => {
  const t = useT();
  return (
    <div className={cn(wide && 'grid grid-cols-1 gap-0.5')} data-view-list>
      {VIEW_AIDS.map((a) => { const on = aidOn(a, display, tool); return (
        <button key={a.key} type="button" role="switch" aria-checked={on} aria-label={t(a.name)} title={t(a.about)} onClick={() => onDisplay(a.key, !on)} className="w-full flex items-center gap-2.5 px-3 py-1.5 min-h-10 text-left hover:bg-brand-50 dark:hover:bg-gray-800">
          <a.icon size={16} className={cn('shrink-0', on ? 'text-brand-600 dark:text-brand-300' : 'text-gray-400 dark:text-gray-500')} />
          <span className="flex-1 min-w-0"><span className={cn('block text-[13px]', on ? 'font-medium text-gray-900 dark:text-white' : 'text-gray-700 dark:text-gray-200')}>{t(a.name)}</span><span className="block text-[11px] leading-snug text-gray-500 dark:text-gray-400">{t(a.about)}</span></span>
          <span aria-hidden className={cn('shrink-0 w-9 h-5 rounded-full p-0.5 transition-colors', on ? 'bg-brand-600 dark:bg-brand-500' : 'bg-gray-300 dark:bg-gray-700')}><span className={cn('block w-4 h-4 rounded-full bg-white transition-transform', on && 'translate-x-4')} /></span>
          <span className="shrink-0 w-6 text-[11px] font-semibold text-gray-600 dark:text-gray-300">{t(on ? 'On' : 'Off')}</span>
        </button>
      ); })}
    </div>
  );
};

export default ViewList;
