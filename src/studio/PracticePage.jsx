// Practice, a page of Design: warm-up strokes to follow on the screen with the brush in hand, the strokes of one's letters
// written again in their order, and sheets to print with the font's own letters to write over (practice.js).

import React, { useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { Printer, Download, Eraser } from 'lucide-react';
import { cn, plural } from '../utils/utils';
import { Button } from '../components/UIComponents';
import { verticalFrame } from '../fontlab/labUtils';
import { familyName, hasInk } from '../fontlab/engine/project';
import { mainScriptOf, scriptOf } from '../fontlab/engine/scripts';
import { brushOf, handOf, knowsBarrel, paintStroke } from '../fontlab/engine/brushes';
import { forBarrel, nibAngle } from './brushList';
import { contoursToPath } from '../fontlab/engine/outline';
import { shapeWords } from '../fontlab/engine/collisions';
import { Card } from './pageBits';
import { fieldCls, labelCls } from './styles';
import StrokeReplay from './StrokeReplay';
import { SHEET_KINDS, drillsFor, howNear, linesWithin, sheetFile, sheetPages, strokesOf } from './practice';

const finger = 'max-md:min-h-10 [@media(pointer:coarse)]:min-h-10';
const chip = (on) => cn('h-8 max-md:h-10 [@media(pointer:coarse)]:h-10 px-3 rounded-full border text-xs font-medium whitespace-nowrap', on ? 'border-brand-600 bg-brand-600 text-onpress' : 'border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:border-brand-400');

/** Warm-up: pale strokes to follow, painted over with the brush in hand. Nothing of it goes into the font. */
const WarmUp = ({ script, ready }) => {
  const drills = useMemo(() => drillsFor(script), [script]); const [id, setId] = useState(null); const drill = drills.find(d => d.id === id) || drills[0]; const at = drills.indexOf(drill);
  const [ink, setInk] = useState([]); const [now, setNow] = useState(null); const [said, setSaid] = useState(null); const svg = useRef(null); const pts = useRef(null);
  const { brush } = brushOf({}, 1000); const size = 55; const S = 1000; // one body height is 1000 units
  const [wide] = useState(() => (typeof window !== 'undefined' && window.innerWidth < 640 ? 3 : 6)); const lines = useMemo(() => linesWithin(drill.lines, wide), [drill, wide]); // (half as many, twice as large, for a finger)
  const pick = (d) => { setId(d.id); setInk([]); setSaid(null); };
  const place = (e) => { const m = svg.current.getScreenCTM().inverse(); return { x: e.clientX * m.a + m.e, y: -(e.clientY * m.d + m.f), t: e.timeStamp, ...handOf(e, nibAngle(brush)) }; };
  const down = (e) => { if (e.button || !ready) return; e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); const p0 = place(e); pts.current = { id: e.pointerId, list: [p0] }; setNow([p0]); };
  const move = (e) => { if (pts.current?.id !== e.pointerId) return; const all = e.nativeEvent.getCoalescedEvents?.() || []; pts.current.list.push(...(all.length ? all : [e]).map(place)); setNow([...pts.current.list]); };
  const up = (e) => { if (pts.current?.id !== e.pointerId) return; const list = pts.current.list; pts.current = null; setNow(null); if (list.length < 3) return; const t0 = list[0].t; let d; try { d = contoursToPath(paintStroke(list.map(q => ({ ...q, t: q.t - t0 })), size, forBarrel(brush, knowsBarrel()), { steadyBy: 0 }), 1); } catch { return; } const near = howNear(list.map(q => [q.x / S, q.y / S]), lines); setInk(l => [...l, d].slice(-40)); setSaid(near); };
  return (
    <Card title="Warm-up" text={`Follow the pale strokes with the brush you draw letters with${brush.name ? ` (${brush.name})` : ''}. Nothing here goes into the font.`}>
      <div className="flex gap-1.5 overflow-x-auto no-scrollbar" role="group" aria-label="Warm-up strokes">{drills.map(d => <button key={d.id} type="button" aria-pressed={d === drill} onClick={() => pick(d)} className={cn('shrink-0', chip(d === drill))}>{d.name}</button>)}</div>
      <p className="text-xs text-gray-700 dark:text-gray-200">{drill.about}</p>
      <svg ref={svg} data-warmup viewBox={`0 ${-1.35 * S} ${wide * S} ${1.75 * S}`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { pts.current = null; setNow(null); }} role="img" aria-label={`${drill.name}: draw over the pale strokes`} className="w-full rounded-md border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950 touch-none cursor-crosshair select-none">
        {[0, S].map(y => <line key={y} x1="0" x2={wide * S} y1={-y} y2={-y} strokeWidth="6" className={y ? 'stroke-sky-300 dark:stroke-sky-900' : 'stroke-sky-600'} />)}
        {lines.map((l, i) => <polyline key={i} points={l.map(([x, y]) => `${x * S},${-y * S}`).join(' ')} fill="none" strokeWidth="46" strokeLinecap="round" strokeLinejoin="round" className="stroke-gray-200 dark:stroke-gray-800" />)}
        {lines.map((l, i) => <circle key={`c${i}`} cx={l[0][0] * S} cy={-l[0][1] * S} r="30" className="fill-orange-500" />)}
        {ink.map((d, i) => <path key={i} d={d} transform="scale(1 -1)" className="fill-gray-900 dark:fill-gray-100" />)}
        {now && <polyline points={now.map(q => `${q.x},${-q.y}`).join(' ')} fill="none" strokeWidth={size * 0.7} strokeLinecap="round" strokeLinejoin="round" className="stroke-gray-700 dark:stroke-gray-300" />}
      </svg>
      <div className="flex flex-wrap items-center gap-2 min-h-8"><Button size="sm" variant="outline" disabled={!ink.length} onClick={() => { setInk([]); setSaid(null); }} className={finger}><Eraser size={14} /> Clean the page</Button><Button size="sm" variant="outline" onClick={() => pick(drills[(at + 1) % drills.length])} className={finger}>Next strokes</Button><span role="status" className="text-xs font-medium text-gray-800 dark:text-gray-100">{said ? `${said.said}${said.covered >= 0.6 ? `: ${Math.round(said.off * 1000) / 10}% of the letter’s height off on average` : ''}` : 'The orange dot is where a stroke begins.'}</span></div>
    </Card>
  );
};

