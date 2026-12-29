// The room of a line, on the Line spacing page: the words that reach highest and lowest are set for real, drawn in the line
// as it is, with a meter of the room left (lineRoom.js). Measured when asked for, a few words at a time.

import React, { useEffect, useRef, useState } from 'react';
import { cn } from '../utils/utils';
import { Button } from '../components/UIComponents';
import { glyphPath, shownFont } from '../fontlab/labUtils';
import { shapeWords } from '../fontlab/engine/collisions';
import { lineOf, reachOf, roomSaid, withRoom, withoutCuts } from '../fontlab/engine/lineRoom';
import { inSlices } from './windowed';
import { collisionWords } from './collisionWords';
import { Card } from './pageBits';

const finger = 'max-md:min-h-10 [@media(pointer:coarse)]:min-h-10';
const Meter = ({ label, left, whole, bad: said = 'units too far' }) => { const share = Math.max(0, Math.min(1, left / Math.max(1, whole))); const bad = left < 0; return (
  <div className="min-w-0"><div className="flex justify-between gap-2 text-xs"><span className="text-gray-700 dark:text-gray-200">{label}</span><span className={cn('tabular-nums font-medium', bad ? 'text-red-700 dark:text-red-400' : 'text-gray-900 dark:text-gray-100')}>{bad ? `${-left} ${said}` : `${left} units left`}</span></div>
    <div className="mt-1 h-2 rounded-full bg-gray-200 dark:bg-gray-800 overflow-hidden" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={Math.round(whole)} aria-valuenow={Math.max(0, Math.round(left))}><div className={cn('h-full rounded-full', bad ? 'bg-red-600' : share < 0.06 ? 'bg-amber-500' : 'bg-emerald-600')} style={{ width: `${bad ? 100 : Math.max(3, share * 100)}%` }} /></div></div>
); };

