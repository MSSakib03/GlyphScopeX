// Letters that can begin from one that is drawn (beginFrom.js), as small pictures: h, m, u, r from n; b, d, p, q from o; a letter
// of "Shapes like ব" from ব. A press puts the beginning into the letter and opens it, to be changed there.

import React, { useEffect, useMemo, useState } from 'react';
import { cn } from '../utils/utils';
import { contoursToPath, exactBounds } from '../fontlab/engine/outline';
import { hasDrawing } from '../fontlab/engine/drawn';
import { beginLetter, beginningOf } from '../fontlab/engine/beginFrom';
import { loadPathOps, pathOpsReady } from '../fontlab/engine/pathops';
import { parentOf } from './drawingOrder';

/** @param {{ chars: string[], onOpen: (gid: number) => void, most?: number }} props  chars: the letters to look at; only undrawn ones that have something to begin from are shown */
const BeginLetters = ({ project, apply, chars, onOpen, most = 12, className }) => {
  const [ready, setReady] = useState(pathOpsReady); useEffect(() => { let on = true; if (!ready) loadPathOps().then(() => on && setReady(true)).catch(() => { /* the ones that need cutting are left out */ }); return () => { on = false; }; }, [ready]);
  const key = chars.join('');
  const list = useMemo(() => [...key].flatMap((ch) => { const gid = project.glyphs.findIndex(g => !g.removed && g.unicodes.includes(ch.codePointAt(0))); if (gid < 1 || hasDrawing(project, project.glyphs[gid])) return []; const b = beginningOf(project, ch, { parent: parentOf(ch) }); return b ? [{ ch, gid, b }] : []; }).slice(0, most), [key, project, most, ready]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!list.length) return null;
  const begin = ({ ch, gid, b }) => { if (apply(p => beginLetter(p, ch, { parent: parentOf(ch) }).project, `Began ${ch} from ${b.from}`) !== false) onOpen(gid); };
  return (
    <div className={className} data-begin>
      <p className="text-xs text-gray-600 dark:text-gray-300">Begin from what you drew: press one, then change it into the letter.</p>
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        {list.map((x) => { const box = exactBounds(x.b.contours); const pad = project.upm * 0.06; const h = Math.max(box.yMax, project.upm * 0.5) - Math.min(box.yMin, 0); const w = Math.max(box.xMax - box.xMin, h * 0.5); const cx = (box.xMin + box.xMax) / 2; return (
          <button key={x.gid} type="button" onClick={() => begin(x)} title={`${x.ch}: ${x.b.how}`} aria-label={`Begin ${x.ch} from ${x.b.from}: ${x.b.how}`} className={cn('w-[4.5rem] rounded-lg border border-dashed border-brand-300 dark:border-brand-800 hover:border-brand-500 hover:bg-brand-50 dark:hover:bg-gray-800 p-1 text-center')}>
            <svg viewBox={`${cx - w / 2 - pad} ${-Math.max(box.yMax, project.upm * 0.5) - pad} ${w + 2 * pad} ${h + 2 * pad}`} className="w-full h-11 text-gray-500 dark:text-gray-400" aria-hidden="true"><path d={contoursToPath(x.b.contours, 0)} transform="scale(1,-1)" fill="currentColor" /></svg>
            <span className="block text-[11px] text-gray-800 dark:text-gray-100"><span className="font-semibold">{x.ch}</span> <span className="text-gray-500 dark:text-gray-400">from {x.b.from}</span></span>
          </button>
        ); })}
      </div>
    </div>
  );
};

export default BeginLetters;
