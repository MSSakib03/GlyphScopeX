// Three glyphs in a row on the Kerning page: the room two letters need when a sign stands between them, on top of the
// kerning of their pairs. Large with its gaps to drag, as a pair is, and the list of those there are.

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Trash2 } from 'lucide-react';
import { cn } from '../utils/utils';
import { glyphPath } from '../fontlab/labUtils';
import { inkBounds } from '../fontlab/engine/project';
import { IconBtn, Kbd } from './ui';
import NumberField from './NumberField';
import { typingIn } from './commands';
import { draggedValue, show } from './kernPairs';
import { layoutThree } from './kernThree';
import { unitsInPixel } from './whites';

const signed = (v) => (v > 0 ? `+${v}` : `${v}`.replace('-', '−'));

/** The three drawn; with `onDown` each gap can be dragged. */
export const ThreeDrawing = ({ project, lay, frame, className, svgRef = null, children = null, ...rest }) => {
  const ink = lay.items.map(it => ({ b: inkBounds(project, it.gid), x: it.x })).filter(i => i.b); const pad = project.upm * 0.05; const x0 = Math.min(0, ...ink.map(i => i.x + i.b.xMin)) - pad; const x1 = Math.max(lay.width, project.upm * 0.4, ...ink.map(i => i.x + i.b.xMax)) + pad;
  return (
    <svg ref={svgRef} viewBox={`${x0} ${-frame.top} ${x1 - x0} ${frame.top - frame.bottom}`} className={className} preserveAspectRatio="xMidYMid meet" {...rest}>
      {lay.items.map((it, i) => <path key={i} d={glyphPath(project, it.gid)} transform={`translate(${it.x} ${-it.y}) scale(1,-1)`} fill="currentColor" />)}
      {children}
    </svg>
  );
};

/**
 * @param {[number, number, number]} gids
 * @param {(value: [number, number], held?: object) => void} onValue  the room before and after the middle glyph
 * @param {string|null} from  the wider key the value comes from, in words
 */
