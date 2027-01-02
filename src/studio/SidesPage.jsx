// The Sides view of the Kerning tab: every drawn glyph with its left and right side, and for the one
// picked the choices for each side as chips: like a model letter of its script, the mirror of its
// other side, or free. A linked side follows its letter; a link that no longer works says so.

import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Link2, Lock, LockOpen, Search } from 'lucide-react';
import { cn, plural } from '../utils/utils';
import { glyphPath, verticalFrame } from '../fontlab/labUtils';
import { inkBounds } from '../fontlab/engine/project';
import NumberField from './NumberField';
import { GlyphThumb } from './FontTab';
import { typingIn } from './commands';
import { heldSides, holdSide } from '../fontlab/engine/holdSides';
import { fieldCls } from './styles';
import { glyphWord } from './glyphWords';
import { useWindow } from './windowed';
import { SIDE_NAME, brokenLinks, followersOf, linkChoices, linkedTo, refOf, setSideLink, setSideOfAll, setSideValue, sideRows, sidesOf } from './sideLinks';

const ROW = 44;
const chipCls = (on, bad) => cn('inline-flex items-center gap-1.5 min-h-8 max-md:min-h-10 max-md:min-w-10 [@media(pointer:coarse)]:min-h-10 [@media(pointer:coarse)]:min-w-10 justify-center px-2.5 rounded-full border text-xs font-medium whitespace-nowrap transition-colors',
  bad ? 'border-amber-400 text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40' : on ? 'border-brand-600 bg-brand-600 text-onpress' : 'border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:border-brand-400 hover:bg-brand-50 dark:hover:bg-gray-800');

/** The glyph large, with its two sides marked. */
const SideDrawing = ({ project, gid, frame, className }) => {
  const g = project.glyphs[gid]; const b = inkBounds(project, gid); const pad = project.upm * 0.12; const h = frame.top - frame.bottom;
  const x0 = Math.min(0, b?.xMin ?? 0) - pad; const x1 = Math.max(g.advance, b?.xMax ?? 0) + pad; const w = Math.max(1, project.upm / 300);
  return (
    <svg viewBox={`${x0} ${-frame.top} ${x1 - x0} ${h}`} className={className} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
      {b && <><rect x={Math.min(0, b.xMin)} y={-frame.top} width={Math.abs(b.xMin)} height={h} className="fill-brand-500/15" /><rect x={Math.min(b.xMax, g.advance)} y={-frame.top} width={Math.abs(g.advance - b.xMax)} height={h} className="fill-brand-500/15" /></>}
      <path d={glyphPath(project, gid)} transform="scale(1,-1)" fill="currentColor" />
      {[0, g.advance].map((x, i) => <line key={i} x1={x} x2={x} y1={-frame.top} y2={-frame.bottom} strokeWidth={w * 2} className="stroke-brand-600" />)}
      <line x1={x0} x2={x1} y1={0} y2={0} strokeWidth={w} className="stroke-gray-400/60" />
    </svg>
  );
};

