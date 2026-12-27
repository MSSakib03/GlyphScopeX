// The letters of a sheet as a wall of tiles, after they were put into the font: to see at once which one went wrong, to change
// one for another drawing of it from the same sheet, and to open one that wants work.

import React, { useEffect, useMemo, useState } from 'react';
import { Check, PenTool, Repeat2 } from 'lucide-react';
import { cn } from '../utils/utils';
import { useT } from '../fontlab/i18n';
import { glyphPath, verticalFrame } from '../fontlab/labUtils';
import { nextTake, otherTakes } from '../fontlab/engine/sheetTakes';
import { glyphWord } from './glyphWords';
import { BigButton, TraceShell } from './traceUi';

const SheetWall = ({ project, apply, gids, onOpen = null, onLineUp = null, onClose }) => {
  useEffect(() => { const esc = (e) => { if (e.key !== 'Escape' || e.defaultPrevented) return; e.preventDefault(); e.stopPropagation(); onClose(); }; window.addEventListener('keydown', esc, true); return () => window.removeEventListener('keydown', esc, true); }, [onClose]);
  const t = useT(); const [good, setGood] = useState(() => new Set()); const frame = useMemo(() => verticalFrame(project), [project]); const list = gids.filter(i => project.glyphs[i] && !project.glyphs[i].removed); const many = list.filter(i => otherTakes(project.glyphs[i]).length).length; const h = frame.top - frame.bottom;
  const flip = (i) => setGood((s) => { const n = new Set(s); if (n.has(i)) n.delete(i); else n.add(i); return n; });
  return (
    <TraceShell name="wall" title={t('The letters from the sheet')} closeLabel={t('Close')} onClose={onClose} onEnter={onClose} footer={<><span role="status" className="w-full sm:w-auto sm:flex-1 text-xs text-gray-600 dark:text-gray-300">{t('{a} of {b} looked at', { a: good.size, b: list.length })}</span>{onLineUp && list.length > 2 && <BigButton variant="secondary" onClick={() => { onClose(); onLineUp(); }}>{t('Line them up')}</BigButton>}<BigButton onClick={onClose}>{t('Done')}</BigButton></>}>
      <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-3 sm:p-4 space-y-3">
        <p className="text-xs text-gray-600 dark:text-gray-300">{many ? t('Press a letter that has gone wrong to see its other drawing from the sheet ({n} have one). Tick the good ones.', { n: many }) : t('Tick the good ones; open one that wants work. A letter written twice on the sheet can be changed here for its other drawing.')}</p>
        <div className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-6 gap-2" data-sheet-wall>
          {list.map((i) => { const g = project.glyphs[i]; const word = glyphWord(project, g); const more = otherTakes(g).length; const on = good.has(i); const w = Math.max(g.advance, project.upm * 0.4) + project.upm * 0.1; return (
            <div key={i} className={cn('rounded-lg border overflow-hidden bg-white dark:bg-gray-950', on ? 'border-green-600' : 'border-gray-200 dark:border-gray-800')}>
              <button type="button" disabled={!more} onClick={() => apply(p => nextTake(p, i), `Another drawing of ${word}`)} aria-label={more ? `${word}: ${t('show its other drawing')}` : word} title={more ? t('Press for its other drawing') : undefined} className="relative block w-full enabled:hover:bg-brand-50 dark:enabled:hover:bg-gray-900"><svg viewBox={`${-project.upm * 0.05} ${-frame.top} ${w} ${h}`} className="block w-full h-24 text-gray-950 dark:text-gray-50" aria-hidden="true"><line x1={-9999} x2={9999} y1="0" y2="0" strokeWidth={project.upm / 150} className="stroke-sky-300 dark:stroke-sky-900" /><path d={glyphPath(project, i)} transform="scale(1 -1)" fill="currentColor" /></svg>{more > 0 && <span className="absolute right-1 top-1 inline-flex items-center gap-0.5 rounded-full bg-brand-600 text-white px-1.5 text-[11px]"><Repeat2 size={11} />{more + 1}</span>}</button>
              <div className="flex items-center border-t border-gray-100 dark:border-gray-800"><span className="flex-1 min-w-0 truncate px-2 text-sm text-gray-800 dark:text-gray-100">{word}</span>{onOpen && <button type="button" onClick={() => { onClose(); onOpen(i); }} aria-label={t('Open {n}', { n: word })} className="h-10 w-9 inline-flex items-center justify-center text-gray-500 dark:text-gray-400 hover:text-brand-700"><PenTool size={14} /></button>}<button type="button" aria-pressed={on} onClick={() => flip(i)} aria-label={t('{n} is good', { n: word })} className={cn('h-10 w-10 inline-flex items-center justify-center', on ? 'bg-green-600 text-white' : 'text-gray-500 dark:text-gray-400 hover:text-green-700')}><Check size={15} strokeWidth={on ? 3 : 2} /></button></div>
            </div>
          ); })}
        </div>
      </div>
    </TraceShell>
  );
};

export default SheetWall;
