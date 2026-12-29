// The Collisions view of the Kerning tab (S23): the font's own words are set with HarfBuzz and every
// place where two glyphs touch, or come nearer than a gap, is listed worst first with a small picture.
// A click opens the pair for kerning, or the word in a text tab where the glyph can be redrawn.
// The work runs a few words at a time, so the page stays free.

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Columns2, PenTool, Search } from 'lucide-react';
import { Button } from '../components/UIComponents';
import { cn, plural } from '../utils/utils';
import { glyphPath, shownFont } from '../fontlab/labUtils';
import { collisionMemory, shapeWords, wordCollisions } from '../fontlab/engine/collisions';
import { inSlices, useWindow } from './windowed';
import { addHits, collisionWords, filterHits, hitFrame, hitText, newHits, sortHits } from './collisionWords';
import { fieldCls } from './styles';

const ROW = 64; const CHUNK = 24;
const fonts = new WeakMap(); // project → its compiled font, made once
const fontOf = (project, buffer) => { if (buffer) return Promise.resolve(buffer); if (!fonts.has(project)) fonts.set(project, shownFont(project)); return fonts.get(project); };

/** The place where two glyphs meet: the first dark, the second in colour, a ring at the spot. */
export const HitPicture = ({ project, row, className }) => {
  const f = hitFrame(row, project.upm); const w = f.size / 60;
  return (
    <svg viewBox={`${f.x} ${-(f.y + f.size)} ${f.size} ${f.size}`} className={className} aria-hidden="true">
      <path d={glyphPath(project, row.gids[0])} transform="scale(1,-1)" className="fill-gray-900 dark:fill-gray-100" />
      <path d={glyphPath(project, row.gids[1])} transform={`translate(${row.dx} ${-row.dy}) scale(1,-1)`} className="fill-brand-500/80" />
      <circle cx={row.x} cy={-row.y} r={f.size * 0.09} fill="none" strokeWidth={w * 1.6} className={row.kind === 'overlap' ? 'stroke-red-500' : 'stroke-amber-500'} />
    </svg>
  );
};

