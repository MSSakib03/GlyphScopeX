// Which shape stands beside which neighbour (F11): letters down, neighbours across, every pair set by the font itself, so the
// grid shows what its rules really do. The letter of the row is dark; a click opens the shape that was used.

import React, { useEffect, useMemo, useState } from 'react';
import { cn } from '../utils/utils';
import { useT } from '../fontlab/i18n';
import { glyphPath, verticalFrame } from '../fontlab/labUtils';
import { shapeWords } from '../fontlab/engine/collisions';
import { shownBesides } from '../fontlab/engine/nastaliq';
import { Card } from './pageBits';

const FORM = { init: 'first', medi: 'middle', fina: 'last', beg: 'word start', end: 'word end' };
/** What a form is called in words, from the end of its glyph name. */
const formWord = (name) => { const m = /\.([a-z]+)\d*$/.exec(name || ''); return m ? FORM[m[1]] || (m[1] === 'var' ? 'another form' : m[1]) : 'alone'; };
const Pair = ({ project, word, at, frame }) => { const h = frame.top - frame.bottom; const w = Math.max(word.advance, project.upm * 0.3); const pad = project.upm * 0.06; return <svg viewBox={`${-pad} ${-frame.top} ${w + pad * 2} ${h}`} className="w-full h-12" aria-hidden="true">{word.glyphs.map((g, i) => <path key={i} d={glyphPath(project, g.gid)} transform={`translate(${g.x} ${-g.y}) scale(1 -1)`} className={i === at ? 'fill-gray-950 dark:fill-white' : 'fill-gray-400 dark:fill-gray-600'} />)}</svg>; };

const NeighbourGrid = ({ project, buffer, letters, onOpen }) => {
  const t = useT(); const [side, setSide] = useState('before'); const [from, setFrom] = useState(0); const [hb, setHb] = useState(null); const [failed, setFailed] = useState(false); const frame = useMemo(() => verticalFrame(project), [project]);
  useEffect(() => { let on = true; import('../utils/hb').then(m => m.getHarfBuzz()).then((x) => { if (on) setHb(() => x); }).catch(() => { if (on) setFailed(true); }); return () => { on = false; }; }, []);
  const cols = letters.slice(0, 8); const page = 8; const rows = letters.slice(from, from + page);
  const cells = useMemo(() => {
    if (!hb || !buffer) return null;
    try { const words = rows.flatMap(a => cols.map(b => (side === 'before' ? a + b : b + a))); const got = shapeWords(hb, buffer, words); return got.map((w, i) => { const at0 = side === 'before' ? 0 : cols[i % cols.length].length; const at = w.glyphs.findIndex(g => g.cluster === at0); return { ...w, at }; }); } catch { return null; }
  }, [hb, buffer, side, from, letters]); // eslint-disable-line react-hooks/exhaustive-deps
  if (letters.length < 2) return null;
  const chip = (on) => cn('h-8 max-md:h-10 [@media(pointer:coarse)]:h-10 px-3 rounded-full border text-xs font-medium', on ? 'border-brand-600 bg-brand-600 text-onpress' : 'border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:border-brand-400');
  return (
    <Card title={t('Which shape beside which neighbour')} text={t('Every pair as the font sets it now. The letter of the row is dark. Click a pair to open the shape that was used.')}>
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={t('Where the neighbour stands')}>{[['before', 'The neighbour after it'], ['after', 'The neighbour before it']].map(([id, l]) => <button key={id} type="button" aria-pressed={side === id} onClick={() => setSide(id)} className={chip(side === id)}>{t(l)}</button>)}
        {letters.length > page && <span className="flex items-center gap-1.5 text-xs text-gray-600 dark:text-gray-300"><button type="button" disabled={!from} onClick={() => setFrom(f => Math.max(0, f - page))} className={cn(chip(false), 'disabled:opacity-40')}>{t('Earlier')}</button><button type="button" disabled={from + page >= letters.length} onClick={() => setFrom(f => f + page)} className={cn(chip(false), 'disabled:opacity-40')}>{t('More letters')}</button></span>}</div>
      {failed ? <p className="text-xs text-amber-700 dark:text-amber-300">{t('The font could not be tried out. Check the connection and try again.')}</p> : !cells ? <p className="text-xs text-gray-500 dark:text-gray-400">{t('Working…')}</p> : (
        <div className="overflow-x-auto"><table className="border-separate border-spacing-1 text-xs" data-neighbours><thead><tr><td />{cols.map(c => <th key={c} scope="col" className="font-normal text-lg text-gray-500 dark:text-gray-400">{c}</th>)}</tr></thead>
          <tbody>{rows.map((a, i) => <tr key={a}><th scope="row" className="pr-1 text-2xl font-normal text-gray-800 dark:text-gray-100">{a}</th>{cols.map((b, j) => { const w = cells[i * cols.length + j]; const id = w?.glyphs[w.at]?.gid; const gid = project.glyphs[id] ? id : shownBesides(project, id)?.of; const name = project.glyphs[gid]?.name; return <td key={b} className="p-0"><button type="button" disabled={gid === undefined || !name} onClick={() => onOpen(gid)} title={name ? `${name}: ${formWord(name)}` : ''} aria-label={`${a} ${side === 'before' ? 'before' : 'after'} ${b}: ${name ? formWord(name) : ''}`} className="block w-[4.5rem] rounded-md border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 hover:border-brand-500">{w && <Pair project={project} word={w} at={w.at} frame={frame} />}<span className="block truncate px-1 pb-0.5 text-[11px] text-gray-500 dark:text-gray-400">{name ? t(formWord(name)) : ''}</span></button></td>; })}</tr>)}</tbody></table></div>
      )}
    </Card>
  );
};

export default NeighbourGrid;
