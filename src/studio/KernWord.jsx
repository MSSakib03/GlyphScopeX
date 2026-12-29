// A word set in the font's outlines with every gap a handle: drag a gap to kern its pair and see the
// word change under the pointer; with a gap in focus the arrow keys move it by 1 unit (Shift: 10),
// Tab goes to the next gap. A drag is one step for Undo.

import React, { useMemo, useRef, useState } from 'react';
import { cn } from '../utils/utils';
import { glyphPath } from '../fontlab/labUtils';
import { inkBounds } from '../fontlab/engine/project';
import { draggedValue, gapOfLetter, layoutWord } from './kernPairs';
import { wordOf } from './glyphWords';
import { unitsInPixel } from './whites';

/**
 * @param {number[]} gids  the word, in reading order
 * @param {[number, number]|null} picked  the pair shown as chosen
 * @param {(left: number, right: number, value: number, opts?: { merge: true }) => void} onKern  keep a pair's new value; `merge`: by an arrow key, which held down is one step for Undo
 * @param {(left: number, right: number) => void} onPick
 */
const KernWord = ({ project, gids, frame, picked = null, onKern, onPick, className }) => {
  const [held, setHeld] = useState(null); // { at, value, from, x0, scale, sign, gap } while a gap, or a letter beside it, is dragged
  const svg = useRef(null);
  const lay = useMemo(() => layoutWord(project, gids, held && { at: held.at, value: held.value }), [project, gids, held]);
  const pad = project.upm * 0.06; const h = frame.top - frame.bottom; const unit = h / 100;
  const first = gids.length ? inkBounds(project, lay.items.reduce((a, b) => (a.x <= b.x ? a : b)).gid) : null;
  const x0 = Math.min(0, first?.xMin ?? 0) - pad; const width = Math.max(lay.width, project.upm * 0.4) - x0 + pad;
  const scaleNow = () => unitsInPixel(svg.current);
  const down = (e, gap) => { if (e.button) return; e.preventDefault(); e.currentTarget.setPointerCapture?.(e.pointerId); e.currentTarget.focus?.(); onPick?.(gap.left, gap.right); setHeld({ at: gap.at, value: gap.value, from: gap.value, x0: e.clientX, scale: scaleNow(), sign: 1, gap }); };
  // a drag begun on a letter moves that letter: it changes the gap beside it, so that the letter follows the pointer
  const downLetter = (e, i) => { const hit = gapOfLetter(lay, i); if (e.button || !hit) return; e.preventDefault(); e.currentTarget.setPointerCapture?.(e.pointerId); onPick?.(hit.gap.left, hit.gap.right); setHeld({ at: hit.gap.at, value: hit.gap.value, from: hit.gap.value, x0: e.clientX, scale: scaleNow(), sign: hit.sign, gap: hit.gap }); };
  const move = (e) => { if (!held) return; const v = draggedValue(held.from, (e.clientX - held.x0) * held.scale * held.sign, e.shiftKey); if (v !== held.value) setHeld({ ...held, value: v }); };
  const up = (gap = held?.gap) => { if (!held) return; const { value, from } = held; setHeld(null); if (value !== from) onKern(gap.left, gap.right, value); };
  const key = (e, gap) => {
    const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (!d || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault(); e.stopPropagation(); onPick?.(gap.left, gap.right); onKern(gap.left, gap.right, gap.value + d * (e.shiftKey ? 10 : 1), { merge: true });
  };
  if (gids.length < 2) return null;
  return (
    <svg ref={svg} viewBox={`${x0} ${-frame.top} ${width} ${h}`} className={cn('touch-none select-none', className)} preserveAspectRatio="xMidYMid meet" role="group" aria-label="The word: drag a gap or a letter, or use the arrow keys on a gap">
      {lay.items.map((it, i) => <path key={i} data-letter={i} d={glyphPath(project, it.gid)} transform={`translate(${it.x} 0) scale(1,-1)`} fill="currentColor" className="cursor-ew-resize"
        onPointerDown={e => downLetter(e, i)} onPointerMove={move} onPointerUp={() => up()} onPointerCancel={() => setHeld(null)} />)}
      {lay.gaps.map((gap) => {
        const on = held?.at === gap.at || (picked && picked[0] === gap.left && picked[1] === gap.right); const name = `${wordOf(project, gap.left)} ${wordOf(project, gap.right)}`;
        const reach = Math.max(project.upm * 0.07, Math.abs(gap.value) / 2 + project.upm * 0.03);
        return (
          <g key={gap.at} role="slider" tabIndex={0} aria-label={`Kerning ${name}`} aria-valuenow={gap.value} aria-valuemin={-32768} aria-valuemax={32767} aria-orientation="horizontal" data-gap={gap.at}
            onPointerDown={e => down(e, gap)} onPointerMove={move} onPointerUp={() => up(gap)} onPointerCancel={() => setHeld(null)} onKeyDown={e => key(e, gap)} onFocus={() => onPick?.(gap.left, gap.right)}
            className="cursor-ew-resize outline-none group">
            <rect x={gap.x - reach} y={-frame.top} width={2 * reach} height={h} className={cn(on ? 'fill-brand-500/15' : 'fill-transparent group-hover:fill-brand-500/10 group-focus-visible:fill-brand-500/15')} />
            <line x1={gap.x} x2={gap.x} y1={-frame.top + unit * 4} y2={-frame.bottom - unit * 16} strokeWidth={unit * (on ? 0.9 : 0.5)} strokeDasharray={`${unit * 2} ${unit * 2}`} className={cn(on ? 'stroke-brand-600' : 'stroke-gray-400/70')} />
            {(on || gap.value !== 0) && <text x={gap.x} y={-frame.bottom - unit * 4} textAnchor="middle" fontSize={unit * 9} className={cn('font-sans tabular-nums', on ? 'fill-brand-700 dark:fill-brand-300 font-semibold' : 'fill-gray-500 dark:fill-gray-400')}>{gap.value > 0 ? `+${gap.value}` : gap.value}</text>}
          </g>
        );
      })}
    </svg>
  );
};

export default KernWord;
