// What the canvas shows: every aid with its name, what it is for, and a switch. The one list (viewAids.js) as it
// stands under "View" in the toolbar, beside the canvas and in the sheet of a phone.

import React, { useContext } from 'react';
import { cn } from '../utils/utils';
import { useT } from '../fontlab/i18n';
import NumberField from './NumberField';
import { GridHold, VIEW_AIDS, aidOn } from './viewAids';

/** What belongs to the grid, under its switch: the size of a cell, and whether the drawing keeps to it. */
const GridRow = () => {
  const t = useT(); const grid = useContext(GridHold); if (!grid) return null;
  return (
    <div data-grid-row className="pl-[38px] pr-3 pb-2 space-y-1">
      <div className="flex items-center gap-2 text-xs text-gray-700 dark:text-gray-200">
        <NumberField label={t('Cell')} ariaLabel={t('Size of a cell of the grid, in units')} value={grid.cell} min={1} max={2000} refuse={v => v < 1} suffix={t('units')} onChange={gridCell => grid.set({ gridCell })} className="flex items-center gap-1.5" inputClassName="!mt-0 !py-1 w-[4.5rem]" />
        {grid.own && <button type="button" onClick={() => grid.set({ gridCell: 0 })} className="h-7 px-1.5 rounded text-[11px] font-medium text-brand-700 dark:text-brand-300 hover:bg-brand-50 dark:hover:bg-gray-800">{t('Usual size')}</button>}
      </div>
      <label className="flex items-start gap-2 min-h-7 py-1 text-xs text-gray-700 dark:text-gray-200"><input type="checkbox" checked={grid.snap} onChange={e => grid.set({ gridSnap: e.target.checked })} className="mt-0.5 accent-brand-600" /><span>{t('Snap to the grid')}<span className="block text-[11px] leading-snug text-gray-500 dark:text-gray-400">{t('Points, handles, shapes and the pen keep to its crossings. A line, a guide or a point near by comes first; Ctrl while you drag lets go.')}</span></span></label>
    </div>
  );
};

const ViewList = ({ display, tool, onDisplay, wide = false }) => {
  const t = useT();
  return (
    <div className={cn(wide && 'grid grid-cols-1 gap-0.5')} data-view-list>
      {VIEW_AIDS.map((a) => { const on = aidOn(a, display, tool); return (
        <React.Fragment key={a.key}><button type="button" role="switch" aria-checked={on} aria-label={t(a.name)} title={t(a.about)} onClick={() => onDisplay(a.key, !on)} className="w-full flex items-center gap-2.5 px-3 py-1.5 min-h-10 text-left hover:bg-brand-50 dark:hover:bg-gray-800">
          <a.icon size={16} className={cn('shrink-0', on ? 'text-brand-600 dark:text-brand-300' : 'text-gray-400 dark:text-gray-500')} />
          <span className="flex-1 min-w-0"><span className={cn('block text-sm', on ? 'font-medium text-gray-900 dark:text-white' : 'text-gray-700 dark:text-gray-200')}>{t(a.name)}</span><span className="block text-[11px] leading-snug text-gray-500 dark:text-gray-400">{t(a.about)}</span></span>
          <span aria-hidden className={cn('shrink-0 w-9 h-5 rounded-full p-0.5 transition-colors', on ? 'bg-brand-600 dark:bg-brand-500' : 'bg-gray-300 dark:bg-gray-700')}><span className={cn('block w-4 h-4 rounded-full transition-transform', on ? 'bg-onpress translate-x-4' : 'bg-white')} /></span>
          <span className="shrink-0 w-6 text-[11px] font-semibold text-gray-600 dark:text-gray-300">{t(on ? 'On' : 'Off')}</span>
        </button>{a.key === 'grid' && on && <GridRow />}</React.Fragment>
      ); })}
    </div>
  );
};

export default ViewList;
