// One kerning pair, large, with the few things you do to it: drag its gap, step to the next pair,
// nudge, or let the Studio work it out. With a word typed the pair is shown in it, and every gap of
// the word can be dragged.

import React, { useMemo } from 'react';
import { ChevronUp, ChevronDown, Wand2 } from 'lucide-react';
import { Button } from '../components/UIComponents';
import { cn } from '../utils/utils';
import { glyphPath, verticalFrame } from '../fontlab/labUtils';
import { inkBounds } from '../fontlab/engine/project';
import { IconBtn, Kbd } from './ui';
import NumberField from './NumberField';
import KernWord from './KernWord';
import { fieldCls } from './styles';

/** The pair drawn from the project's outlines; `rtl` puts the first glyph on the right. */
export const PairDrawing = ({ project, left, right, value, rtl = false, frame, className }) => {
  const a = rtl ? right : left; const b = rtl ? left : right;
  const at = project.glyphs[a].advance + value;
  // ink that reaches out of the widths (a mark, an overhang) is shown too
  const A = inkBounds(project, a); const B = inkBounds(project, b); const pad = project.upm * 0.04;
  const x0 = Math.min(0, A?.xMin ?? 0, at + (B?.xMin ?? 0)); const x1 = Math.max(at + project.glyphs[b].advance, project.upm * 0.4, A?.xMax ?? 0, at + (B?.xMax ?? 0));
  return (
    <svg viewBox={`${x0 - pad} ${-frame.top} ${x1 - x0 + 2 * pad} ${frame.top - frame.bottom}`} className={className} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
      <path d={glyphPath(project, a)} transform="scale(1,-1)" fill="currentColor" /><path d={glyphPath(project, b)} transform={`translate(${at} 0) scale(1,-1)`} fill="currentColor" />
    </svg>
  );
};

/**
 * `gids`: the glyphs drawn large (the pair, or the word typed with the pair in it); `from`: the class pair
 * the value comes from, when it does; `only`: the next change is kept for these two glyphs alone.
 */
const PairView = ({ project, pair, gids = null, onValue, onAuto, onStep, at, total, word = '', onWord = null, onKernPair = null, onPickPair = null, from = null, only = false, onOnly = null, boxRef = null, words = [] }) => {
  const frame = useMemo(() => verticalFrame(project), [project]);
  const btn = 'h-8 max-md:h-10 [@media(pointer:coarse)]:h-10 min-w-[2.6rem] px-2 rounded-md border border-gray-200 dark:border-gray-700 text-xs font-medium tabular-nums text-gray-700 dark:text-gray-200 hover:border-brand-400 hover:bg-brand-50 dark:hover:bg-gray-800';
  const drawn = gids && gids.length > 1 ? gids : [pair.left, pair.right];
  return (
    <div ref={boxRef} tabIndex={-1} className="flex flex-col items-center gap-2.5 px-4 py-3 border-b border-gray-200 dark:border-gray-800 bg-gray-50/60 dark:bg-gray-900/40 outline-none" role="group" aria-label="The pair">
      <div className="w-full flex items-center gap-2">
        <div className="flex flex-col"><IconBtn icon={ChevronUp} label="Previous pair" keys="↑" disabled={at <= 0} onClick={() => onStep(-1)} className="max-md:w-10 [@media(pointer:coarse)]:w-10 max-md:h-10 [@media(pointer:coarse)]:h-10" /><IconBtn icon={ChevronDown} label="Next pair" keys="↓" disabled={at >= total - 1} onClick={() => onStep(1)} className="max-md:w-10 [@media(pointer:coarse)]:w-10 max-md:h-10 [@media(pointer:coarse)]:h-10" /></div>
        {onKernPair ? <KernWord project={project} gids={drawn} frame={frame} picked={[pair.left, pair.right]} onKern={onKernPair} onPick={onPickPair} className="flex-1 min-w-0 h-40 sm:h-52 text-gray-950 dark:text-white" />
          : <PairDrawing project={project} {...pair} frame={frame} className="flex-1 min-w-0 h-40 sm:h-52 text-gray-950 dark:text-white" />}
        <span className="w-8 text-right text-[11px] tabular-nums text-gray-500 dark:text-gray-400">{at >= 0 ? `${(at + 1).toLocaleString()}/${total.toLocaleString()}` : 'new'}</span>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-1.5">
        {[-10, -1].map(d => <button key={d} type="button" onClick={() => onValue(pair.value + d)} className={btn}>{d}</button>)}
        <NumberField value={pair.value} onChange={onValue} ariaLabel="Kerning of the pair" className="shrink-0" inputClassName={cn('!mt-0 w-20 text-center !text-base !py-1 max-md:h-10 [@media(pointer:coarse)]:h-10 font-semibold', pair.value < 0 ? 'text-brand-700 dark:text-brand-300' : pair.value > 0 && 'text-amber-700 dark:text-amber-400')} />
        {[1, 10].map(d => <button key={d} type="button" onClick={() => onValue(pair.value + d)} className={btn}>+{d}</button>)}
        <Button size="sm" onClick={onAuto} className="max-md:min-h-10 [@media(pointer:coarse)]:min-h-10"><Wand2 size={14} /> Automatic <Kbd>;</Kbd></Button>
        {onWord && <input value={word} onChange={e => onWord(e.target.value)} placeholder="In a word: Tomato" aria-label="A word to kern in" dir="auto" spellCheck={false} className={cn(fieldCls, '!w-40 max-md:h-10 [@media(pointer:coarse)]:h-10')} />}
      </div>
      {onWord && words.length > 0 && <div className="w-full flex items-center sm:justify-center gap-1.5 overflow-x-auto no-scrollbar" role="group" aria-label="Words with this pair">
        <span className="shrink-0 text-[11px] text-gray-500 dark:text-gray-400">In words</span>
        {words.map(w => <button key={w} type="button" aria-pressed={word === w} onClick={() => onWord(word === w ? '' : w)} className={cn('shrink-0 h-8 max-md:h-10 [@media(pointer:coarse)]:h-10 px-2.5 rounded-full border text-xs', word === w ? 'border-brand-600 bg-brand-600 text-onpress' : 'border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:border-brand-400')}>{w}</button>)}
      </div>}
      {from && onOnly && <label className="flex items-center gap-1.5 text-[11px] text-gray-600 dark:text-gray-300"><input type="checkbox" checked={only} onChange={e => onOnly(e.target.checked)} className="rounded text-brand-600 accent-brand-600" /> Only these two glyphs: an exception to {from}</label>}
      {onKernPair && <p className="text-[11px] text-gray-500 dark:text-gray-400 text-center"><span className="for-keys">Drag the gap, or use <Kbd>←</Kbd> <Kbd>→</Kbd> for 1 unit (<Kbd>Shift</Kbd>: 10). <Kbd>↑</Kbd> <Kbd>↓</Kbd> go to the next pair.</span></p>}
    </div>
  );
};

export default PairView;