const ContextKern = ({ project, gids, frame, onValue, onStep, onRemove = null, at, total, from = null, only = false, onOnly, nameOf, boxRef = null }) => {
  const [held, setHeld] = useState(null); // { gap, value, x0, scale, sign, start } while a gap is dragged
  const [picked, setPicked] = useState(0); const svg = useRef(null);
  const still = useMemo(() => layoutThree(project, gids), [project, gids]); const lay = held ? layoutThree(project, gids, held.value) : still;
  const on = Math.min(picked, still.gaps.length - 1); const [l, m, r] = gids.map(nameOf); const nameGap = (k) => (still.mark ? `${l} ${r}, with ${m} between` : k ? `${m} ${r} after ${l}` : `${l} ${m} before ${r}`);
  const put = (k, v, opts) => onValue(still.value.map((x, i) => (i === k ? v : x)), opts);
  const down = (e, gap) => { if (e.button) return; e.preventDefault(); e.currentTarget.setPointerCapture?.(e.pointerId); e.currentTarget.focus?.(); setPicked(gap.at); setHeld({ gap: gap.at, value: still.value, start: gap.value, x0: e.clientX, scale: unitsInPixel(svg.current) }); };
  const move = (e) => { if (!held) return; const v = draggedValue(held.start, (e.clientX - held.x0) * held.scale, e.shiftKey); if (v !== held.value[held.gap]) setHeld({ ...held, value: still.value.map((x, i) => (i === held.gap ? v : x)) }); };
  const up = () => { if (!held) return; const { value } = held; setHeld(null); if (value.some((v, i) => v !== still.value[i])) onValue(value); };
  useEffect(() => {
    const onKey = (e) => {
      if (typingIn(e) || e.target?.type === 'range' || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('[role="dialog"][aria-modal="true"]')) return;
      const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; const go = { ArrowUp: -1, ArrowDown: 1 }[e.key]; if (!d && !go) return;
      e.preventDefault(); if (go) onStep(go); else put(on, still.value[on] + d * (e.shiftKey ? 10 : 1), { merge: true });
    };
    window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey);
  });
  const h = frame.top - frame.bottom; const unit = h / 100; const tall = 'max-md:h-10 [@media(pointer:coarse)]:h-10';
  return (
    <div ref={boxRef} tabIndex={-1} className="flex flex-col items-center gap-2.5 px-4 py-3 border-b border-gray-200 dark:border-gray-800 bg-gray-50/60 dark:bg-gray-900/40 outline-none" role="group" aria-label="The three glyphs">
      <div className="w-full flex items-center gap-2">
        <div className="flex flex-col"><IconBtn icon={ChevronUp} label="Previous three" keys="↑" disabled={at <= 0} onClick={() => onStep(-1)} className="max-md:w-10 [@media(pointer:coarse)]:w-10 max-md:h-10 [@media(pointer:coarse)]:h-10" /><IconBtn icon={ChevronDown} label="Next three" keys="↓" disabled={at >= total - 1} onClick={() => onStep(1)} className="max-md:w-10 [@media(pointer:coarse)]:w-10 max-md:h-10 [@media(pointer:coarse)]:h-10" /></div>
        <ThreeDrawing svgRef={svg} project={project} lay={lay} frame={frame} role="group" aria-label="The three glyphs: drag a gap, or use the arrow keys on it" className="touch-none select-none flex-1 min-w-0 h-40 sm:h-52 text-gray-950 dark:text-white">
          {lay.gaps.map((gap) => {
            const lit = gap.at === on; const reach = Math.max(project.upm * 0.07, Math.abs(gap.value + gap.pair) / 2 + project.upm * 0.03);
            return (
              <g key={gap.at} role="slider" tabIndex={0} aria-label={`Room ${nameGap(gap.at)}`} aria-valuenow={gap.value} aria-valuemin={-32768} aria-valuemax={32767} aria-orientation="horizontal" data-gap={gap.at}
                onPointerDown={e => down(e, gap)} onPointerMove={move} onPointerUp={up} onPointerCancel={() => setHeld(null)} onFocus={() => setPicked(gap.at)} className="cursor-ew-resize outline-none group">
                <rect x={gap.x - reach} y={-frame.top} width={2 * reach} height={h} className={cn(lit ? 'fill-brand-500/15' : 'fill-transparent group-hover:fill-brand-500/10')} />
                <line x1={gap.x} x2={gap.x} y1={-frame.top + unit * 4} y2={-frame.bottom - unit * 16} strokeWidth={unit * (lit ? 0.9 : 0.5)} strokeDasharray={`${unit * 2} ${unit * 2}`} className={cn(lit ? 'stroke-brand-600' : 'stroke-gray-400/70')} />
                <text x={gap.x} y={-frame.bottom - unit * 4} textAnchor="middle" fontSize={unit * 9} className={cn('font-sans tabular-nums', lit ? 'fill-brand-700 dark:fill-brand-300 font-semibold' : 'fill-gray-500 dark:fill-gray-400')}>{signed(gap.value)}</text>
              </g>
            );
          })}
        </ThreeDrawing>
        <span className="w-8 text-right text-[11px] tabular-nums text-gray-500 dark:text-gray-400">{at >= 0 ? `${at + 1}/${total}` : 'new'}</span>
      </div>
      <div className="flex flex-wrap items-end justify-center gap-x-4 gap-y-2">
        {(still.rtl ? [...still.gaps].reverse() : still.gaps).map(gap => ( // (as they stand in the drawing)
          <div key={gap.at} className="text-center" onFocus={() => setPicked(gap.at)}>
            <span className="block mb-0.5 text-[11px] text-gray-600 dark:text-gray-300">{still.mark ? `Between ${l} and ${r}` : gap.at ? `After ${m}` : `Before ${m}`}{gap.pair !== 0 && <span className="text-gray-500 dark:text-gray-400"> (pair {signed(gap.pair)})</span>}</span>
            <NumberField value={gap.value} onChange={v => put(gap.at, v)} ariaLabel={`Room ${nameGap(gap.at)}`} className="justify-center" inputClassName={cn('!mt-0 w-20 text-center !text-base !py-1 font-semibold', tall, gap.value < 0 ? 'text-brand-700 dark:text-brand-300' : gap.value > 0 && 'text-amber-700 dark:text-amber-400')} />
          </div>
        ))}
        {onRemove && <IconBtn icon={Trash2} label="Remove this room" onClick={onRemove} className="max-md:w-10 [@media(pointer:coarse)]:w-10 max-md:h-10 [@media(pointer:coarse)]:h-10" />}
      </div>
      {from && <label className="flex items-center gap-1.5 text-[11px] text-gray-600 dark:text-gray-300"><input type="checkbox" checked={only} onChange={e => onOnly(e.target.checked)} className="rounded text-brand-600 accent-brand-600" /> Only these three glyphs: an exception to {from}</label>}
      <p className="text-[11px] text-gray-500 dark:text-gray-400 text-center">This comes on top of the kerning of the pairs, only where the three stand together.<span className="for-keys"> <Kbd>←</Kbd> <Kbd>→</Kbd> 1 unit (<Kbd>Shift</Kbd>: 10){!still.mark && <>, <Kbd>Tab</Kbd> the other gap</>}.</span></p>
    </div>
  );
};

