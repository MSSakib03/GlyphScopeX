// The whites of a line as bubbles between its letters: one that stands out has another colour and a number, and each can be
// dragged wider or narrower (or changed with the arrow keys).

import React, { useMemo, useRef, useState } from 'react';
import { cn } from '../utils/utils';
import { glyphPath, verticalFrame } from '../fontlab/labUtils';
import { glyphWord } from './glyphWords';
import { unitsInPixel, whitesOfLine, widenWhite } from './whites';

const WhiteBubbles = ({ project, apply, line, onSay }) => {
  const svg = useRef(null); const hold = useRef(null); const [drag, setDrag] = useState(null); // { i, d }
  const start = useMemo(() => whitesOfLine(project, line), [project, line]);
  const trial = useMemo(() => (drag?.d && start.whites[drag.i] ? whitesOfLine(widenWhite(project, start.whites[drag.i], drag.d), line) : start), [project, start, drag, line]);
  const frame = useMemo(() => verticalFrame(project), [project]); const upm = project.upm;
  if (start.why) return <p className="text-xs text-gray-600 dark:text-gray-300">{start.why}</p>;
  if (!start.whites.length) return <p className="text-xs text-gray-600 dark:text-gray-300">Draw two letters of this line first.</p>;
  const name = (g) => glyphWord(project, project.glyphs[g]); const pad = upm * 0.05; const low = frame.bottom - upm * 0.2; const width = start.width + pad * 2 + upm * 0.3; const h = frame.top - low;
  const take = (i, d, held = undefined) => { const w = start.whites[i]; if (!d || !w || (!w.free.l && !w.free.r)) return; const who = [w.free.r && `${name(w.left)} on its right`, w.free.l && `${name(w.right)} on its left`].filter(Boolean).join(' and '); apply(p => widenWhite(p, w, d), `White between ${name(w.left)} and ${name(w.right)}`, held); onSay?.(`${d > 0 ? '+' : '−'}${Math.abs(d)} units: ${who}, everywhere these letters stand.`); };
  const down = (e, i) => { if (e.button) return; e.preventDefault(); e.currentTarget.setPointerCapture?.(e.pointerId); hold.current = { i, x: e.clientX, k: unitsInPixel(svg.current) }; setDrag({ i, d: 0 }); };
  const move = (e) => { const s = hold.current; if (s) setDrag({ i: s.i, d: Math.round((e.clientX - s.x) * s.k) }); };
  const up = () => { const s = hold.current; hold.current = null; if (s && drag) take(s.i, drag.d); setDrag(null); };
  const key = (e, i) => { const n = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (!n || e.ctrlKey || e.metaKey || e.altKey) return; e.preventDefault(); e.stopPropagation(); take(i, n * (e.shiftKey ? 10 : 1), { merge: true }); /* (a key held down is one step for Undo) */ };
  return (
    <><div className="overflow-x-auto"><svg ref={svg} viewBox={`${-pad} ${-frame.top} ${width} ${h}`} className="block w-full select-none text-gray-950 dark:text-gray-50" style={{ minWidth: `${start.items.length * 56}px`, maxHeight: '15rem' }} preserveAspectRatio="xMinYMid meet" role="group" aria-label="The white between the letters">
      <Letters project={drag?.d ? widenWhite(project, start.whites[drag.i], drag.d) : project} items={trial.items} />
      {trial.whites.map((w, i) => { const far = Math.abs(w.by) > 18; const can = w.free.l || w.free.r; const mid = (w.x0 + w.x1) / 2; const wide = Math.max(upm * 0.1, w.x1 - w.x0); return (
        <g key={i} role="slider" tabIndex={can ? 0 : -1} aria-disabled={!can} aria-label={`White between ${name(w.left)} and ${name(w.right)}`} aria-valuenow={w.by} aria-valuemin={-100} aria-valuemax={300} aria-valuetext={w.by ? `${Math.abs(w.by)}% ${w.by > 0 ? 'more' : 'less'} than usual` : 'the usual white'} data-white={i}
          onPointerDown={can ? e => down(e, i) : undefined} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { hold.current = null; setDrag(null); }} onKeyDown={can ? e => key(e, i) : undefined} className={cn('outline-none touch-none', can ? 'cursor-ew-resize' : 'opacity-50')}>
          <rect x={mid - wide / 2 - upm * 0.02} y={-frame.top} width={wide + upm * 0.04} height={h} fill="transparent" />
          <path d={`M${w.rows.map(q => `${q.a} ${-q.y}`).join('L')}L${w.rows.slice().reverse().map(q => `${q.b} ${-q.y}`).join('L')}Z`} strokeWidth={upm / 150} strokeLinejoin="round" className={far ? 'fill-amber-400/50 stroke-amber-600' : 'fill-brand-500/25 stroke-brand-500'} />
          <text x={mid} y={-frame.bottom + upm * 0.13} textAnchor="middle" fontSize={upm * 0.11} className={far ? 'fill-amber-700 dark:fill-amber-300 font-semibold' : 'fill-gray-500 dark:fill-gray-400'}>{w.by > 0 ? '+' : ''}{w.by}</text>
        </g>
      ); })}
    </svg></div>
    {start.whites.some(w => !w.free.l && !w.free.r) && <p className="text-[11px] text-gray-500 dark:text-gray-400">A pale bubble is one that cannot be dragged: a headline runs through it, or both sides follow other letters. There the white is changed in the drawing.</p>}</>
  );
};
/** The letters of the line, as they would stand with the white that is being dragged. */
const Letters = ({ project, items }) => items.map((q, k) => <path key={k} d={glyphPath(project, q.gid)} transform={`translate(${q.x} 0) scale(1,-1)`} fill="currentColor" />);

export default WhiteBubbles;
