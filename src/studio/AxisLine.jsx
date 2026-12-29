// The weights of a font on one line, and the letters as they change along it (W9, W5): the masters as marks, the named styles as
// diamonds, a handle to drag with the letters above it drawn at that place while it moves. Below, all masters side by side,
// each stroke of a letter to be made thicker or thinner in one of them alone.

import React, { useMemo, useRef, useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import { cn } from '../utils/utils';
import { contoursToPath } from '../fontlab/engine/outline';
import { wordLine } from './masterTools';
import { interpolateGlyph, mastersOf } from '../fontlab/engine/masters';
import { sourceOf } from '../fontlab/engine/source';
import { mainScriptOf } from '../fontlab/engine/scripts';
import { hasInk, resolveContours } from '../fontlab/engine/project';
import { verticalFrame } from '../fontlab/labUtils';
import { strokeGroups, strokesThere, tuneStroke } from '../fontlab/engine/strokeTune';
import { bankOf, glyphOf, lacksIn, lettersOf } from './wordBank';
import { glyphWord } from './glyphWords';
import { glyphsRtl } from './kernPairs';
import { fieldCls, labelCls } from './styles';

const finger = 'max-md:h-10 [@media(pointer:coarse)]:h-10';
const Axis = ({ axis, value, marks, onChange }) => {
  const box = useRef(null); const span = axis.max - axis.min || 1; const at = (v) => `${((v - axis.min) / span) * 100}%`; const read = (e) => { const r = box.current.getBoundingClientRect(); const v = axis.min + Math.max(0, Math.min(1, (e.clientX - r.x) / r.width)) * span; const near = marks.find(m => Math.abs(m.value - v) < span * 0.015); onChange(near ? near.value : Math.round(v * (span < 5 ? 100 : 1)) / (span < 5 ? 100 : 1)); };
  const key = (e) => { const end = { Home: axis.min, End: axis.max }[e.key]; if (end !== undefined) { e.preventDefault(); onChange(end); return; } const d = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key]; if (!d) return; e.preventDefault(); onChange(Math.max(axis.min, Math.min(axis.max, value + d * (e.shiftKey ? 10 : 1) * (span < 5 ? 0.01 : 1)))); };
  return (
    <div className="px-3 pt-1" data-axis={axis.tag}>
      <div className="flex justify-between text-xs"><span className="font-medium text-gray-800 dark:text-gray-100">{axis.name || axis.tag}</span><span className="tabular-nums text-gray-600 dark:text-gray-300">{Math.round(value * 100) / 100}</span></div>
      <div ref={box} role="slider" tabIndex={0} aria-label={axis.name || axis.tag} aria-valuemin={axis.min} aria-valuemax={axis.max} aria-valuenow={value} onKeyDown={key} onPointerDown={(e) => { if (e.button) return; e.currentTarget.setPointerCapture(e.pointerId); read(e); }} onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) read(e); }} className="relative h-12 cursor-pointer touch-none select-none outline-none rounded focus-visible:ring-2 focus-visible:ring-brand-500">
        <span className="absolute left-0 right-0 top-4 h-0.5 bg-gray-300 dark:bg-gray-600" />
        {marks.map(m => <span key={`${m.kind}${m.name}`} title={`${m.name} · ${m.value}`} className="absolute top-4 -translate-x-1/2" style={{ left: at(m.value) }}>{m.kind === 'style' ? <span className="block w-2.5 h-2.5 -mt-1 rotate-45 border-2 border-gray-600 dark:border-gray-300 bg-white dark:bg-gray-900" /> : <span className={cn('block w-1 h-4 -mt-[7px] rounded-sm', m.adjust ? 'bg-amber-500' : 'bg-gray-800 dark:bg-gray-100')} />}</span>)}
        {marks.filter((m, i, l) => m.kind !== 'style' && l.findIndex(q => q.value === m.value) === i).map(m => <span key={`n${m.name}`} className={cn('absolute top-7 text-[11px] whitespace-nowrap text-gray-600 dark:text-gray-300', m.value === axis.min ? '' : m.value === axis.max ? '-translate-x-full' : '-translate-x-1/2')} style={{ left: at(m.value) }}>{m.name}</span>)}
        <span className="absolute top-4 h-5 w-5 -mt-[9px] -translate-x-1/2 rounded-full bg-brand-600 ring-2 ring-white dark:ring-gray-900 shadow" style={{ left: at(value) }} />
      </div>
    </div>
  );
};