/** The list of rooms: each small, by its names, with its two values. */
export const ThreeList = ({ project, rows, picked, frame, idOf, threeOf, charOf, onPick, onRemove }) => (
  <table className="w-full text-sm">
    <thead className="sticky top-0 bg-white dark:bg-gray-950 text-[11px] text-gray-500 dark:text-gray-400 text-left"><tr><th className="px-3 py-1.5 font-medium w-28">Three</th><th className="px-3 py-1.5 font-medium">Glyphs</th><th className="px-2 py-1.5 font-medium text-right">Before</th><th className="px-2 py-1.5 font-medium text-right">After</th><th className="w-12" /></tr></thead>
    <tbody>
      {rows.map((row) => {
        const gids = threeOf(project, row, idOf); const names = [row.left, row.between, row.right]; const words = names.map(n => (n.startsWith('@') ? show(n) : charOf(n) || n)).join(' ');
        return (
          <tr key={row.key} onClick={() => gids && onPick(row, gids)} aria-selected={picked === row.key} className={cn('h-11 border-t border-gray-100 dark:border-gray-800', gids && 'cursor-pointer', picked === row.key ? 'bg-brand-50 dark:bg-brand-950/50' : 'hover:bg-gray-50 dark:hover:bg-gray-900')}>
            <td className="px-3 py-0.5">{gids && <button type="button" aria-pressed={picked === row.key} aria-label={`Show ${words} large`} className="block rounded"><ThreeDrawing project={project} lay={layoutThree(project, gids)} frame={frame} aria-hidden="true" className="h-9 w-24 text-gray-900 dark:text-gray-100" /></button>}</td>
            <td className="px-3 py-1 truncate max-w-[9rem] text-gray-800 dark:text-gray-200">{words}</td>
            {row.value.map((v, i) => <td key={i} className="px-2 py-1 text-right tabular-nums text-gray-800 dark:text-gray-200">{signed(v)}</td>)}
            <td className="px-1 py-1 text-right"><button type="button" title="Remove this room" aria-label={`Remove the room of ${words}`} onClick={(e) => { e.stopPropagation(); onRemove(row.key); }} className="p-1.5 max-md:p-[13px] [@media(pointer:coarse)]:p-[13px] rounded text-gray-500 dark:text-gray-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"><Trash2 size={14} /></button></td>
          </tr>
        );
      })}
    </tbody>
  </table>
);

export default ContextKern;
