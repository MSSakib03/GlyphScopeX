// Line up, a page of Design (T21, T22, T23): the letters in one row on their lines, to see who stands too high, too low, too
// large or too small, and to put it right by eye with four buttons, or all at once on the font's own lines. Beside it the
// same letters between those of an ordinary font, which says how large the font looks to somebody who sets a text in it.

import React, { useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { ArrowDown, ArrowUp, Minus, Plus, Wand2 } from 'lucide-react';
import { cn, plural } from '../utils/utils';
import { Button } from '../components/UIComponents';
import { glyphPath, verticalFrame } from '../fontlab/labUtils';
import { fitLetters, nudgeLetters, resizeAll, sizeBeside, wallGroups, wallOf } from '../fontlab/engine/lineUp';
import { placesResized } from '../fontlab/engine/masters';
import { typingIn } from './commands';
import { drawnInMasters } from './beneathDesigns';
import { Card } from './pageBits';
import { runTool, staying } from './scriptTools';
import { fieldCls } from './styles';

const finger = 'max-md:min-h-10 [@media(pointer:coarse)]:min-h-10';
const chip = (on) => cn('shrink-0 h-8 max-md:h-10 [@media(pointer:coarse)]:h-10 px-3 rounded-full border text-xs font-medium whitespace-nowrap', on ? 'border-brand-600 bg-brand-600 text-onpress' : 'border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:border-brand-400');
const say = (x) => [x.offFoot && `foot ${Math.abs(x.offFoot)} ${x.offFoot > 0 ? 'above' : 'below'} the line`, x.offTop && `top ${Math.abs(x.offTop)} too ${x.offTop > 0 ? 'high' : 'low'}`].filter(Boolean).join(', ');

let pen = null;
/** The ink of a letter in a font of the device, in units of an em of 1000: { top, wide }. null when that font has it not at all. */
const inkIn = (font, ch) => { pen = pen || document.createElement('canvas').getContext('2d'); if (!pen) return null; pen.font = `1000px "${font.replace(/["\\]/g, '')}", sans-serif`; const m = pen.measureText(ch); return { top: m.actualBoundingBoxAscent, wide: m.width }; };

const WallPage = ({ project, apply, onOpenGlyph }) => {
  const wall = useMemo(() => wallOf(project), [project]); const groups = useMemo(() => wallGroups(wall), [wall]); const [group, setGroup] = useState(null); const now = groups.find(g => g.id === group) || groups[0];
  const [onlyOff, setOnlyOff] = useState(false); const [picked, setPicked] = useState(() => new Set()); const [between, setBetween] = useState(false); const [other, setOther] = useState('Arial');
  const frame = useMemo(() => verticalFrame(project), [project]); const upm = project.upm;
  const list = useMemo(() => (now ? wall.filter(x => x.group === now.id && (!onlyOff || x.off || picked.has(x.gid))) : []), [wall, now, onlyOff, picked]); const sel = list.filter(x => picked.has(x.gid)); const top = sel.length ? sel : [];
  const lines = useMemo(() => { const seen = [0]; list.forEach((x) => { if (x.wantTop !== null && !seen.includes(x.wantTop)) seen.push(x.wantTop); if (x.wantFoot !== null && !seen.includes(x.wantFoot)) seen.push(x.wantFoot); }); return seen.slice(0, 4); }, [list]);
  const ratio = useMemo(() => (between && now ? sizeBeside(project, wall.filter(x => x.group === now.id), ch => inkIn(other, ch)?.top) : null), [between, other, project, wall, now]);
  const press = (gid, add) => setPicked((s) => { const n = new Set(add ? s : []); if (s.has(gid) && (add || s.size === 1)) n.delete(gid); else n.add(gid); return n; });
  const names = top.length === 1 ? top[0].ch : plural(top.length, 'letter');
  const move = (o, label) => { if (!top.length) return; const gids = top.map(x => x.gid); apply(p => drawnInMasters(p, (_, q) => nudgeLetters(q, gids, o)), `${label} ${names}`, { merge: true }); };
  const fit = (gids, label) => runTool(apply, (p) => { let done = null; const made = drawnInMasters(p, (seen, q) => { done = fitLetters(seen, gids, { into: q }); return done.project; }); /* (the main master comes last: what it says is told) */ return { project: made, left: done.left, now: staying(p, made, done.changed) }; }, label, (done) => { toast[done.now.length ? 'success' : 'error'](`${plural(done.now.length, 'letter')} put on the line.${done.left.length ? ` ${plural(done.left.length, 'letter')} would change by more than a third and stayed: look at ${done.left.length === 1 ? 'it' : 'them'} yourself.` : ''}`, { id: 'wall' }); });
  const step = Math.max(1, Math.round(upm / 500));
  const acts = { ArrowUp: n => move({ up: step * n }, 'Raised'), ArrowDown: n => move({ up: -step * n }, 'Lowered'), '+': n => move({ size: 1 + 0.01 * n }, 'Enlarged'), '=': n => move({ size: 1 + 0.01 * n }, 'Enlarged'), '-': n => move({ size: 1 / (1 + 0.01 * n) }, 'Reduced') };
  const keys = useRef(null); useEffect(() => { keys.current = acts; });
  useEffect(() => { const on = (e) => { if (typingIn(e) || e.target?.type === 'range' || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('[role="dialog"][aria-modal="true"]')) return; const act = keys.current?.[e.key]; if (act && document.querySelector('[data-wall] [aria-pressed="true"]')) { e.preventDefault(); act(e.shiftKey && e.key.startsWith('Arrow') ? 5 : 1); } }; window.addEventListener('keydown', on); return () => window.removeEventListener('keydown', on); }, []);
  if (!now) return <Card title="Line up" text="Draw or trace a few letters first: they stand here in one row." />;
  const h = frame.top - frame.bottom; const px = 104; const k = px / h; const off = list.filter(x => x.off);
  const beside = between ? (now.kind === 'capital' ? 'H' : now.kind === 'small' ? 'n' : now.kind === 'figure' ? '0' : list[0]?.ch || 'n') : null; const guest = beside && inkIn(other, beside); const gw = guest ? (guest.wide * upm) / 1000 : 0;
  const btn = `inline-flex items-center justify-center h-8 w-10 max-md:h-10 [@media(pointer:coarse)]:h-10 rounded-md border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-100 hover:border-brand-400 disabled:opacity-40`;
  return (
    <Card title="Line up" text="Your letters in one row on the lines they should keep. An amber letter stands off its line or has another size than its kind. Press one, or several with Shift, and move it by eye; or put them all on the line at once.">
      <div className="flex gap-1.5 overflow-x-auto no-scrollbar" role="group" aria-label="Kind of letter">{groups.map(g => <button key={g.id} type="button" aria-pressed={g === now} onClick={() => { setGroup(g.id); setPicked(new Set()); }} className={chip(g === now)}>{g.name}{g.off > 0 && <span className={cn('ml-1.5 tabular-nums', g === now ? 'opacity-90' : 'text-amber-700 dark:text-amber-300')}>{g.off} off</span>}</button>)}</div>
      <div className="sticky top-0 z-10 -mx-1 px-1 py-1.5 bg-white dark:bg-gray-900 flex flex-wrap items-center gap-1.5" role="toolbar" aria-label="Move the letters pressed">
        <button type="button" aria-label="Up" title="Up (↑, with Shift by more)" disabled={!top.length} onClick={() => acts.ArrowUp(1)} className={btn}><ArrowUp size={16} /></button><button type="button" aria-label="Down" title="Down (↓, with Shift by more)" disabled={!top.length} onClick={() => acts.ArrowDown(1)} className={btn}><ArrowDown size={16} /></button>
        <button type="button" aria-label="Smaller" title="Smaller (−)" disabled={!top.length} onClick={() => acts['-'](1)} className={btn}><Minus size={16} /></button><button type="button" aria-label="Larger" title="Larger (+)" disabled={!top.length} onClick={() => acts['+'](1)} className={btn}><Plus size={16} /></button>
        <Button size="sm" variant={top.length ? 'primary' : 'outline'} disabled={!(top.length ? top.some(x => x.off) : off.length)} onClick={() => fit((top.length ? top : off).map(x => x.gid), top.length ? `Put ${names} on the line` : `Put ${plural(off.length, 'letter')} on the line`)} className={finger}><Wand2 size={14} /> {top.length ? `Put ${names} on the line` : off.length === 1 ? `Put ${off[0].ch} on the line` : `Put all ${off.length || ''} on the line`}</Button>
        {top.length === 1 && onOpenGlyph && <Button size="sm" variant="outline" onClick={() => onOpenGlyph(top[0].gid)} className={finger}>Draw {top[0].ch}</Button>}
        <span role="status" className="text-xs text-gray-700 dark:text-gray-200">{top.length === 1 ? (top[0].off ? `${top[0].ch}: ${say(top[0])}` : `${top[0].ch} stands on its lines`) : top.length ? `${top.length} letters pressed` : off.length ? `${off.length} of ${now.count} off the line` : 'All stand on their lines'}</span>
      </div>
      <div data-wall className="flex flex-wrap max-h-[60vh] overflow-y-auto custom-scrollbar rounded-md border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950" role="group" aria-label={`${now.name} in a row`}>
        {list.slice(0, 400).map((x) => { const g = project.glyphs[x.gid]; const on = picked.has(x.gid); const w = Math.max(g.advance, x.b.xMax, 40 / k - gw * 2) ; const all = w + gw * 2; return (
          <button key={x.gid} type="button" aria-pressed={on} aria-label={`${x.ch}${x.off ? `: ${say(x)}` : ''}`} title={x.off ? `${x.ch}: ${say(x)}` : x.ch} onClick={e => press(x.gid, e.shiftKey || e.ctrlKey || e.metaKey)} onDoubleClick={() => onOpenGlyph?.(x.gid)} className={cn('relative shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-500', on && 'bg-brand-100 dark:bg-brand-950/70')} style={{ width: Math.max(40, all * k), height: px }}>
            <svg viewBox={`0 ${-frame.top} ${Math.max(all, 40 / k)} ${h}`} width="100%" height={px} preserveAspectRatio="none" aria-hidden="true">
              {lines.map((y, i) => <line key={y} x1="0" x2={all + 200} y1={-y} y2={-y} strokeWidth={h / (i ? 200 : 130)} className={i ? 'stroke-sky-300 dark:stroke-sky-800' : 'stroke-sky-600'} />)}
              {guest && [0, gw + w].map(at => <text key={at} x={at} y="0" fontSize={upm} fontFamily={`"${other.replace(/["\\]/g, '')}", sans-serif`} className="fill-gray-400 dark:fill-gray-600">{beside}</text>)}
              {x.off && <text x={gw + g.advance / 2} y={-frame.top + h * 0.11} textAnchor="middle" fontSize={h * 0.12} className="fill-amber-700 dark:fill-amber-400 font-bold">{x.offTop > 0 || x.offFoot > 0 ? '▲' : '▼'}</text>}
              <path d={glyphPath(project, x.gid)} transform={`translate(${gw} 0) scale(1 -1)`} className={x.off ? 'fill-amber-700 dark:fill-amber-400' : 'fill-gray-900 dark:fill-gray-100'} />
            </svg>
          </button>
        ); })}
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <label className={cn('flex items-center gap-2 text-xs text-gray-700 dark:text-gray-200', finger)}><input type="checkbox" checked={onlyOff} onChange={e => setOnlyOff(e.target.checked)} className="rounded text-brand-600 accent-brand-600" /> Only those off the line</label>
        <label className={cn('flex items-center gap-2 text-xs text-gray-700 dark:text-gray-200', finger)}><input type="checkbox" checked={between} onChange={e => setBetween(e.target.checked)} className="rounded text-brand-600 accent-brand-600" /> Each between two letters of an ordinary font</label>
        {between && <input value={other} onChange={e => setOther(e.target.value)} aria-label="The ordinary font, by name" placeholder="Arial, Georgia, Nirmala UI…" spellCheck={false} className={cn(fieldCls, '!w-44 max-md:h-10 [@media(pointer:coarse)]:h-10')} />}
      </div>
      {between && ratio && <p className="flex flex-wrap items-center gap-2 text-xs text-gray-800 dark:text-gray-100">{Math.abs(ratio - 1) < 0.03 ? `Your letters look as large as those of ${other}.` : <><span>Beside {other} your letters are {Math.round(Math.abs(1 - ratio) * 100)}% {ratio < 1 ? 'smaller' : 'larger'} at the same size of text.</span><Button size="sm" variant="outline" onClick={() => { const by = 1 / ratio; if (apply(p => placesResized(drawnInMasters(p, (_, q) => resizeAll(q, by)), by), `Every letter ${Math.round(Math.abs(by - 1) * 100)}% ${by > 1 ? 'larger' : 'smaller'}`) !== false) toast.success('Every letter, its width, the font’s heights, its kerning and the places of its marks changed together. Undo brings them back.', { id: 'wall' }); }} className={finger}>Make every letter {Math.round(Math.abs(1 / ratio - 1) * 100)}% {ratio < 1 ? 'larger' : 'smaller'}</Button></>}</p>}
    </Card>
  );
};

export default WallPage;