/** `buffer`: the font as a file, made from this very project (else it is made here). */
const CollisionsPage = ({ project, buffer = null, texts, onKernPair, onShowText }) => {
  const [gap, setGap] = useState(0); const [state, setState] = useState(null); // { project, gap, rows, words, share: 0..1 | null, error }
  const run = useRef(0); const shaped = useRef(null); // the words as set, kept for another gap: { project, words }
  useEffect(() => () => { run.current++; }, []);
  const charOf = useMemo(() => { const m = new Map(); project.glyphs.forEach((g) => { if (!g.removed && g.unicodes.length && !m.has(g.name)) m.set(g.name, String.fromCodePoint(g.unicodes[0])); }); return m; }, [project]);
  const show = (n) => charOf.get(n) || n;
  const find = async (want = gap) => {
    const mine = ++run.current; const alive = () => run.current === mine;
    setState({ project, gap: want, rows: [], words: 0, share: 0 });
    try {
      const memory = collisionMemory(project); const hits = newHits();
      if (shaped.current?.project !== project) {
        const [hb, font] = await Promise.all([import('../utils/hb').then(m => m.getHarfBuzz()), fontOf(project, buffer)]); if (!alive()) return;
        const words = collisionWords(project, { texts }); const chunks = []; for (let i = 0; i < words.length; i += CHUNK) chunks.push(words.slice(i, i + CHUNK));
        const set = [];
        const done = await inSlices(chunks, (chunk) => { shapeWords(hb, font, chunk.map(w => w.text)).forEach((w, k) => { const word = { ...w, bases: chunk[k].bases, from: chunk[k].from }; set.push(word); addHits(hits, word, wordCollisions(memory, word, { gap: want, bases: word.bases }), word.from); }); },
          { alive, onProgress: (share) => { if (alive()) setState(s => ({ ...s, share, words: set.length, rows: sortHits(hits.rows) })); } });
        if (!done) return; shaped.current = { project, words: set };
      } else {
        const words = shaped.current.words;
        const done = await inSlices(words, (word) => { addHits(hits, word, wordCollisions(memory, word, { gap: want, bases: word.bases }), word.from); }, { alive, onProgress: (share) => { if (alive()) setState(s => ({ ...s, share })); } });
        if (!done) return;
      }
      setState({ project, gap: want, rows: sortHits(hits.rows), words: shaped.current.words.length, share: null });
    } catch (err) { console.error(err); if (alive()) setState({ project, gap: want, rows: [], words: 0, share: null, error: err?.message || String(err) }); }
  };
  const busy = state?.share !== null && state?.share !== undefined; const stale = state && !busy && state.project !== project;
  const [q, setQ] = useState(''); const all = state?.rows || []; const touching = all.filter(r => r.kind === 'overlap').length;
  const rows = filterHits(all, q, show);
  const { box, onScroll, ...seen } = useWindow(rows.length, ROW, { over: 4 });
  const pairLike = (r) => r.from === 'pairs' || (r.clusters[0] !== r.clusters[1] && r.names.every(n => charOf.has(n) && /\p{L}/u.test(charOf.get(n))));
  return (
    <div className="h-full min-h-0 flex flex-col max-lg:overflow-y-auto">
      <div className="px-3 py-2.5 border-b border-gray-200 dark:border-gray-800 space-y-2">
        <p className="text-xs text-gray-600 dark:text-gray-400 max-w-3xl">Sets the font’s own words (its scripts’ sample words, the texts of your text tabs, every conjunct, each mark on each letter, and letters side by side) and lists the glyphs that touch or come too close, such as a reph against a vowel sign.</p>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Button size="sm" onClick={() => find(gap)} disabled={busy}><Search size={14} /> {busy ? `Looking… ${Math.round(state.share * 100)}%` : state ? 'Look again' : 'Find collisions'}</Button>
          <label className="flex items-center gap-2 text-xs text-gray-600 dark:text-gray-300"><span>Closer than</span><input type="range" min={0} max={Math.round(project.upm / 10)} step={5} value={gap} onChange={e => setGap(Number(e.target.value))} onPointerUp={() => state && state.gap !== gap && find(gap)} onKeyUp={() => state && state.gap !== gap && find(gap)} /* (also while it looks: it begins again with the new gap) */ aria-label="Closer than, in units" className="w-36 max-md:h-10 [@media(pointer:coarse)]:h-10 accent-brand-600" /><span className="w-28 tabular-nums">{gap ? `${gap} units` : 'only touching'}</span></label>
          {all.length > 0 && <input value={q} onChange={e => setQ(e.target.value)} placeholder="Only with: a glyph or a word" aria-label="Only collisions with" className={cn(fieldCls, 'w-48')} />}
          {state && !state.error && <span className="text-xs text-gray-500 dark:text-gray-400 tabular-nums" role="status">{plural(all.length, 'place')}{all.length > 0 && `: ${touching} touching, ${all.length - touching} near`} · {plural(state.words, 'word')} set</span>}
        </div>
        {stale && <p className="text-xs text-amber-700 dark:text-amber-300">The font changed since. Look again to see how it is now.</p>}
        {state?.error && <p role="alert" className="text-xs text-red-600 dark:text-red-400">The words could not be set: {state.error}</p>}
      </div>
      <div ref={box} onScroll={onScroll} className="flex-1 min-h-0 max-lg:flex-none max-lg:max-h-[70vh] overflow-y-auto custom-scrollbar">
        {!state ? <p className="p-10 text-center text-sm text-gray-500 dark:text-gray-400">Nothing looked at yet.</p> : !rows.length && !busy && !state.error ? <p className="p-10 text-center text-sm text-gray-500 dark:text-gray-400">{all.length ? 'None with that.' : state.gap ? `No two glyphs come within ${state.gap} units of each other in ${plural(state.words, 'word')}.` : `No glyphs touch in ${plural(state.words, 'word')}. Move “Closer than” up to see the near ones.`}</p> : (
          <ul aria-label="Collisions" style={{ paddingTop: seen.before, paddingBottom: seen.after }}>
            {rows.slice(seen.from, seen.to).map((r) => {
              const pair = pairLike(r);
              return (
                <li key={r.key} style={{ height: ROW }} className="flex items-center gap-3 px-3 border-t border-gray-100 dark:border-gray-800">
                  <HitPicture project={stale ? state.project : project} row={r} className="h-14 w-14 shrink-0 rounded-md bg-gray-50 dark:bg-gray-900" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 text-sm text-gray-900 dark:text-gray-100"><span className={cn('shrink-0 w-2 h-2 rounded-full', r.kind === 'overlap' ? 'bg-red-500' : 'bg-amber-500')} aria-hidden="true" /><span className="truncate">{hitText(r, show)}</span></div>
                    <div className="text-[11px] text-gray-500 dark:text-gray-400 truncate">in <span className="text-gray-700 dark:text-gray-200" dir="auto">{r.text}</span>{r.count > 1 && ` and ${plural(r.count - 1, 'more word')}`} · {r.names.join(' + ')}</div>
                  </div>
                  {pair && onKernPair && <Button size="sm" variant="outline" className="max-md:min-h-10 [@media(pointer:coarse)]:min-h-10" onClick={() => onKernPair(r.names)} title="Open this pair in the Pairs view"><Columns2 size={14} /><span className="max-sm:hidden">Kern</span></Button>}
                  {onShowText && <Button size="sm" variant={pair ? 'ghost' : 'outline'} className="max-md:min-h-10 [@media(pointer:coarse)]:min-h-10" onClick={() => onShowText(r.text)} title="Open the word in a text tab: draw or move the glyphs there"><PenTool size={14} /><span className="max-sm:hidden">Open the word</span></Button>}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
};

export default CollisionsPage;
