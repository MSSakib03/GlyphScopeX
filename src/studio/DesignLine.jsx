// Whole words with a design on them before it is used (Z12): the words are shaped with the font's own rules and drawn from
// the outlines, with every design that is on and the one being set. Nothing goes into the font.

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { cn } from '../utils/utils';
import { contoursToPath } from '../fontlab/engine/outline';
import { drawnOf } from '../fontlab/engine/headStyle';
import { resolveContours } from '../fontlab/engine/project';
import { designMaker, designsOn, noteDesign, partsPlaced, putBy } from '../fontlab/engine/designs';
import { shapes } from '../fontlab/engine/shapeWorker';
import { shapeWords } from '../fontlab/engine/collisions';
import { shownFont } from '../fontlab/labUtils';

/** @param {{ trial: { id: string, settings: object }[], text: string }} props  trial: the designs being set, laid over those that are on */
const DesignLine = ({ project, buffer = null, ready, trial, text, className }) => {
  const [word, setWord] = useState(null); const run = useRef(0); // { glyphs, text, shaped }
  useEffect(() => { const mine = ++run.current; let on = true; (async () => { try { const [hb, font] = await Promise.all([import('../utils/hb').then(m => m.getHarfBuzz()), buffer || shownFont(project)]); if (!on || run.current !== mine) return; setWord({ shaped: shapeWords(hb, font, [text])[0] }); } catch { if (on) setWord(null); } })(); return () => { on = false; }; }, [text, buffer, project]);
  const [made, setMade] = useState(null); const key = JSON.stringify(trial);
  const gids = useMemo(() => [...new Set((word?.shaped.glyphs || []).map(g => g.gid))].filter(i => project.glyphs[i] && !project.glyphs[i].removed), [word, project]);
  useEffect(() => {
    if (!ready || !gids.length) return undefined;
    // a letter or two at a time: the slider that is being pulled stays free
    const halt = new AbortController(); const next = trial.reduce((q, x) => noteDesign(q, x.id, x.settings), drawnOf(project)); const put = designMaker(next, designsOn(next)); const all = new Set(); const add = (i) => { if (all.has(i) || !project.glyphs[i]) return; all.add(i); project.glyphs[i].components?.forEach(c => add(c.glyph)); }; gids.forEach(add); const list = [...all]; // (with the letters they are built from, and those of these)
    const go = async () => { const got = await putBy(shapes.run, put, list, { signal: halt.signal, key: 'designs' }); if (!got || halt.signal.aborted) return; const glyphs = next.glyphs.slice(); got.forEach((g, id) => { if (g) glyphs[id] = g; }); const q = partsPlaced({ ...next, glyphs }, designsOn(next), list); setMade({ of: project, key, by: new Map(gids.map(id => [id, { d: contoursToPath(resolveContours(q, id), 1), advance: q.glyphs[id].advance }])) }); };
    const wait = setTimeout(go, 90); return () => { halt.abort(); clearTimeout(wait); };
  }, [ready, gids, key, project]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!word || !made) return <div className={cn('h-28 rounded-md bg-gray-50 dark:bg-gray-950 border border-gray-100 dark:border-gray-800', className)} aria-busy="true" />;
  // the room a design took or gave goes along the line with the letters
  let extra = 0; const placed = word.shaped.glyphs.flatMap((g) => { const m = made.by.get(g.gid); if (!m) return []; const x = g.x + extra; extra += m.advance - project.glyphs[g.gid].advance; return [{ x, y: g.y, d: m.d }]; }); const wide = Math.max(1, word.shaped.advance + extra); const upm = project.upm;
  return (
    <div className={cn('h-28 rounded-md bg-gray-50 dark:bg-gray-950 border border-gray-100 dark:border-gray-800 overflow-hidden', className)} data-design-line={made.key === key ? 'now' : 'old'}>
      <svg viewBox={`${-upm * 0.1} ${-upm * 0.95} ${wide + upm * 0.2} ${upm * 1.35}`} className="w-full h-full text-gray-900 dark:text-gray-100" preserveAspectRatio="xMidYMid meet" role="img" aria-label={text}>{placed.map((g, i) => <path key={i} d={g.d} transform={`translate(${g.x} ${-g.y}) scale(1 -1)`} fill="currentColor" />)}</svg>
    </div>
  );
};

export default DesignLine;