/** `buffer`: the font as a file, made from this very project (else it is made here). */
const LineRoom = ({ project, apply, buffer = null, words: given = null, title = 'Is there room for every word?', text = 'The words of your scripts that stack highest and lowest are set with the font’s own rules, marks and conjuncts and all, and measured against the line.' }) => {
  const [state, setState] = useState(null); const run = useRef(0); useEffect(() => () => { run.current++; }, []); // { glyphs, far, count, share }
  const measure = async () => {
    const mine = ++run.current; const alive = () => run.current === mine; setState({ share: 0 });
    try {
      const [hb, font] = await Promise.all([import('../utils/hb').then(m => m.getHarfBuzz()), buffer || shownFont(project)]); if (!alive()) return;
      const has = given && new Set(project.glyphs.flatMap(g => (g.removed ? [] : g.unicodes))); const words = given ? given.filter(w => [...w].every(c => has.has(c.codePointAt(0)))) : collisionWords(project, { most: 6000 }).filter(w => w.from !== 'pairs').map(w => w.text); const chunks = []; for (let i = 0; i < words.length; i += 40) chunks.push(words.slice(i, i + 40));
      let far = { top: null, bottom: null }; const bounds = new Map();
      if (!await inSlices(chunks, (c) => { far = reachOf(project, shapeWords(hb, font, c), far, bounds); }, { alive, onProgress: share => alive() && setState(s => ({ ...s, share })) })) return;
      setState({ glyphs: project.glyphs, far, count: words.length, share: null });
    } catch (err) { console.error(err); if (alive()) setState({ share: null, error: err?.message || String(err) }); }
  };
  const busy = state && state.share !== null && state.share !== undefined; const far = state?.far?.top ? state.far : null; const stale = far && state.glyphs !== project.glyphs;
  const said = far && roomSaid(project, far); const line = lineOf(project); const upm = project.upm;
  const pad = upm * 0.1; const hi = Math.max(line.top, line.win[0], far?.top.y ?? 0) + pad; const lo = Math.min(line.bottom, line.win[1], far?.bottom.y ?? 0) - pad; const shown = far ? [far.top.word, ...(far.bottom.word === far.top.word ? [] : [far.bottom.word])] : [];
  const rows = shown.reduce((l, w) => [...l, { w, x: l.length ? l[l.length - 1].x + l[l.length - 1].w.advance + upm * 0.35 : 0 }], []); const wide = Math.max(upm * 1.5, (rows[rows.length - 1]?.x || 0) + (rows[rows.length - 1]?.w.advance || 0));
  return (
    <Card title={title} text={text}>
      <div className="flex flex-wrap items-center gap-2"><Button size="sm" onClick={measure} disabled={!!busy} className={finger}>{busy ? `Measuring… ${Math.round(state.share * 100)}%` : far ? 'Measure again' : 'Measure real words'}</Button>{far && <span className="text-xs text-gray-600 dark:text-gray-300 tabular-nums">{state.count.toLocaleString()} words looked at{stale ? ', before the last changes' : ''}</span>}{state?.error && <span role="alert" className="text-xs text-red-700 dark:text-red-400">It could not be measured: {state.error}</span>}</div>
      {state && !busy && !state.error && !far && <p className="text-xs text-gray-600 dark:text-gray-300">Draw a few letters first.</p>}
      {far && <>
        <svg viewBox={`${-pad} ${-hi} ${wide + 2 * pad} ${hi - lo}`} className="w-full h-44" role="img" aria-label={`Highest: ${far.top.word.text}. Lowest: ${far.bottom.word.text}`}>
          <rect x={-pad} y={-line.top} width={wide + 2 * pad} height={line.top - line.bottom} className="fill-emerald-500/10" />
          {[line.top, line.bottom].map(y => <line key={`l${y}`} x1={-pad} x2={wide + pad} y1={-y} y2={-y} strokeWidth={upm / 180} className="stroke-emerald-600" />)}
          {line.win.map(y => <line key={`w${y}`} x1={-pad} x2={wide + pad} y1={-y} y2={-y} strokeWidth={upm / 180} strokeDasharray={`${upm / 30} ${upm / 45}`} className="stroke-red-500" />)}
          <line x1={-pad} x2={wide + pad} y1="0" y2="0" strokeWidth={upm / 300} className="stroke-gray-400" />
          {rows.map(({ w, x }) => w.glyphs.map((g, i) => <path key={`${x} ${i}`} d={glyphPath(project, g.gid)} transform={`translate(${x + g.x} ${-g.y}) scale(1 -1)`} className="fill-gray-900 dark:fill-gray-100" />))}
        </svg>
        <p className="text-[11px] text-gray-500 dark:text-gray-400">Green: the line. Dashed red: where Windows cuts.</p>
        <div className="grid gap-3 sm:grid-cols-3">
          <Meter label={`Above, in ${far.top.word.text}`} left={said.over} whole={line.top} /><Meter label={`Below, in ${far.bottom.word.text}`} left={said.under} whole={-line.bottom || 1} /><Meter label="Between two such lines" bad="units into each other" left={Math.round(said.between)} whole={line.top - line.bottom} />
        </div>
        <p className="text-xs text-gray-800 dark:text-gray-100">{said.cutTop || said.cutBottom ? `Windows would cut ${[said.cutTop && `${said.cutTop} units off the top`, said.cutBottom && `${said.cutBottom} units off the bottom`].filter(Boolean).join(' and ')} of these words. ` : ''}{said.fits ? 'Every word fits into the line.' : said.over < 0 || said.under < 0 ? `A line from ${said.want.top} to ${said.want.bottom} would hold them all; the lines then stand ${Math.round(((said.want.top - said.want.bottom) / Math.max(1, line.top - line.bottom) - 1) * 100)}% further apart.` : ''}</p>
        {!said.fits && <div className="flex flex-wrap gap-2">{(said.over < 0 || said.under < 0) && <Button size="sm" onClick={() => apply(p => withRoom(p, said.want), 'A line that holds every word')} className={finger}>Make the line {said.want.top} to {said.want.bottom}</Button>}{(said.cutTop > 0 || said.cutBottom > 0) && <Button size="sm" variant="outline" onClick={() => apply(p => withoutCuts(p, far), 'Stopped Windows from cutting words')} className={finger}>Only stop the cutting</Button>}</div>}
      </>}
    </Card>
  );
};

export default LineRoom;
