// The card of the Basics font: the task at hand, a way to where it is done, and how many are done. It lies in a corner over the
// work, folds to a small button, and goes when the last task is done or it is put away.

import React, { useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { Check, ChevronDown, GraduationCap } from 'lucide-react';
import { Button } from '../components/UIComponents';
import { cn } from '../utils/utils';
import { TASKS, basicsNow } from './basicsTasks';

/** Press the tab or the button of a page by the name on it, and then a page inside it. */
const openPage = ({ page, sub }) => {
  const named = (name, among) => [...document.querySelectorAll(among)].find(e => e.offsetWidth && (e.innerText || '').trim().split('\n')[0] === name);
  (named(page, '[role=tab]') || named(page, 'button:not([data-menu])'))?.click();
  if (!sub) return; let left = 20; const find = () => { const inside = document.querySelector('#studio-view'); const select = inside?.querySelector('select'); const e = [...(inside?.querySelectorAll('nav button, [role=tab]') || [])].find(x => x.offsetWidth && (x.innerText || '').trim().split('\n')[0] === sub); if (e) { e.click(); return; } const o = select && [...select.options].find(x => x.text === sub); if (o) { const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set; set.call(select, o.value); select.dispatchEvent(new Event('change', { bubbles: true })); return; } if (left--) setTimeout(find, 100); }; setTimeout(find, 60);
};

const Basics = ({ project, onOpenLetter, onEnd }) => {
  const { done, next } = useMemo(() => basicsNow(project), [project]); const [open, setOpen] = useState(() => (typeof window === 'undefined' ? true : window.innerWidth >= 640)); const [skipped, setSkipped] = useState(() => new Set());
  const now = TASKS.find(t => !done.has(t.id) && !skipped.has(t.id)) || (next && [...skipped].length ? next : null); const count = done.size;
  // a task that has just been done is said, once
  const was = useRef(done); useEffect(() => { const fresh = TASKS.filter(t => done.has(t.id) && !was.current.has(t.id)); was.current = done; if (fresh.length) { toast.success(done.size === TASKS.length ? 'That was the last one: you know the basics. The font is yours to go on with.' : `Done: ${fresh[0].title.toLowerCase()}.`, { id: 'basics', duration: 3500 }); } }, [done]);
  if (!open) return <button type="button" data-basics="folded" onClick={() => setOpen(true)} className="fixed z-[60] left-2 bottom-24 sm:left-[5.5rem] sm:right-auto sm:bottom-12 inline-flex items-center gap-1.5 h-10 px-3 rounded-full bg-brand-600 text-white text-xs font-medium shadow-lg"><GraduationCap size={15} /> Basics {count}/{TASKS.length}</button>;
  return (
    <section data-basics={now?.id || 'end'} aria-label="The basics, step by step" className="fixed z-[60] left-2 right-2 bottom-20 sm:left-[5.5rem] sm:right-auto sm:bottom-12 sm:w-80 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-2xl p-3 space-y-2">
      <div className="flex items-center gap-2"><GraduationCap size={16} className="text-brand-600 dark:text-brand-300" /><span className="flex-1 text-xs font-medium text-gray-600 dark:text-gray-300">The basics · {count} of {TASKS.length} done</span><button type="button" onClick={() => setOpen(false)} aria-label="Fold the card" className="inline-flex items-center justify-center w-8 h-8 max-sm:w-10 max-sm:h-10 [@media(pointer:coarse)]:w-10 [@media(pointer:coarse)]:h-10 rounded-md text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800"><ChevronDown size={16} /></button></div>
      <div className="flex gap-1" aria-hidden="true">{TASKS.map(t => <span key={t.id} className={cn('h-1 flex-1 rounded-full', done.has(t.id) ? 'bg-emerald-600' : t === now ? 'bg-brand-500' : 'bg-gray-200 dark:bg-gray-700')} />)}</div>
      {now ? <>
        <h2 className="text-sm font-semibold text-gray-900 dark:text-white">{now.title}</h2><p className="text-[13px] leading-snug text-gray-700 dark:text-gray-200">{now.text}</p>
        <div className="flex flex-wrap gap-2 pt-1"><Button size="sm" className="min-h-10 sm:min-h-8 [@media(pointer:coarse)]:min-h-10" onClick={() => { if (now.where.letter) onOpenLetter(now.where.letter); else openPage(now.where); if (window.innerWidth < 640) setOpen(false); }}>{now.where.letter ? `Open ${now.where.letter}` : `Go to ${now.where.sub || now.where.page}`}</Button><Button size="sm" variant="ghost" className="min-h-10 sm:min-h-8 [@media(pointer:coarse)]:min-h-10" onClick={() => setSkipped(s => new Set([...s, now.id]))}>Skip</Button></div>
      </> : <>
        <h2 className="flex items-center gap-1.5 text-sm font-semibold text-gray-900 dark:text-white"><Check size={16} className="text-emerald-600" /> {count === TASKS.length ? 'You know the basics' : 'That was all of them'}</h2><p className="text-[13px] leading-snug text-gray-700 dark:text-gray-200">Go on with this font, or begin one of your own. The tasks are under Help whenever you want them again.</p>
        <Button size="sm" className="min-h-10 sm:min-h-8" onClick={onEnd}>Put this card away</Button>
      </>}
    </section>
  );
};

export default Basics;