/** One side of the picked glyph: its value and the chips. */
const SideChoices = ({ project, gid, field, value, disabled, problem, held, onHold, onLink, onValue }) => {
  const choices = useMemo(() => linkChoices(project, gid, field), [project, gid, field]);
  const step = (d) => <button key={d} type="button" disabled={disabled} aria-label={`${field === 'l' ? 'Left' : 'Right'} side: ${d > 0 ? `${d} more` : `${-d} less`}`} onClick={() => onValue(value + d)} className="h-8 max-md:h-10 [@media(pointer:coarse)]:h-10 min-w-9 max-md:min-w-10 [@media(pointer:coarse)]:min-w-10 px-1.5 rounded-md border border-gray-200 dark:border-gray-700 text-xs font-medium tabular-nums text-gray-700 dark:text-gray-200 hover:border-brand-400 hover:bg-brand-50 dark:hover:bg-gray-800 disabled:opacity-40">{d > 0 ? `+${d}` : `−${-d}`}</button>;
  return (
    <div role="group" aria-label={field === 'l' ? 'Left side' : 'Right side'} className="min-w-0">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="w-10 max-sm:w-8 text-xs font-semibold text-gray-800 dark:text-gray-100">{field === 'l' ? 'Left' : 'Right'}</span>
        {[-10, -1].map(step)}
        <NumberField value={value} min={-32768} max={32767} disabled={disabled} onChange={onValue} ariaLabel={field === 'l' ? 'Left side bearing' : 'Right side bearing'} className="w-20 max-sm:w-14 shrink-0" inputClassName="!mt-0 text-center font-semibold max-md:h-10 [@media(pointer:coarse)]:h-10" />
        {[1, 10].map(step)}
        <button type="button" disabled={disabled} aria-pressed={held} onClick={() => onHold(!held)} aria-label={`Hold the ${SIDE_NAME[field]}`} title={held ? 'Held: this white stays when the letter gets another shape, and the width follows. Press to let it go' : 'Hold this white: when the letter gets another shape it stays, and the width follows'} className={cn('h-8 w-9 max-md:h-10 max-md:w-10 [@media(pointer:coarse)]:h-10 [@media(pointer:coarse)]:w-10 inline-flex items-center justify-center rounded-md border disabled:opacity-40', held ? 'border-brand-600 bg-brand-600 text-onpress' : 'border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:border-brand-400')}>{held ? <Lock size={14} /> : <LockOpen size={14} />}</button>
        {problem && <span role="alert" className="flex items-center gap-1 text-[11px] text-amber-700 dark:text-amber-300"><AlertTriangle size={12} className="shrink-0" /> Broken link: {problem}</span>}
      </div>
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        {choices.map(c => (
          <button key={c.id} type="button" aria-pressed={c.on} disabled={disabled || (!c.on && !!c.error)} title={c.error ? `${c.hint}. ${c.error}` : c.hint} onClick={() => !c.on && onLink(c.text)} className={cn(chipCls(c.on, c.on && !!(c.error || problem)), 'disabled:opacity-40')}>
            <span>{c.label}</span>{c.value !== null && c.id !== 'free' && <span className={cn('text-[11px] tabular-nums', c.on ? 'opacity-80' : 'text-gray-500 dark:text-gray-400')}>{c.value}</span>}
          </button>
        ))}
      </div>
    </div>
  );
};

const FILTERS = [['all', 'All'], ['linked', 'Linked'], ['broken', 'Broken']];