const PracticePage = ({ project, buffer, ready }) => {
  const script = mainScriptOf(project); const frame = useMemo(() => verticalFrame(project), [project]);
  const drawn = useMemo(() => project.glyphs.flatMap((g, i) => (hasInk(project, g) && g.unicodes.some(c => /[\p{L}\p{N}]/u.test(String.fromCodePoint(c))) ? [{ i, ch: String.fromCodePoint(g.unicodes[0]) }] : [])), [project]);
  const written = useMemo(() => drawn.filter(x => strokesOf(project.glyphs[x.i]).length), [drawn, project]); const [pick, setPick] = useState(null); const one = written.find(x => x.i === pick) || written[0];
  const first = useMemo(() => [...drawn].sort((a, b) => (scriptOf(b.ch.codePointAt(0)) === script) - (scriptOf(a.ch.codePointAt(0)) === script)).slice(0, 8).map(x => x.ch).join(' '), [drawn, script]);
  const [text, setText] = useState(null); const [kind, setKind] = useState('pale'); const [body, setBody] = useState(12); const [empty, setEmpty] = useState(true); const [pages, setPages] = useState(null); const [busy, setBusy] = useState(false); const line = text ?? first; const title = `${familyName(project)}: practice`;
  const make = async () => {
    setBusy(true);
    try { const words = line.trim().split(/\s+/).filter(Boolean).slice(0, 120); const [hb, font] = await Promise.all([import('../utils/hb').then(m => m.getHarfBuzz()), buffer || import('../fontlab/labUtils').then(m => m.shownFont(project))]); return sheetPages(project, kind === 'lines' ? [] : shapeWords(hb, font, words).map(w => ({ ...w, glyphs: w.glyphs.filter(g => g.gid) })), { kind, body, empty, title }); }
    catch (err) { console.error(err); toast.error(`The sheet could not be made: ${err?.message || err}`); return null; } finally { setBusy(false); }
  };
  const show = async () => { const got = await make(); if (got) setPages(got); };
  const file = async () => { const got = await make(); if (!got) return null; setPages(got); return new Blob([sheetFile(got, title)], { type: 'text/html' }); };
  const save = async () => { const b = await file(); if (!b) return; const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `${title.replace(/[^\p{L}\p{M}\p{N}]+/gu, '-').toLowerCase()}.html`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000); };
  // printed from a frame of its own, so that the page itself stays as it is
  const print = async () => { const b = await file(); if (!b) return; const f = document.createElement('iframe'); f.style.cssText = 'position:fixed;width:0;height:0;border:0;right:0;bottom:0'; f.title = 'Practice sheet to print'; const url = URL.createObjectURL(b); f.onload = () => { try { f.contentWindow.focus(); f.contentWindow.print(); } catch { toast.error('This browser does not print from here. Save the sheet and print the file.'); } setTimeout(() => { f.remove(); URL.revokeObjectURL(url); }, 60000); }; f.src = url; document.body.appendChild(f); };
  return (
    <>
      <WarmUp script={script} ready={ready} />
      {one && (
        <Card title="How your letters are written" text="The strokes of a letter again, in the order and the direction you drew them.">
          <div className="flex gap-1.5 overflow-x-auto no-scrollbar" role="group" aria-label="Letter to write again">{written.slice(0, 80).map(x => <button key={x.i} type="button" aria-pressed={x === one} onClick={() => setPick(x.i)} className={cn('shrink-0 min-w-10 text-base', chip(x === one))}>{x.ch}</button>)}</div>
          <StrokeReplay key={one.i} g={project.glyphs[one.i]} frame={frame} upm={project.upm} className="max-w-md" />
        </Card>
      )}
      <Card title="Practice sheets" text="A4 pages with your own letters to write over: the first of each row dark, the others pale or dotted. A letter drawn with strokes is dotted along its strokes, with their numbers.">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Kind of sheet">{SHEET_KINDS.map(k => <button key={k.id} type="button" aria-pressed={kind === k.id} onClick={() => { setKind(k.id); setPages(null); }} className={chip(kind === k.id)}>{k.name}</button>)}</div>
        {kind !== 'lines' && <label className="block"><span className={labelCls}>Letters or words, a row for each (a space between them)</span><input value={line} onChange={e => { setText(e.target.value); setPages(null); }} dir="auto" spellCheck={false} className={cn(fieldCls, 'mt-1', finger)} /></label>}
        <label className="flex flex-wrap items-center gap-2 text-xs text-gray-700 dark:text-gray-200"><span className="w-28">Height of the letters</span><input type="range" min={5} max={40} value={body} onChange={e => { setBody(Number(e.target.value)); setPages(null); }} className={cn('flex-1 min-w-[8rem] max-w-xs accent-brand-600', finger)} /><span className="tabular-nums">{body} mm</span></label>
        {kind !== 'lines' && <label className={cn('flex items-center gap-2 text-xs text-gray-700 dark:text-gray-200', finger)}><input type="checkbox" checked={empty} onChange={e => { setEmpty(e.target.checked); setPages(null); }} className="rounded text-brand-600 accent-brand-600" /> An empty ruled row after each, to write alone</label>}
        <div className="flex flex-wrap gap-2"><Button size="sm" onClick={print} disabled={busy || (kind !== 'lines' && !line.trim())} className={finger}><Printer size={14} /> Print</Button><Button size="sm" variant="outline" onClick={save} disabled={busy || (kind !== 'lines' && !line.trim())} className={finger}><Download size={14} /> Save as a file</Button><Button size="sm" variant="outline" onClick={show} disabled={busy || (kind !== 'lines' && !line.trim())} className={finger}>{busy ? 'Working…' : 'Look at it first'}</Button></div>
        {pages && <div><p className="text-xs text-gray-600 dark:text-gray-300 mb-1">{plural(pages.length, 'page')}</p><img alt="The first page of the sheet" src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(pages[0])}`} className="w-full max-w-sm rounded border border-gray-300 dark:border-gray-700 bg-white" /></div>}
      </Card>
    </>
  );
};

export default PracticePage;
