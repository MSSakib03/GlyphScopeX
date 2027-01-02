// Forms: letters of other languages that the font's shapes could give, folded by groups of languages, with a search. A press adds one letter, or all of a language.

import React, { useMemo, useState } from 'react';
import { ChevronRight, Search } from 'lucide-react';
import { cn, plural } from '../utils/utils';
import { useT } from '../fontlab/i18n';
import { moreLetters } from '../fontlab/engine/families';
import { Button } from '../components/UIComponents';
import { findLetters, otherLetters } from './letterGroups';
import { fieldCls } from './styles';

const ch = (cp) => String.fromCodePoint(cp); const ring = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40';
const FIRST = 9; // letters shown on a folded row

const Letters = ({ cps, onMake }) => { const t = useT(); return <div className="flex flex-wrap gap-1">{cps.map(cp => <button key={cp} type="button" title={t('Add this letter')} onClick={() => onMake([cp])} className={cn('min-w-9 min-h-9 [@media(pointer:coarse)]:min-h-10 px-2 rounded-md border text-lg leading-none border-gray-200 dark:border-gray-700 text-gray-900 dark:text-gray-100 hover:border-brand-400', ring)}>{ch(cp)}</button>)}</div>; };
const Language = ({ l, onMake }) => { const t = useT(); return <li data-language={l.code} className="flex items-center gap-x-3 gap-y-1 max-sm:flex-wrap"><span className="w-36 max-sm:w-auto shrink-0 text-xs font-medium text-gray-800 dark:text-gray-100">{t(l.name)}</span><div className="max-sm:order-last max-sm:basis-full"><Letters cps={l.cps} onMake={onMake} /></div><button type="button" onClick={() => onMake(l.cps)} className={cn('shrink-0 text-xs underline text-brand-700 dark:text-brand-300 hover:no-underline rounded [@media(pointer:coarse)]:min-h-10', ring)}>{l.cps.length === 1 ? t('Add it') : t('Add all {n}', { n: l.cps.length })}</button></li>; };

const OtherLetters = ({ project, script, onMake }) => {
  const t = useT(); const [words, setWords] = useState(''); const [open, setOpen] = useState(null);
  const groups = useMemo(() => otherLetters(script, moreLetters(project)), [project, script]); const found = useMemo(() => findLetters(groups, words), [groups, words]);
  if (!groups.length) return <p role="status" className="text-xs text-gray-600 dark:text-gray-300">{t('Every letter of the other languages is in the font.')}</p>;
  return (
    <div data-other-letters className="space-y-2">
      <label className="relative block max-w-xs"><Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-500 dark:text-gray-400" aria-hidden="true" /><input type="search" value={words} onChange={e => setWords(e.target.value)} placeholder={t('Find a language or a letter')} aria-label={t('Find a language or a letter')} className={cn(fieldCls, 'pl-8')} /></label>
      {words.trim() ? (found.length ? <ul className="space-y-3">{found.slice(0, 12).map(l => <Language key={l.code} l={l} onMake={onMake} />)}{found.length > 12 && <li className="text-xs text-gray-500 dark:text-gray-400">{t('{n} more: write a longer name.', { n: found.length - 12 })}</li>}</ul> : <p role="status" className="text-xs text-gray-600 dark:text-gray-300">{t('No language or letter here is called that. It may be in the font already.')}</p>)
        : <ul className="divide-y divide-gray-100 dark:divide-gray-800 border-y border-gray-100 dark:border-gray-800">{groups.map((g) => { const on = open === g.id; return (
          <li key={g.id} data-group={g.id}>
            <button type="button" aria-expanded={on} onClick={() => setOpen(on ? null : g.id)} className={cn('w-full flex items-center gap-2 min-h-9 [@media(pointer:coarse)]:min-h-10 text-left rounded', ring)}><ChevronRight size={14} aria-hidden="true" className={cn('shrink-0 text-gray-500 dark:text-gray-400 transition-transform', on && 'rotate-90')} /><span className="w-40 max-sm:w-auto max-sm:flex-1 shrink-0 text-xs font-medium text-gray-800 dark:text-gray-100">{t(g.name)}</span><span className="text-xs tabular-nums text-gray-500 dark:text-gray-400 w-16 shrink-0">{plural(g.cps.length, 'letter')}</span>{!on && <bdi dir="rtl" className="max-sm:hidden min-w-0 truncate text-base text-gray-700 dark:text-gray-200">{g.cps.slice(0, FIRST).map(ch).join(' ')}{g.cps.length > FIRST ? ' …' : ''}</bdi>}</button>
            {on && <div className="pb-3 pl-6 space-y-2">{g.languages.length !== 1 && <Button size="sm" variant="outline" onClick={() => onMake(g.cps)}>{t('Add all {n}', { n: g.cps.length })}</Button>}{g.languages.length ? <ul className="space-y-2">{g.languages.map(l => <Language key={l.code} l={l} onMake={onMake} />)}</ul> : <Letters cps={g.cps} onMake={onMake} />}</div>}
          </li>
        ); })}</ul>}
    </div>
  );
};
export default OtherLetters;