const SidesPage = ({ project, apply, onOpenGlyph = null }) => {
  const [q, setQ] = useState(''); const [only, setOnly] = useState('all'); const [picked, setPicked] = useState(null);
  const broken = useMemo(() => brokenLinks(project), [project]);
  const rows = useMemo(() => sideRows(project, { q, only, broken }), [project, q, only, broken]);
  const follow = useMemo(() => followersOf(project), [project]);
  const frame = useMemo(() => verticalFrame(project), [project]);
  const linkedCount = useMemo(() => sideRows(project, { only: 'linked', broken }).length, [project, broken]);
  const at = Math.max(0, rows.indexOf(picked)); const gid = rows.length ? rows[at] : null; const g = gid === null ? null : project.glyphs[gid];
  const now = gid === null ? null : sidesOf(project, gid);
  const { box, onScroll, show, ...seen } = useWindow(rows.length, ROW, { head: 30, over: 4 });
  const step = (d) => { const to = Math.max(0, Math.min(rows.length - 1, at + d)); if (rows[to] === undefined) return; setPicked(rows[to]); show(to); };
  useEffect(() => {
    const onKey = (e) => { if (typingIn(e) || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('[role="dialog"][aria-modal="true"]')) return; const act = { ArrowUp: () => step(-1), ArrowDown: () => step(1) }[e.key]; if (act) { e.preventDefault(); act(); } };
    window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey);
  });
  const link = (field, text) => apply(p => setSideLink(p, gid, field, text), text === '|' ? `Mirrored the ${SIDE_NAME[field]} of ${glyphWord(project, g)}` : text ? `Linked the ${SIDE_NAME[field]} of ${glyphWord(project, g)} to ${text}` : `Freed the ${SIDE_NAME[field]} of ${glyphWord(project, g)}`);
  const sideWords = (field, id) => `${field === 'l' ? 'Left' : 'Right'} side of ${glyphWord(project, project.glyphs[id])}`;
  // a linked side: all that follow the same letter, or this one alone? Asked once a value is given; the value waits for the answer
  const [asked, setAsked] = useState(null); const ask = asked && asked.gid === gid && asked.of === project.glyphs[gid] ? { ...asked, to: linkedTo(project, gid, asked.field) } : null;
  const value = (field, v) => { if (v === (field === 'l' ? now.lsb : now.rsb)) return; if (linkedTo(project, gid, field)) setAsked({ gid, field, v, of: project.glyphs[gid] }); else apply(p => setSideValue(p, gid, field, v), sideWords(field, gid)); };
  const answer = (all) => { const { field, v, to } = ask; setAsked(null); apply(p => (all ? setSideOfAll(p, gid, field, v) : setSideValue(p, gid, field, v)), sideWords(field, all ? to.gid : gid)); };
  const side = (id, f) => { const s = sidesOf(project, id); const bad = broken.get(id)?.[f]; const l = s.links[f]; return <span className={cn('inline-flex items-baseline gap-1.5', bad && 'text-amber-700 dark:text-amber-300')}><span className="tabular-nums w-9 text-right">{f === 'l' ? s.lsb : s.rsb}</span>{l && <span className={cn('px-1.5 rounded-full text-[11px] font-medium', bad ? 'bg-amber-100 dark:bg-amber-950/60' : 'bg-brand-50 dark:bg-brand-950/60 text-brand-700 dark:text-brand-300')}>{bad ? 'broken' : l === '|' ? 'mirror' : `= ${l}`}</span>}</span>; };
  return (
    <div className="h-full min-h-0 flex flex-col max-lg:overflow-y-auto">
      <div className="flex flex-wrap items-center gap-2 px-3 py-2 border-b border-gray-200 dark:border-gray-800">
        <div className="relative flex-1 min-w-[9rem] max-w-sm">
          <Search size={14} className="absolute left-2 top-1/2 -translate-y-1/2 text-gray-500 dark:text-gray-400" />
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Find a glyph: n, or a name" aria-label="Find a glyph" className={cn(fieldCls, 'pl-7 max-md:h-10 [@media(pointer:coarse)]:h-10')} />
        </div>
        <div role="group" aria-label="Which glyphs" className="flex gap-1">{FILTERS.map(([id, name]) => <button key={id} type="button" aria-pressed={only === id} onClick={() => setOnly(id)} className={chipCls(only === id, false)}>{name}{id === 'linked' && linkedCount > 0 && <span className="text-[11px] tabular-nums opacity-80">{linkedCount}</span>}{id === 'broken' && broken.size > 0 && <span className="text-[11px] tabular-nums opacity-80">{broken.size}</span>}</button>)}</div>
        <span className="text-xs text-gray-500 dark:text-gray-400 tabular-nums">{plural(rows.length, 'glyph')}</span>
      </div>
      {g && (
        <div className="flex max-sm:flex-col gap-3 px-4 py-3 border-b border-gray-200 dark:border-gray-800 bg-gray-50/60 dark:bg-gray-900/40" role="group" aria-label="The glyph">
          <div className="sm:w-56 shrink-0 flex flex-col items-center">
            <SideDrawing project={project} gid={gid} frame={frame} className="w-full h-32 sm:h-40 text-gray-950 dark:text-white" />
            <div className="mt-1 flex items-center gap-2 text-xs text-gray-600 dark:text-gray-300"><span className="font-medium text-gray-900 dark:text-white">{glyphWord(project, g)}</span>{glyphWord(project, g) !== g.name && <span className="text-gray-500 dark:text-gray-400">{g.name}</span>}<span className="tabular-nums">width {Math.round(g.advance)}</span>{onOpenGlyph && <button type="button" onClick={() => onOpenGlyph(gid)} className="max-md:min-h-10 max-md:min-w-10 [@media(pointer:coarse)]:min-h-10 [@media(pointer:coarse)]:min-w-10 text-brand-700 dark:text-brand-300 hover:underline">Draw</button>}</div>
          </div>
          <div className="flex-1 min-w-0 space-y-3">
            {['l', 'r'].map(f => <SideChoices key={f} project={project} gid={gid} field={f} value={ask?.field === f ? ask.v : f === 'l' ? now.lsb : now.rsb} disabled={!now.ink} problem={broken.get(gid)?.[f]} held={heldSides(g)[f]} onHold={on => apply(p => holdSide(p, [gid], f, on), `${on ? 'Held' : 'Let go'} the ${SIDE_NAME[f]} of ${glyphWord(project, g)}`)} onLink={t => link(f, t)} onValue={v => value(f, v)} />)}
            {ask?.to && (() => { const from = glyphWord(project, project.glyphs[ask.to.gid]); const me = glyphWord(project, g); const btn = 'min-h-8 max-md:min-h-10 [@media(pointer:coarse)]:min-h-10 px-3 rounded-md text-xs font-medium'; return (
              <div role="alert" className="rounded-lg border border-brand-300 dark:border-brand-800 bg-brand-50 dark:bg-brand-950/50 p-2.5 space-y-2">
                <p className="text-xs text-gray-800 dark:text-gray-100">The {SIDE_NAME[ask.field]} of {me} follows {from}{ask.to.also > 0 && `, as ${plural(ask.to.also, 'other glyph', 'other glyphs')} do${ask.to.also === 1 ? 'es' : ''}`}. Which should be {ask.v}?</p>
                <div className="flex flex-wrap gap-1.5"><button type="button" onClick={() => answer(true)} className={cn(btn, 'bg-brand-600 text-onpress hover:bg-press/85')}>{from} and all like it</button><button type="button" onClick={() => answer(false)} className={cn(btn, 'border border-gray-300 dark:border-gray-600 text-gray-800 dark:text-gray-100 hover:bg-white dark:hover:bg-gray-800')}>Only {me}, no longer linked</button><button type="button" onClick={() => setAsked(null)} className={cn(btn, 'text-gray-600 dark:text-gray-300 hover:underline')}>Leave it</button></div>
              </div>
            ); })()}
            <p className="text-[11px] text-gray-500 dark:text-gray-400">{follow.get(gid) ? <><Link2 size={11} className="inline mr-1" />{follow.get(gid) === 1 ? `1 glyph follows ${refOf(g)}: change its sides and those of the other change with them. ` : `${plural(follow.get(gid), 'glyph')} follow ${refOf(g)}: change its sides and theirs change with them. `}</> : null}A linked side keeps the value of its letter. Give it another value and you are asked whether all of them change or only this one.{now.links.w && ` The width is linked too (${now.links.w}).`}</p>
          </div>
        </div>
      )}
      <div ref={box} onScroll={onScroll} className="flex-1 min-h-0 max-lg:flex-none max-lg:max-h-[60vh] overflow-y-auto custom-scrollbar">
        {!rows.length ? <p className="p-10 text-center text-sm text-gray-500 dark:text-gray-400">{only === 'broken' ? 'No broken links.' : only === 'linked' ? 'No side is linked yet. Pick a glyph and choose “= n” or “Mirror” for a side.' : q ? 'No glyph matches.' : 'Draw a few letters first: their sides are listed here.'}</p> : (
          <table className="w-full text-sm">
            <thead className="sticky top-0 z-[1] bg-white dark:bg-gray-950 text-[11px] text-gray-500 dark:text-gray-400 text-left"><tr><th className="px-3 py-1.5 font-medium w-14" /><th className="px-3 py-1.5 font-medium">Glyph</th><th className="px-3 py-1.5 font-medium">Left</th><th className="px-3 py-1.5 font-medium">Right</th><th className="px-3 py-1.5 font-medium max-sm:hidden">Followed by</th></tr></thead>
            <tbody>
              {seen.before > 0 && <tr aria-hidden="true" style={{ height: seen.before }}><td colSpan={5} /></tr>}
              {rows.slice(seen.from, seen.to).map((id, k) => { const x = project.glyphs[id]; const on = seen.from + k === at; return (
                <tr key={id} style={{ height: ROW }} aria-selected={on} onClick={() => setPicked(id)} className={cn('border-t border-gray-100 dark:border-gray-800 cursor-pointer', on ? 'bg-brand-50 dark:bg-brand-950/50' : 'hover:bg-gray-50 dark:hover:bg-gray-900')}>
                  <td className="px-3 py-0.5"><button type="button" aria-pressed={on} aria-label={`Show the sides of ${glyphWord(project, x)}`} onClick={() => setPicked(id)} className="block rounded"><GlyphThumb project={project} gid={id} frame={frame} className="h-9 w-9 text-gray-900 dark:text-gray-100" /></button></td>
                  <td className="px-3 py-1 truncate whitespace-nowrap max-w-[9rem] text-gray-800 dark:text-gray-200">{glyphWord(project, x) !== x.name && <bdi className="mr-2 text-sm">{glyphWord(project, x)}</bdi>}<span className={cn(glyphWord(project, x) !== x.name && 'text-[11px] text-gray-500 dark:text-gray-400')}>{x.name}</span></td>
                  <td className="px-3 py-1 whitespace-nowrap text-xs text-gray-800 dark:text-gray-200">{side(id, 'l')}</td>
                  <td className="px-3 py-1 whitespace-nowrap text-xs text-gray-800 dark:text-gray-200">{side(id, 'r')}</td>
                  <td className="px-3 py-1 text-xs text-gray-500 dark:text-gray-400 max-sm:hidden">{follow.get(id) ? plural(follow.get(id), 'glyph') : ''}</td>
                </tr>
              ); })}
              {seen.after > 0 && <tr aria-hidden="true" style={{ height: seen.after }}><td colSpan={5} /></tr>}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};

export default SidesPage;
