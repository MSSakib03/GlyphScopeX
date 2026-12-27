// A kerning group as one picture (S18): its letters drawn over each other, lined up at the side they share, so that the
// one that does not belong sticks out; and that one named, to be taken out of the group.

import React, { useMemo } from 'react';
import { X } from 'lucide-react';
import { glyphPath } from '../fontlab/labUtils';
import { misfitsOf } from './kernPairs';

const GroupPile = ({ project, gids, edge, frame, nameOf, onTakeOut }) => {
  const odd = useMemo(() => misfitsOf(project, gids, edge, frame), [project, gids, edge, frame]); const bad = new Set(odd.map(x => x.gid));
  const wide = Math.max(...gids.map(g => project.glyphs[g].advance), project.upm * 0.3); const pad = project.upm * 0.05; const h = frame.top - frame.bottom;
  const at = (gid) => (edge === 'right' ? wide - project.glyphs[gid].advance : 0); const line = edge === 'right' ? wide : 0; const some = gids.slice(0, 24);
  return (
    <div className="mt-1 flex items-start gap-2">
      <svg viewBox={`${-pad} ${-frame.top} ${wide + 2 * pad} ${h}`} className="w-20 h-20 shrink-0 rounded border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950" preserveAspectRatio="xMidYMid meet" role="img" aria-label="The letters of the group over each other">
        {some.filter(g => !bad.has(g)).map(g => <path key={g} d={glyphPath(project, g)} transform={`translate(${at(g)} 0) scale(1,-1)`} className="fill-gray-900 dark:fill-gray-100" fillOpacity={Math.max(0.12, 0.7 / some.length)} />)}
        {some.filter(g => bad.has(g)).map(g => <path key={g} d={glyphPath(project, g)} transform={`translate(${at(g)} 0) scale(1,-1)`} className="fill-amber-500/40 stroke-amber-600" strokeWidth={h / 100} />)}
        <line x1={line} x2={line} y1={-frame.top} y2={-frame.bottom} strokeWidth={h / 70} className="stroke-brand-600" />
      </svg>
      {odd.length > 0 && <div className="min-w-0 text-[11px] text-amber-800 dark:text-amber-300">{odd.length === 1 ? 'One letter has' : `${odd.length} letters have`} another side than the rest:
        <div className="mt-1 flex flex-wrap gap-1">{odd.slice(0, 8).map(({ gid, by }) => <button key={gid} type="button" title={`Its edge runs ${by} units off the others on average. Click to take it out of the group`} aria-label={`Take ${nameOf(gid)} out of the group`} onClick={() => onTakeOut(gid)} className="inline-flex items-center gap-1 h-6 max-md:h-10 [@media(pointer:coarse)]:h-10 px-2 rounded-full border border-amber-400 hover:bg-amber-100 dark:hover:bg-amber-950/60">{nameOf(gid)} <X size={11} /></button>)}</div></div>}
    </div>
  );
};

export default GroupPile;
