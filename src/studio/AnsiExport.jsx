// Export › For old programs (ANSI): the person's code table, what it gives in this font as 256 places, and the font's name.
// The dialog builds and downloads; what it needs is handed up through `onReady`.

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, FileUp, ClipboardPaste, Download } from 'lucide-react';
import { saveAs } from 'file-saver';
import toast from 'react-hot-toast';
import { Button } from '../components/UIComponents';
import { cn, plural } from '../utils/utils';
import { csvBlob, toCsv } from '../utils/csv';
import { familyName, isVariable } from '../fontlab/engine/project';
import { ansiProject } from '../fontlab/engine/ansi';
import { EXAMPLE_TABLE, decodeTable, unicodeOfCode } from '../fontlab/engine/ansiTable';
import { contoursToPath } from '../fontlab/engine/outline';
import { variationInfo } from '../fontlab/engine/variable';
import { ansiSource, buildAnsiFont, nameTrouble, readInto } from '../fontlab/ansiExport';
import { parseCff } from './useProjectDoc';
import { fieldCls, labelCls } from './styles';

const MOST = 200000; // characters of a table: 256 lines need a hundredth of it
const hexOf = (code) => `0x${code.toString(16).toUpperCase().padStart(2, '0')}`;
const keptTable = (key) => { try { return JSON.parse(localStorage.getItem(key)) || {}; } catch { return {}; } };

/** One place: its code, and the letter on the font's own lines. */
const Place = React.memo(({ code, place, glyph, upm, top, height, on, onPick }) => {
  const missing = place?.state === 'missing'; const d = useMemo(() => (glyph ? contoursToPath(glyph.contours, 0) : ''), [glyph]);
  const box = useMemo(() => { const xs = glyph?.contours.flat().map(q => q.x) || []; const l = xs.reduce((a, b) => Math.min(a, b), 0); const r = xs.reduce((a, b) => Math.max(a, b), glyph?.advance || 0); const w = Math.max(r - l, upm * 0.6); return `${(l + r - w) / 2} ${-top} ${w} ${height}`; }, [glyph, upm, top, height]);
  const label = `Code ${code}${!place ? ', free' : `, ${place.text.trim() || 'space'}${missing ? ', missing' : ''}${place.again.length ? ', given more than once' : ''}`}`;
  return (
    <button type="button" data-code={code} data-state={place ? place.state : 'free'} aria-label={label} aria-pressed={on} tabIndex={on ? 0 : -1} onClick={() => onPick(code)}
      className={cn('h-14 min-w-0 flex flex-col items-center rounded border px-px focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500', on ? 'border-brand-500 ring-1 ring-brand-500 bg-brand-50 dark:bg-brand-950/60' : missing ? 'border-dashed border-amber-400 dark:border-amber-700' : place ? 'border-gray-200 dark:border-gray-700' : 'border-transparent')}>
      <span className={cn('text-[11px] leading-[14px]', missing ? 'text-amber-700 dark:text-amber-400' : 'text-gray-500 dark:text-gray-400')}>{code}{place?.again.length ? <span className="text-amber-700 dark:text-amber-400">×{place.again.length + 1}</span> : null}</span>
      {missing ? <span className="text-sm leading-9 text-amber-700 dark:text-amber-400" aria-hidden="true">?</span>
        : glyph && <svg viewBox={box} className="w-full h-9 text-gray-900 dark:text-white" aria-hidden="true"><path d={d} transform="scale(1,-1)" className="fill-current" /></svg>}
    </button>
  );
});
Place.displayName = 'Place';

/**
 * `fontNow()` gives the font as the dialog would download it: { out, left }; `input` changes when that would be another one.
 * `onReady(make | null)`: make(file stem, { hinting, removeOverlaps }) builds the file, null while there is nothing to build.
 */
