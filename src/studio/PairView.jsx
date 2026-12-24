// One kerning pair, large, with the few things you do to it: step to the next pair, nudge, or let
// the Studio work it out (FontLab 9's Super Kerning).

import React, { useMemo } from 'react';
import { ChevronUp, ChevronDown, Wand2 } from 'lucide-react';
import { Button } from '../components/UIComponents';
import { cn } from '../utils/utils';
import { glyphPath, verticalFrame } from '../fontlab/labUtils';
import { inkBounds } from '../fontlab/engine/project';
import { IconBtn, Kbd } from './ui';
import NumberField from './NumberField';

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

const PairView = ({ project, pair, onValue, onAuto, onStep, at, total }) => {
  const frame = useMemo(() => verticalFrame(project), [project]);
  const btn = 'h-8 min-w-[2.6rem] px-2 rounded-md border border-gray-200 dark:border-gray-700 text-xs font-medium tabular-nums text-gray-700 dark:text-gray-200 hover:border-brand-400 hover:bg-brand-50 dark:hover:bg-gray-800';
  return (
    <div className="flex flex-col items-center gap-3 px-4 py-4 border-b border-gray-200 dark:border-gray-800 bg-gray-50/60 dark:bg-gray-900/40" role="group" aria-label="The pair">
      <div className="w-full flex items-center gap-2">
        <div className="flex flex-col"><IconBtn icon={ChevronUp} label="Previous pair" keys="↑" disabled={at <= 0} onClick={() => onStep(-1)} /><IconBtn icon={ChevronDown} label="Next pair" keys="↓" disabled={at >= total - 1} onClick={() => onStep(1)} /></div>
        <PairDrawing project={project} {...pair} frame={frame} className="flex-1 min-w-0 h-40 sm:h-52 text-gray-950 dark:text-white" />
        <span className="w-8 text-right text-[11px] tabular-nums text-gray-500 dark:text-gray-400">{at >= 0 ? `${(at + 1).toLocaleString()}/${total.toLocaleString()}` : 'new'}</span>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-1.5">
        {[-10, -1].map(d => <button key={d} type="button" onClick={() => onValue(pair.value + d)} className={btn}>{d}</button>)}
        <NumberField value={pair.value} onChange={onValue} ariaLabel="Kerning of the pair" className="shrink-0" inputClassName={cn('!mt-0 w-20 text-center !text-base !py-1 font-semibold', pair.value < 0 ? 'text-brand-700 dark:text-brand-300' : pair.value > 0 && 'text-amber-700 dark:text-amber-400')} />
        {[1, 10].map(d => <button key={d} type="button" onClick={() => onValue(pair.value + d)} className={btn}>+{d}</button>)}
        <Button size="sm" onClick={onAuto}><Wand2 size={14} /> Automatic <Kbd>;</Kbd></Button>
      </div>
    </div>
  );
};

export default PairView;