/** A place on the axes as they are now: one that was moved or shortened since does not leave the handle outside it. */
const within = (axes, loc) => Object.fromEntries(axes.flatMap(a => (a.tag in loc ? [[a.tag, Math.max(a.min, Math.min(a.max, loc[a.tag]))]] : [])));

const AxisLine = ({ project, apply }) => {
  const info = useMemo(() => mastersOf(project), [project]); const [set, setLoc] = useState({}); const loc = useMemo(() => within(info.axes, set), [info, set]); const frame = useMemo(() => verticalFrame(project), [project]);
  const words = useMemo(() => bankOf(mainScriptOf(project)).filter(w => !lacksIn(project, w)), [project]); const first = useMemo(() => project.glyphs.findIndex(g => hasInk(project, g) && g.unicodes.some(c => /\p{L}/u.test(String.fromCodePoint(c)))), [project]);
  const start = words.find(w => lettersOf(w).every(c => [...c].length === 1)) || words[0] || (first >= 0 ? String.fromCodePoint(project.glyphs[first].unicodes[0]) : ''); const [text, setText] = useState(null); const word = text ?? start;
  const line = useMemo(() => {
    let missing = 0; let lacking = 0; const gids = [];
    const letters = lettersOf(word).slice(0, 24).flatMap((c) => { const i = glyphOf(project, c); return project.glyphs[i]?.meta?.conjunct?.text === c ? [c] : [...c]; }).flatMap((c) => { if (/^\s+$/.test(c)) return [{ advance: project.upm * 0.25 }]; const gid = glyphOf(project, c); if (gid < 0) { lacking++; return []; } gids.push(gid); const m = interpolateGlyph(project, gid, loc); if (!m) missing++; return [m || { contours: resolveContours(project, gid), advance: project.glyphs[gid].advance }]; });
    const { items, width } = wordLine(letters, glyphsRtl(project, gids)); return { items, width: Math.max(width, project.upm * 0.5), missing, lacking };
  }, [word, loc, project]);
  const styles = sourceOf(project).styles || []; const marksOf = (a) => [...info.all.map(m => ({ kind: 'master', name: m.name, adjust: m.adjust, value: m.location[a.tag] ?? a.default })), ...styles.map(s => ({ kind: 'style', name: s.name, value: s.location?.[a.tag] ?? a.default }))].filter(m => m.value >= a.min && m.value <= a.max);
  const letter = [...word].find(c => { const i = glyphOf(project, c); return i >= 0 && project.glyphs[i].contours?.length; }); const [one, setOne] = useState(null); const ch = one || letter || ''; const gid = ch ? glyphOf(project, ch) : -1; const g = gid >= 0 && project.glyphs[gid].contours?.length ? project.glyphs[gid] : null;
  const groups = useMemo(() => (g ? strokeGroups(g) : []), [g]); const there = useMemo(() => (g ? strokesThere(project, gid) : []), [g, gid, project]); const [pick, setPick] = useState(null); const now = pick && pick.gid === gid && groups[pick.k] ? pick : null; const at = now && there.find(m => m.name === now.master);
  const step = Math.max(1, Math.round(project.upm / 250)); const tune = (by) => apply(p => tuneStroke(p, gid, now.master, groups[now.k], by), `One stroke of ${glyphWord(project, g)} ${by > 0 ? 'thicker' : 'thinner'} in ${now.master}`, { merge: `tune${gid}${now.master}${now.k}` });
  if (!info.masters.length || !info.axes.length || first < 0) return null; const h = frame.top - frame.bottom; const wide = Math.max(project.upm * 0.4, ...there.map(m => m.advance)) + project.upm * 0.1;
  const btn = `h-8 w-10 ${finger} inline-flex items-center justify-center rounded-md border border-gray-200 dark:border-gray-700 text-gray-800 dark:text-gray-100 hover:border-brand-400 disabled:opacity-40`;
  return (
    <section className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4 space-y-3" aria-label="Along the axes">
      <div className="flex flex-wrap items-center gap-2"><h3 className="flex-1 min-w-[9rem] text-sm font-semibold text-gray-900 dark:text-white">Between the masters</h3><input value={word} onChange={e => setText(e.target.value)} aria-label="Word to look at" dir="auto" className={cn(fieldCls, '!w-40', finger)} /></div>
      <svg data-morph viewBox={`${-project.upm * 0.05} ${-frame.top} ${line.width + project.upm * 0.1} ${h}`} className="w-full h-32 sm:h-40 rounded-lg bg-gray-50 dark:bg-gray-950 text-gray-950 dark:text-gray-50" role="img" aria-label={`${word} at this place`}>{line.items.map((q, i) => <path key={i} d={q.d} transform={`translate(${q.x} 0) scale(1 -1)`} fill="currentColor" />)}</svg>
      {line.missing > 0 && <p className="text-xs text-amber-700 dark:text-amber-300">A letter of this word has other points or parts in one of the masters, so it stays as in {info.mainName}. Match its points in the list above.</p>}
      {line.lacking > 0 && <p className="text-xs text-amber-700 dark:text-amber-300">This font does not have every letter of this word.</p>}
      {info.axes.map(a => <Axis key={a.tag} axis={a} value={loc[a.tag] ?? a.default} marks={marksOf(a)} onChange={v => setLoc(l => ({ ...l, [a.tag]: v }))} />)}
      <p className="text-[11px] text-gray-500 dark:text-gray-400">A bar is a master, an amber one an adjustment, a diamond a named style. Drag the handle and the letters change with it.</p>
      {g && <div className="pt-3 border-t border-gray-100 dark:border-gray-800 space-y-2" data-tune>
        <div className="flex flex-wrap items-end gap-2"><label className="block w-14"><span className={cn(labelCls, 'block')}>Letter</span><input value={ch} onChange={(e) => setOne([...e.target.value].pop() || null)} aria-label="Letter to tune" className={cn(fieldCls, '!w-14 text-center', finger)} /></label><p className="flex-1 min-w-[12rem] pb-1 text-xs text-gray-600 dark:text-gray-400">{groups.length > 1 ? 'Press a stroke in one weight, and make it thicker or thinner there alone.' : 'This letter is one shape: it is changed as a whole. A letter drawn with several strokes can have each changed.'}</p></div>
        <div className="flex gap-2 overflow-x-auto pb-1">{there.map(m => <div key={m.name} className="shrink-0 w-32 sm:w-40"><svg viewBox={`${-project.upm * 0.05} ${-frame.top} ${wide} ${h}`} className="w-full h-36 rounded-lg border border-gray-200 dark:border-gray-800" role="group" aria-label={`${ch} in ${m.name}`}>{(m.fits ? groups : [m.contours.map((_, i) => i)]).map((l, k) => { const on = now?.master === m.name && now.k === k; return <path key={k} d={contoursToPath(l.map(i => m.contours[i]), 1)} transform="scale(1 -1)" role="button" tabIndex={m.fits ? 0 : -1} aria-pressed={on} aria-label={`Stroke ${k + 1} in ${m.name}`} onClick={() => m.fits && setPick({ gid, master: m.name, k })} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (m.fits) setPick({ gid, master: m.name, k }); } }} className={cn('outline-none', m.fits && 'cursor-pointer', on ? 'fill-brand-600' : 'fill-gray-800 dark:fill-gray-200 hover:fill-brand-400')} />; })}</svg><span className="block text-center text-xs text-gray-700 dark:text-gray-200">{m.name}{!m.fits && <span className="block text-[11px] text-amber-700 dark:text-amber-300">other points here</span>}</span></div>)}</div>
        <div className="flex items-center gap-2"><button type="button" aria-label="Thinner" disabled={!at} onClick={() => tune(-step)} className={btn}><Minus size={16} /></button><button type="button" aria-label="Thicker" disabled={!at} onClick={() => tune(step)} className={btn}><Plus size={16} /></button><span role="status" className="text-xs text-gray-700 dark:text-gray-200">{now ? `Stroke ${now.k + 1} in ${now.master}` : 'No stroke pressed yet'}</span></div>
      </div>}
    </section>
  );
};

export default AxisLine;