const AnsiExport = ({ id, project, variable, fontNow, input, onReady }) => {
  const key = `gsx-ansi-${id}`; const [first] = useState(() => keptTable(key));
  const [table, setTable] = useState(first.table || ''); const [from, setFrom] = useState(first.from || ''); const [typing, setTyping] = useState(false);
  const [name, setName] = useState(first.name || `${familyName(project)} ANSI`);
  const [built, setBuilt] = useState(null); const [wrong, setWrong] = useState(null); const [read, setRead] = useState(null); const [place, setPlace] = useState(null); const [axes, setAxes] = useState(null); const [picked, setPicked] = useState(65);
  const file = useRef(null); const grid = useRef(null); const now = useRef(fontNow);
  useEffect(() => { now.current = fontNow; });

  // the font is built once for all tables; again only when another master, place or choice would give another one
  const source = `${input} ${JSON.stringify(place)}`; const font = built?.source === source ? built.font : null; const fault = wrong?.source === source ? wrong.why : null;
  useEffect(() => {
    let live = true;
    const t = setTimeout(async () => {
      try { const { out } = await now.current(); if (!live) return; const info = isVariable(out) ? variationInfo(out) : null; setAxes(info); const made = await ansiSource(out, { location: place, parseCff }); if (live) setBuilt({ source, font: made }); }
      catch (err) { console.error(err); if (live) setWrong({ source, why: err?.message || String(err) }); }
    }, 150);
    return () => { live = false; clearTimeout(t); };
  }, [source, place]);
  useEffect(() => {
    let live = true; if (!font || !table.trim()) return undefined;
    const t = setTimeout(() => { readInto(font, table, { stop: () => !live }).then((got) => { if (live && got) setRead({ ...got, font, table, ...ansiProject(font, got.places) }); }).catch((err) => { console.error(err); if (live) setWrong({ source, why: err?.message || String(err) }); }); }, typing ? 300 : 0);
    return () => { live = false; clearTimeout(t); };
  }, [source, font, table, typing]);
  useEffect(() => { try { if (table || name !== `${familyName(project)} ANSI`) localStorage.setItem(key, JSON.stringify({ table, from, name })); else localStorage.removeItem(key); } catch { /* private mode, or full */ } }, [key, table, from, name, project]);

  const trouble = nameTrouble(name, project); const fresh = read && read.font === font && table.trim() ? read : null; // (while the text is changed, the letters of a moment ago stay)
  const asked = fresh ? [...fresh.places.values()].filter(x => x.line && x.state === 'ready').length : 0; const ok = !!asked && fresh.table === table && !trouble?.stop;
  useEffect(() => {
    onReady(ok ? async (stem, o) => ({ blob: new Blob([await buildAnsiFont(fresh.font, fresh.places, { name, ...o })], { type: 'font/ttf' }), fileName: `${stem}.ttf` }) : null);
    return () => onReady(null);
  }, [ok, fresh, name, onReady]);

  const shown = !!fresh; useEffect(() => { if (!shown) return; const g = grid.current; const c = g.querySelector('[data-code="32"]'); g.scrollTop = c.offsetTop - g.offsetTop - 4; }, [shown]); // (the codes below 32 are seldom used)
  const take = (text, source) => { if (text.length > MOST) { toast.error('This file is too long to be a table of 256 codes.'); return; } setTable(text); setFrom(source); };
  const openFile = async (f) => { if (!f) return; if (f.size > MOST * 4) { toast.error('This file is too long to be a table of 256 codes.'); return; } const { text, guessed } = decodeTable(await f.arrayBuffer()); if (text.includes('\0') || text.startsWith('PK')) { toast.error('This is not a text file. Save the table as CSV or as text with tabs, then choose it.'); return; } take(text, f.name); setTyping(false); if (guessed) toast('The file is not in UTF-8, so letters other than Latin ones may be wrong. Save it again as “CSV UTF-8”.', { duration: 9000 }); };
  const keys = (e) => {
    const cols = Math.max(1, getComputedStyle(grid.current).gridTemplateColumns.split(' ').length); const to = { ArrowRight: picked + 1, ArrowLeft: picked - 1, ArrowDown: picked + cols, ArrowUp: picked - cols, Home: 0, End: 255 }[e.key];
    if (to === undefined) return; e.preventDefault(); if (to < 0 || to > 255) return; setPicked(to); grid.current.querySelector(`[data-code="${to}"]`)?.focus();
  };
  const at = fresh?.places.get(picked); const upm = project.upm; const top = Math.max(upm * 0.7, project.os2.usWinAscent || 0); const height = top + Math.max(upm * 0.2, project.os2.usWinDescent || 0);
  const spot = place || Object.fromEntries((axes?.axes || []).map(a => [a.tag, a.default])); const stop = axes?.instances.findIndex(i => axes.axes.every(a => i.location[a.tag] === spot[a.tag])) ?? -1;

  return (
    <div data-ansi className="space-y-3">
      <div className="rounded-lg border border-gray-200 dark:border-gray-800 p-3 space-y-2 text-xs text-gray-600 dark:text-gray-400">
        <p><span className="font-semibold text-gray-800 dark:text-gray-100">Your code table.</span> A CSV or a text with tabs, one line for each place: a code (65, 0x41 or the key itself) and what stands there, as characters (also several, for a conjunct) or as the name of a glyph.</p>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="secondary" onClick={() => file.current?.click()}><FileUp size={14} /> {table ? 'Another file…' : 'Choose a file…'}</Button>
          <Button size="sm" variant="ghost" aria-expanded={typing} onClick={() => setTyping(t => !t)}><ClipboardPaste size={14} /> {typing ? 'Close the text' : table ? 'See and change it' : 'Paste or type it'}</Button>
          <Button size="sm" variant="ghost" onClick={() => saveAs(csvBlob(toCsv(EXAMPLE_TABLE, { end: '\r\n' })), 'code-table-example.csv')}><Download size={14} /> An example</Button>
          <input ref={file} type="file" accept=".csv,.tsv,.txt,.tab,text/csv,text/plain,text/tab-separated-values" aria-label="Code table" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; openFile(f); }} />
        </div>
        {from && <p className="truncate">From {from}</p>}
        {typing && <textarea value={table} onChange={(e) => take(e.target.value, '')} rows={7} spellCheck={false} aria-label="The table as text" placeholder={'65,A\n0x42,B\n200,é'} className={cn(fieldCls, 'font-mono')} />}
      </div>

      {variable && axes && (
        <div className="grid sm:grid-cols-2 gap-3">
          {axes.instances.length > 0 && <label className="block"><span className={labelCls}>Style</span>
            <select value={stop} onChange={(e) => { const i = axes.instances[Number(e.target.value)]; if (i) setPlace({ ...i.location }); }} className={cn(fieldCls, 'mt-0.5')}>
              {stop < 0 && <option value={-1}>A place of your own</option>}{axes.instances.map((i, k) => <option key={k} value={k}>{i.name}</option>)}
            </select></label>}
          {axes.axes.map(a => <label key={a.tag} className="block"><span className={labelCls}>{a.name}: {spot[a.tag]}</span><input type="range" min={a.min} max={a.max} step={(a.max - a.min) / 100 >= 1 ? 1 : 'any'} value={spot[a.tag]} onChange={(e) => setPlace({ ...spot, [a.tag]: Math.round(Number(e.target.value) * 100) / 100 })} className="mt-1.5 w-full accent-brand-600" /></label>)}
          <p className="sm:col-span-2 text-[11px] text-gray-500 dark:text-gray-400">Old programs know no variable fonts, so the file holds this one style.</p>
        </div>
      )}
      <div>
        <label className="block"><span className={labelCls}>Name in the old programs</span><input value={name} onChange={(e) => setName(e.target.value)} className={cn(fieldCls, 'mt-0.5')} /></label>
        {trouble && <p role="status" className="mt-1 text-[11px] text-amber-700 dark:text-amber-400">{trouble.stop || trouble.warn}</p>}
      </div>

      {fault ? <p role="alert" className="text-xs text-red-700 dark:text-red-400">The font could not be read: {fault}</p>
        : table.trim() && !fresh ? <p role="status" className="text-xs text-gray-600 dark:text-gray-400">Looking for the letters…</p> : null}
      {fresh && <>
        <p role="status" data-ansi-count className="text-xs text-gray-800 dark:text-gray-200"><span className="font-semibold">{fresh.counts.ready} of 256 places are filled.</span>{fresh.counts.missing > 0 && <span className="text-amber-700 dark:text-amber-400"> {plural(fresh.counts.missing, 'letter')} missing (?).</span>}{fresh.counts.doubled > 0 && <span className="text-amber-700 dark:text-amber-400"> {plural(fresh.counts.doubled, 'code')} given more than once (×): the first line counts.</span>}</p>
        <div ref={grid} role="group" aria-label="The 256 places" onKeyDown={keys} className="grid grid-cols-8 sm:grid-cols-12 md:grid-cols-[repeat(16,minmax(0,1fr))] gap-px max-h-72 overflow-y-auto custom-scrollbar rounded-lg border border-gray-200 dark:border-gray-800 p-1">
          {Array.from({ length: 256 }, (_, code) => <Place key={code} code={code} place={fresh.places.get(code)} glyph={fresh.project.glyphs[fresh.at.get(code)]} upm={upm} top={top} height={height} on={picked === code} onPick={setPicked} />)}
        </div>
        <p role="status" data-ansi-place className="text-xs text-gray-600 dark:text-gray-400 break-words"><span className="font-semibold text-gray-800 dark:text-gray-100">{picked} ({hexOf(picked)}, U+{unicodeOfCode(picked).toString(16).toUpperCase().padStart(4, '0')})</span>{' '}
          {!at ? 'is free.' : at.state === 'missing' ? `in line ${at.line}: ${at.how}.` : `${at.line ? `${at.text.trim() || 'space'}: ` : ''}${at.how}, ${at.advance} wide.`}{at?.again.length ? ` Also in ${at.again.length > 1 ? 'lines' : 'line'} ${at.again.join(', ')}.` : ''}{at?.warning ? ` Take care: ${at.warning}.` : ''}</p>
        {(fresh.problems.length > 0 || fresh.notes.length > 0) && <div data-ansi-problems className="rounded-lg border border-gray-200 dark:border-gray-800 p-3 max-h-48 overflow-y-auto custom-scrollbar space-y-1 text-xs text-gray-600 dark:text-gray-400">
          {fresh.problems.length > 0 && <p className="flex gap-2 font-semibold text-amber-700 dark:text-amber-400"><AlertTriangle size={14} className="shrink-0" />{plural(fresh.problems.length, 'line')} of the table can’t be used:</p>}
          {fresh.problems.map((x, i) => <p key={i} className="break-words"><span className="font-medium text-gray-800 dark:text-gray-100">Line {x.line}:</span> {x.why}.</p>)}
          {fresh.notes.map(n => <p key={n}>{n}</p>)}
        </div>}
      </>}
    </div>
  );
};

export default AnsiExport;
