// New font, first column: the script. Those most used come first, then the others by place, then every script there is; the search finds all of them,
// by their name or by a language written in them. A press takes a script, + puts one beside it.

import React, { memo, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Plus, Search, Shapes, X } from 'lucide-react';
import { cn } from '../utils/utils';
import { useT } from '../fontlab/i18n';
import { Letter } from '../components/Letter';
import { useLetters } from '../components/scriptLetters';
import { COUNT, GROUPS, OTHERS, findScripts, shortName, usualSet } from './scriptList';
import { ring } from './frontUi';

const Row = memo(({ id, set, name, of = '', letter, state, several, stop, plain = false, act }) => {
  const at = state === 'at'; const on = state !== 'off'; const edge = cn('shrink-0 flex items-center justify-center rounded-lg', ring, 'focus-visible:ring-inset'); const tab = stop ? 0 : -1;
  return (
    <li role="none" data-row={id} className={cn('group/row flex rounded-lg text-row', plain ? 'h-9 [@media(pointer:coarse)]:h-10' : 'h-[42px]', at ? 'bg-press text-onpress font-semibold' : on ? 'text-ink font-semibold shadow-[inset_0_0_0_1px_rgb(var(--edge))]' : 'text-ink hover:bg-wash')}>
      <button type="button" role="radio" data-script={id} data-writes={set} aria-checked={at} tabIndex={tab} onClick={() => act('take', id, set)} className={cn('min-w-0 flex-1 flex items-center gap-3 pl-2.5 rounded-lg text-left', ring, 'focus-visible:ring-inset', at && 'focus-visible:ring-onpress')}>
        {!plain && <span className="w-10 shrink-0 flex justify-center"><Letter of={letter} className="h-6 w-10" /></span>}<span className="min-w-0 truncate">{name}{of && <span className={cn('font-normal', at ? 'text-onpress/75' : 'text-quiet')}> {of}</span>}</span>
      </button>
      {!on ? <button type="button" tabIndex={tab} onClick={() => act('add', id, set)} aria-label={`Add ${name} to this font`} title={`Add ${name} to this font`} className={cn(edge, 'min-w-10 px-2.5 gap-1 text-note font-medium text-quiet hover:text-ink focus-visible:text-ink')}><Plus size={15} aria-hidden="true" /><span className="hidden [@media(pointer:fine)]:group-hover/row:inline group-focus-within/row:inline">Add</span></button>
        : several ? <button type="button" tabIndex={tab} onClick={() => act('leave', id, set)} aria-label={`Leave ${name} out`} title="Leave it out" className={cn(edge, 'w-10', at ? 'text-onpress/80 hover:text-onpress' : 'text-quiet hover:text-ink')}><X size={16} /></button> : <span aria-hidden="true" className={cn(edge, 'w-10')}><Check size={17} /></span>}
    </li>
  );
});

