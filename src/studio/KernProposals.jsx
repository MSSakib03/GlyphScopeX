// Kerning that was measured from the shapes, shown before it is kept: each letter's pairs as one
// group with its largest change drawn as it is now and as it would be, to take or to leave. Every
// group taken is a step of its own for Undo.

import React, { useMemo } from 'react';
import { ArrowRight, Check, X } from 'lucide-react';
import { Button } from '../components/UIComponents';
import { cn, plural } from '../utils/utils';
import { PairDrawing } from './PairView';
import { groupProposals, worstProposals } from './kernPairs';

const signed = (v) => (v > 0 ? `+${v}` : `${v}`);

/**
 * @param {{ left, right, value, now, change }[]} list  what is still proposed
 * @param {'groups'|'worst'} mode
 * @param {(groups: object[]) => void} onAccept, onReject
 * @param {(item: object) => void} onShow  a pair pressed in a group
 */
const KernProposals = ({ project, frame, list, total, mode, onMode, onAccept, onReject, onClose, onShow, stale = false, note = '', charOf = () => null, rtlOf = () => false }) => {
  const groups = useMemo(() => (mode === 'worst' ? worstProposals(project, list, 20) : groupProposals(project, list)), [project, list, mode]);
  const name = (gid) => charOf(project.glyphs[gid].name) || project.glyphs[gid].name;
  const tab = (id, label) => <button type="button" aria-pressed={mode === id} onClick={() => onMode(id)} className={cn('h-8 max-md:h-10 [@media(pointer:coarse)]:h-10 px-2.5 rounded-full border text-xs font-medium', mode === id ? 'border-brand-600 bg-brand-600 text-onpress' : 'border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:border-brand-400')}>{label}</button>;
  return (
    <section aria-label="Proposed kerning" className="flex-1 min-h-0 flex flex-col max-lg:flex-none">
      <div className="flex flex-wrap items-center gap-2 px-3 py-2 border-b border-gray-200 dark:border-gray-800 bg-brand-50/60 dark:bg-brand-950/30">
        <span className="text-xs font-semibold text-gray-900 dark:text-white">Proposed kerning</span>
        <span className="text-xs text-gray-600 dark:text-gray-300 tabular-nums" role="status">{list.length ? `${plural(list.length, 'pair')} left of ${total.toLocaleString()}` : 'All looked at.'}</span>
        <div className="flex gap-1" role="group" aria-label="How to go through them">{tab('groups', 'By letter')}{tab('worst', 'The worst 20')}</div>
        <div className="flex-1" />
        {list.length > 0 && <Button size="sm" disabled={stale} onClick={() => onAccept(groupProposals(project, list))} className="max-md:min-h-10 [@media(pointer:coarse)]:min-h-10"><Check size={14} /> Take all</Button>}
        <Button size="sm" variant="ghost" onClick={onClose} className="max-md:min-h-10 [@media(pointer:coarse)]:min-h-10"><X size={14} /> {list.length ? 'Leave the rest' : 'Close'}</Button>
      </div>
      <p className="px-3 py-1.5 text-[11px] leading-snug text-gray-600 dark:text-gray-300 border-b border-gray-100 dark:border-gray-800" data-proposal-note>{note} This list is kept with the project until you have looked at every pair or close it.</p>
      {stale && <p className="px-3 py-1.5 text-xs text-amber-700 dark:text-amber-300">The letters changed since these were measured. Measure again before taking them.</p>}
      <ul className="flex-1 min-h-0 max-lg:max-h-[60vh] overflow-y-auto custom-scrollbar divide-y divide-gray-100 dark:divide-gray-800">
        {groups.map((g) => { const w = g.worst; return (
          <li key={g.key} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
            <div className="flex items-center gap-1.5 shrink-0" title="Now, and as proposed">
              <PairDrawing project={project} left={w.left} right={w.right} rtl={rtlOf(w.left, w.right)} value={w.now} frame={frame} className="h-12 w-20 text-gray-500 dark:text-gray-400" />
              <ArrowRight size={13} className="text-gray-400" aria-hidden="true" />
              <PairDrawing project={project} left={w.left} right={w.right} rtl={rtlOf(w.left, w.right)} value={w.value} frame={frame} className="h-12 w-20 text-gray-950 dark:text-white" />
            </div>
            <div className="min-w-0 flex-1 basis-40">
              <div className="text-xs font-medium text-gray-900 dark:text-gray-100">{g.items.length > 1 ? <>{plural(g.items.length, 'pair')} that begin with <span className="text-sm">{name(g.gid)}</span></> : <><span className="text-sm">{name(w.left)}{name(w.right)}</span> <span className="tabular-nums text-gray-600 dark:text-gray-300">{signed(w.now)} → {signed(w.value)}</span></>}</div>
              {g.items.length > 1 && <div className="flex flex-wrap gap-1 mt-1 max-h-12 overflow-hidden">{g.items.slice(0, 14).map(x => <button key={`${x.left}-${x.right}`} type="button" onClick={() => onShow?.(x)} title={`${project.glyphs[x.left].name} ${project.glyphs[x.right].name}: ${signed(x.now)} → ${signed(x.value)}. Click to see it in a text tab`} className="px-1.5 h-6 rounded bg-gray-100 dark:bg-gray-800 text-[11px] text-gray-700 dark:text-gray-200 tabular-nums hover:bg-brand-100 dark:hover:bg-brand-900">{name(x.left)}{name(x.right)} {signed(x.value)}</button>)}{g.items.length > 14 && <span className="text-[11px] text-gray-500 dark:text-gray-400">+{g.items.length - 14}</span>}</div>}
            </div>
            <div className="flex gap-1.5 shrink-0">
              <Button size="sm" disabled={stale} onClick={() => onAccept([g])} aria-label={`Take ${g.items.length > 1 ? `the pairs with ${name(g.gid)}` : `${name(w.left)}${name(w.right)}`}`} className="max-md:min-h-10 [@media(pointer:coarse)]:min-h-10"><Check size={14} /> Take</Button>
              <Button size="sm" variant="outline" onClick={() => onReject([g])} aria-label={`Leave ${g.items.length > 1 ? `the pairs with ${name(g.gid)}` : `${name(w.left)}${name(w.right)}`}`} className="max-md:min-h-10 [@media(pointer:coarse)]:min-h-10"><X size={14} /> Leave</Button>
            </div>
          </li>
        ); })}
        {!groups.length && <li className="p-8 text-center text-sm text-gray-500 dark:text-gray-400">Nothing left to look at. Each group you took is a step of its own for Undo.</li>}
      </ul>
    </section>
  );
};

export default KernProposals;
