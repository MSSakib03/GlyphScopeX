// The frame of every work area but Draw: its parts in one list at the left, the page beside it; on a phone a row at the top with
// the way to the other pages and the parts to choose from. And the switch between the areas, in the title row.

import React, { useMemo } from 'react';
import { ChevronDown, Files } from 'lucide-react';
import { cn } from '../utils/utils';
import { useT } from '../fontlab/i18n';
import { AREAS, formsScript, partNow, partsOf } from './areas';
import { scriptsInFont } from './scriptTools';
import { scriptName } from '../fontlab/engine/scripts';
import PageWhat from './PageWhat';
import { fieldCls } from './styles';

/** Draw · Space · Forms · Design · Styles · Info. The icons go where the row is short: a word says more than a picture of it. */
export const AreaSwitch = ({ area, onArea }) => {
  const t = useT();
  return (
    <nav aria-label={t('Work areas')} data-areas className="hidden md:flex shrink-0 items-center gap-0.5 p-0.5 rounded-lg bg-gray-100 dark:bg-gray-800">
      {AREAS.map(a => <button key={a.id} type="button" data-area={a.id} aria-current={a.id === area ? 'true' : undefined} onClick={() => onArea(a.id)} title={t(a.about)}
        className={cn('flex items-center gap-1.5 h-7 px-2.5 max-[1100px]:px-2 max-[860px]:px-1.5 rounded-md text-xs font-medium whitespace-nowrap', a.id === area ? 'bg-white dark:bg-gray-950 shadow-sm text-brand-700 dark:text-brand-200' : 'text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white')}>
        <a.icon size={14} aria-hidden="true" className="hidden min-[1560px]:block" />{t(a.name)}</button>)}
    </nav>
  );
};

/** The script the Forms pages are for, where a font has more than one. */
export const ScriptPick = ({ project, tab, onPick }) => {
  const t = useT(); const all = useMemo(() => scriptsInFont(project), [project]); if (all.length < 2) return null;
  return <select value={formsScript(project, tab)} onChange={e => onPick(e.target.value)} aria-label={t('Script')} className={cn(fieldCls, '!mt-0')}>{all.map(id => <option key={id} value={id}>{scriptName(id)}</option>)}</select>;
};

/**
 * @param tab     the page in front ({ type, page, … })
 * @param onPart  ({ type, page }) → void
 * @param onPages on a phone: opens the sheet of all pages
 * @param head    what stands over the list (the script the forms are for)
 */
const AreaShell = ({ area, tab, project, clusters, onPart, onPages, head = null, children }) => {
  const t = useT(); const it = AREAS.find(a => a.id === area);
  const groups = useMemo(() => partsOf(area, project, { tab, clusters }), [area, project, tab, clusters]); const now = partNow(groups, tab); const many = groups.reduce((n, g) => n + g.items.length, 0) > 1;
  const keyOf = (x) => `${x.type}:${x.page || ''}`;
  return (
    <div className="h-full min-h-0 flex flex-col md:flex-row" data-area-shell={area}>
      <div className="md:hidden touch-40 shrink-0 flex items-center gap-2 px-2 py-1 border-b border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900">
        <button type="button" onClick={onPages} aria-haspopup="dialog" className="shrink-0 flex items-center gap-1.5 h-10 px-3 rounded-full bg-brand-600 text-onpress text-xs font-semibold"><Files size={16} />{t(it.name)}<ChevronDown size={14} /></button>
        {many && <select data-area-parts value={now ? keyOf(now) : ''} onChange={(e) => onPart(groups.flatMap(g => g.items).find(x => keyOf(x) === e.target.value))} aria-label={t('Parts of {n}', { n: t(it.name) })} className={cn(fieldCls, 'flex-1 min-w-0 h-10 !mt-0')}>
          {groups.map((g, i) => (g.title ? <optgroup key={i} label={t(g.title)}>{g.items.map(x => <option key={keyOf(x)} value={keyOf(x)}>{t(x.label)}</option>)}</optgroup> : g.items.map(x => <option key={keyOf(x)} value={keyOf(x)}>{t(x.label)}</option>)))}</select>}
        <PageWhat page={tab.type} side="right" className="ml-auto shrink-0" />
      </div>
      {head && <div className="md:hidden shrink-0 px-2 py-1 border-b border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900 empty:hidden">{head}</div>}
      {many && <nav aria-label={t('Parts of {n}', { n: t(it.name) })} data-area-list className="hidden md:flex touch-40 w-52 shrink-0 flex-col border-r border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900 overflow-y-auto custom-scrollbar p-2">
        {head && <div className="pb-2">{head}</div>}
        {groups.map((g, i) => (
          <div key={i} role="group" aria-label={g.title ? t(g.title) : undefined} className={cn(i > 0 && 'mt-3')}>
            {g.title && <h2 className="px-2.5 pb-1 text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">{t(g.title)}</h2>}
            {g.items.map((x) => { const on = !!now && keyOf(x) === keyOf(now); return (
              <button key={keyOf(x)} type="button" data-part-link={keyOf(x)} onClick={() => onPart(x)} aria-current={on ? 'page' : undefined} title={on ? undefined : t(x.hint)}
                className={cn('w-full text-left px-2.5 py-1.5 rounded-md text-xs font-medium', on ? 'bg-brand-50 dark:bg-gray-800 text-brand-700 dark:text-brand-200' : 'text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800')}>
                <span className="block leading-5">{t(x.label)}</span>{on && <span className="block text-[11px] leading-4 font-normal text-gray-600 dark:text-gray-300">{t(x.hint)}</span>}
              </button>
            ); })}
          </div>
        ))}
        <PageWhat page={tab.type} className="mt-auto pt-3" />
      </nav>}
      <div className="flex-1 min-w-0 min-h-0">{children}</div>
    </div>
  );
};
export default AreaShell;
