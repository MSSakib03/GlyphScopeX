// A letter of a script, drawn from its outline: small and plain in a list, or large on its own lines with its points.
import React from 'react';
import { cn } from '../utils/utils';
import { partsOf } from './scriptLetters';

/** One letter that fills the room it is given. */
export const Letter = ({ of, className }) => {
  if (!of) return <span aria-hidden="true" className={className} />;
  const [a, b, c, d] = partsOf(of).box; return <svg aria-hidden="true" viewBox={`${a} ${b} ${c - a} ${d - b}`} className={className} fill="currentColor"><path d={of.d} /></svg>;
};

/** The letter as the canvas shows it: the lines of its own script, its room from side to side, its points and their handles. The whole of it is in sight. `narrow`: for the width of a phone;
 * `bare`: in a square cell, without lines. */
export const LetterStudy = ({ of, narrow = false, bare = false, className }) => {
  const H = bare ? 240 : 354; const W = bare ? 240 : narrow ? 480 : 600; const room = bare ? 56 : narrow ? 84 : 210; const aside = bare ? 0 : narrow ? 30 : 34; const top0 = bare ? 36 : 34; const foot = bare ? 36 : 24;
  const { steps, box: [left, top, right, low] } = partsOf(of); const lines = (!bare && of.lines) || []; const high = Math.min(top, ...lines.map(l => -l[1])); const deep = Math.max(low, ...lines.map(l => -l[1])); const a = bare ? left : Math.min(left, 0); const b = bare ? right : Math.max(right, of.w);
  const k = Math.min((H - top0 - foot) / (deep - high), (W - room) / (b - a)); const X = (v) => +(W / 2 + aside + (v - (a + b) / 2) * k).toFixed(1); const Y = (v) => +((H + top0 - foot) / 2 + (v - (high + deep) / 2) * k).toFixed(1);
  const arms = []; const handles = []; const points = []; let at = null;
  steps.forEach(([kind, ...v]) => {
    if (kind === 'Z') return; const end = v.slice(-2);
    if (kind === 'Q') { arms.push([at, [v[0], v[1]]], [[v[0], v[1]], end]); handles.push([v[0], v[1]]); }
    if (kind === 'C') { arms.push([at, [v[0], v[1]]], [[v[2], v[3]], end]); handles.push([v[0], v[1]], [v[2], v[3]]); }
    points.push(end); at = end;
  });
  return (
    <svg aria-hidden="true" viewBox={`0 0 ${W} ${H}`} className={cn('select-none', className)}>
      {lines.map(([name, y]) => <g key={name}><path d={`M0 ${Y(-y)}H${W}`} className="stroke-edge" shapeRendering="crispEdges" strokeDasharray={name === 'Baseline' ? undefined : '3 4'} /><text x="0" y={Y(-y) - 7} fontSize={narrow ? 15 : 11.5} className="fill-quiet">{name}</text></g>)}
      {!bare && <path d={`M${X(0)} 14V${H - 8}M${X(of.w)} 14V${H - 8}`} className="stroke-line" shapeRendering="crispEdges" />}
      <path d={of.d} transform={`translate(${X(0)} ${Y(0)}) scale(${k.toFixed(4)})`} className="fill-ink" />
      <path d={arms.filter(s => s[0]).map(([p, q]) => `M${X(p[0])} ${Y(p[1])}L${X(q[0])} ${Y(q[1])}`).join('')} className="stroke-mark" strokeOpacity=".5" strokeWidth=".8" fill="none" />
      {handles.map(([x, y], i) => <circle key={i} cx={X(x)} cy={Y(y)} r="2" strokeWidth=".9" className="fill-paper stroke-mark" />)}
      {points.map(([x, y], i) => <rect key={i} x={X(x) - 2.25} y={Y(y) - 2.25} width="4.5" height="4.5" className="fill-mark" />)}
    </svg>
  );
};