/** `entries`: the scripts chosen; `at`: the one that is looked at; `onTake`, `onAdd` and `onLeave` get (script, its set). */
const ScriptColumn = ({ entries, at, icons, onTake, onAdd, onLeave, onIcons }) => {
  const t = useT(); const letters = useLetters(); const [words, setWords] = useState(''); const late = useDeferredValue(words); const found = useMemo(() => findScripts(late), [late]); const list = useRef(null);
  const now = useRef(null); useEffect(() => { now.current = { take: onTake, add: onAdd, leave: onLeave }; }); const [act] = useState(() => (what, id, set) => now.current[what](id, set));
  const state = (id) => (icons ? 'off' : id === at ? 'at' : entries.includes(id) ? 'on' : 'off'); const several = entries.length > 1;
  // one stop for the Tab key: the script looked at, or the first one found; the arrows go from script to script, and the next stop is its + or ×
  const keys = (e) => { const by = { ArrowDown: 1, ArrowUp: -1 }[e.key]; if (!by || !list.current?.contains(e.target)) return; e.preventDefault(); const all = [...list.current.querySelectorAll('[role=radio]')]; const i = all.findIndex(x => x.closest('li') === e.target.closest('li')); const to = all[i + by]; if (to) { setStop(to.dataset.writes); to.focus(); } };
  const [stop, setStop] = useState(null); const stopAt = stop || usualSet(at);
  const [low, setLow] = useState(false); const look = () => { const x = list.current; if (x) setLow(x.scrollTop + x.clientHeight > x.scrollHeight - 24); };
  // the chosen script is in sight when one comes to the list
  useEffect(() => { const box = list.current; const row = box?.querySelector(`[data-row="${at}"]`); if (row && (row.offsetTop > box.scrollTop + box.clientHeight - 60 || row.offsetTop < box.scrollTop)) box.scrollTop = row.offsetTop - box.clientHeight / 2; }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const grid = 'max-lg:sm:grid max-lg:sm:grid-cols-2 max-lg:md:grid-cols-3 max-lg:gap-x-3 space-y-px max-lg:sm:space-y-0'; const head = 'px-2.5 pt-4 pb-1.5 text-note font-medium text-quiet';
  const row = (id, plain = false) => <Row key={id} id={id} set={usualSet(id)} name={shortName(id)} letter={letters[id]} state={state(id)} several={several} plain={plain} stop={stopAt === usualSet(id)} act={act} />;
  return (
    <div className="h-full flex flex-col bg-paper">
      <label className="shrink-0 mx-3 mb-1 max-lg:mt-4 max-lg:mx-4 max-lg:sm:mx-8 max-lg:sm:mt-5 flex items-center gap-2 h-10 max-lg:h-11 px-3 rounded-lg border border-edge bg-paper focus-within:border-ink"><Search size={15} aria-hidden="true" className="shrink-0 text-quiet" /><input type="search" value={words} onChange={e => setWords(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { const first = findScripts(words)[0]; if (first) { onTake(first.id, first.set); setWords(''); } } }} aria-label={t('Find a script')} placeholder={t('Find among {n} scripts', { n: COUNT })} className="min-w-0 flex-1 bg-transparent text-sm text-ink focus:outline-none" /></label>
      <div ref={list} role="radiogroup" aria-label={t('Script')} onKeyDown={keys} onScroll={look} className="relative flex-1 min-h-0 overflow-y-auto quiet-scrollbar pl-3 pr-1 max-lg:px-4 max-lg:sm:px-8 pb-1">
        {late.trim() ? <ul role="none" className={cn(grid, 'pt-3')}>{found.map((x, i) => <Row key={x.set} stop={stop && found.some(y => y.set === stop) ? stop === x.set : !i} {...x} letter={letters[x.id]} state={x.of && state(x.id) !== 'off' ? 'off' : state(x.id)} several={several} act={act} />)}{!found.length && <li role="status" className="px-2.5 py-2 text-sm text-quiet">{t('No script or language has this name.')}</li>}</ul> : (
          <>
            {GROUPS.map(([name, ids]) => <section key={name} aria-label={t(name)}><h3 className={cn(head, name === GROUPS[0][0] && 'pt-3')}>{t(name)}</h3><ul role="none" className={grid}>{ids.map(id => row(id))}</ul></section>)}
            <section aria-label={t('All other scripts')}><h3 className={head}>{t('All other scripts')}</h3><ul role="none" className={grid}>{OTHERS.map(id => row(id, true))}</ul></section>
          </>
        )}
      </div>
      {!low && !late.trim() && <button type="button" tabIndex={-1} aria-hidden="true" onClick={() => list.current?.scrollBy({ top: list.current.clientHeight - 60, behavior: 'smooth' })} className="shrink-0 h-7 flex items-center justify-center gap-1.5 border-t border-line text-fine text-quiet hover:text-ink"><ChevronDown size={14} /> {t('More scripts')}</button>}
      <button type="button" data-script="Zsym" aria-pressed={icons} onClick={onIcons} className={cn('shrink-0 flex items-center gap-3 h-11 px-5 max-lg:sm:px-10 border-t border-line text-row text-left', ring, 'focus-visible:ring-inset', icons ? 'bg-press text-onpress font-semibold' : 'text-ink hover:bg-wash')}><span className="w-10 flex justify-center"><Shapes size={20} strokeWidth={1.75} aria-hidden="true" /></span>{t('Icons, not letters')}</button>
    </div>
  );
};
export default ScriptColumn;
