// The rest of a brush's settings, folded under its nib: ends, side, pressure and pace, texture, a nib drawn by hand, a chance
// variation, and the brush as a file. And the width of one stroke as a graph.

import React, { useEffect, useRef, useState } from 'react';
import { saveAs } from 'file-saver';
import { ChevronDown, ChevronRight, Dices, Download, Upload } from 'lucide-react';
import { cn } from '../utils/utils';
import { useT } from '../fontlab/i18n';
import { cleanNibs, nibAt } from '../fontlab/engine/strokeWidths';
import { graphNibs } from './strokeWidth';
import { hullOf } from '../fontlab/engine/nib';
import { loadPathOps } from '../fontlab/engine/pathops';
import { END_NAMES, GRAPH_AT, MANY_POINTS, SERIF_NAMES, brushFile, brushFromFile, endOf, moveDepth, pointsOf, surprise, withDepth, withEnd, withSerif, withWorn } from './brushMore';

const text = 'text-[11px] text-gray-600 dark:text-gray-300';
const Slide = ({ label, title, value, min = 0, max = 100, unit = '%', onChange, id, says = value }) => (
  <label className={cn('flex items-center gap-2 max-md:min-h-10', text)} title={title}><span className="w-24 shrink-0">{label}</span><input type="range" data-more={id} min={min} max={max} value={value} aria-valuetext={`${says}${unit}`} onChange={(e) => onChange(Number(e.target.value))} className="flex-1 min-w-0 max-md:h-10 accent-brand-600" /><span className="w-10 shrink-0 text-right tabular-nums text-gray-500 dark:text-gray-400">{says}{unit}</span></label>
);
const pickCls = 'flex-1 min-w-0 h-7 max-md:h-10 rounded-md border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-[11px] py-0 pl-2 pr-6';
const btn = 'flex items-center gap-1.5 h-8 max-md:h-10 px-2 rounded-md text-[11px] font-medium text-brand-700 dark:text-brand-300 hover:bg-brand-50 dark:hover:bg-gray-800';

/** The two ends and the side, always in sight: they are what one changes first. */
export const EndsAndSide = ({ brush, onChange, bare = false }) => {
  const t = useT();
  return (
    <fieldset className="min-w-0 space-y-1.5"><legend className={cn(bare && 'sr-only') || "text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400 mb-1"}>{t('Ends')}</legend>
      {[['entry', 'Start'], ['exit', 'Finish']].map(([which, name]) => <label key={which} className={cn('flex items-center gap-2', text)}><span className="w-24 shrink-0">{t(name)}</span><select data-end={which} value={endOf(brush, which)} onChange={(e) => onChange(withEnd(brush, which, e.target.value))} className={pickCls}>{END_NAMES.map(([kind, label]) => <option key={kind} value={kind}>{t(label)}</option>)}</select></label>)}
      <label className={cn('flex items-center gap-2', text)} title={t('Which side of the drawn line the ink lies on: both, or all of it to one side, as along the edge of a shape')}><span className="w-24 shrink-0">{t('Ink lies')}</span><select data-side-of-line value={brush.side || 'both'} onChange={(e) => onChange({ ...brush, side: e.target.value })} className={pickCls}><option value="both">{t('On both sides of the line')}</option><option value="left">{t('Left of the line')}</option><option value="right">{t('Right of the line')}</option></select></label>
      <label className={cn('flex items-center gap-2', text)} title={t('Feet and heads that the brush sets by itself where a stroke ends upright')}><span className="w-24 shrink-0">{t('Serifs')}</span><select data-serif value={brush.serif?.style || ''} onChange={(e) => onChange(withSerif(brush, { style: e.target.value }))} className={pickCls}>{SERIF_NAMES.map(([style, label]) => <option key={style || 'none'} value={style}>{t(label)}</option>)}</select></label>
      {brush.serif && brush.serif.style !== 'plain' && <><Slide id="serif-reach" label={t('Serif length')} title={t('How far a serif goes past the stem on each side, in hundredths of the stem')} min={5} max={Math.max(200, Math.round(brush.serif.reach * 100))} value={Math.round(brush.serif.reach * 100)} onChange={v => onChange(withSerif(brush, { reach: v / 100 }))} /><Slide id="serif-thick" label={t('Serif thickness')} title={t('In hundredths of the stem')} min={4} max={Math.max(150, Math.round(brush.serif.thick * 100))} value={Math.round(brush.serif.thick * 100)} onChange={v => onChange(withSerif(brush, { thick: v / 100 }))} /></>}
      <Slide id="worn" label={t('Worn edge')} title={t('An edge as uneven as old print leaves it')} max={25} value={Math.round((brush.worn?.amount || 0) * 100)} onChange={v => onChange(withWorn(brush, v / 100))} />
    </fieldset>
  );
};

/** A nib of any shape with straight sides: its corners are set and dragged in a small box. */
const NibShape = ({ nib, onChange }) => {
  const t = useT(); const el = useRef(null); const held = useRef(-1); const R = 56;
  const pts = nib.shape === 'poly' && nib.points ? nib.points : [[-1, 0.3], [1, 0.3], [1, -0.3], [-1, -0.3]];
  const at = (e) => { const b = el.current.getBoundingClientRect(); return [Math.max(-1, Math.min(1, (e.clientX - b.left - b.width / 2) / R)), Math.max(-1, Math.min(1, -(e.clientY - b.top - b.height / 2) / R))]; };
  const put = (l) => onChange({ shape: 'poly', round: 0, thinness: 1, points: l.map(p => [Math.round(p[0] * 100) / 100, Math.round(p[1] * 100) / 100]) });
  const down = (e) => { e.preventDefault(); el.current.setPointerCapture?.(e.pointerId); const p = at(e); const k = pts.findIndex(q => Math.hypot(q[0] - p[0], q[1] - p[1]) * R < 14); if (k >= 0) { held.current = k; return; } if (pts.length < 8) { const hull = hullOf([...pts, p].map(([x, y]) => ({ x, y }))).map(q => [q.x, q.y]); held.current = hull.findIndex(q => q[0] === p[0] && q[1] === p[1]); put(hull); } };
  const move = (e) => { if (held.current < 0) return; const p = at(e); put(pts.map((q, i) => (i === held.current ? p : q))); };
  return (
    <div className="flex items-start gap-3">
      <svg ref={el} data-nib-shape width={2 * R + 16} height={2 * R + 16} viewBox={`${-R - 8} ${-R - 8} ${2 * R + 16} ${2 * R + 16}`} role="img" aria-label={t('The shape of the nib')} onPointerDown={down} onPointerMove={move} onPointerUp={() => { held.current = -1; }} onPointerCancel={() => { held.current = -1; }} className="shrink-0 rounded-md bg-gray-50 dark:bg-gray-950 border border-gray-200 dark:border-gray-700 touch-none cursor-crosshair">
        <line x1={-R} x2={R} y1={0} y2={0} className="stroke-amber-500/70" strokeDasharray="3 3" /><polygon points={pts.map(([x, y]) => `${x * R},${-y * R}`).join(' ')} className="fill-gray-800 dark:fill-gray-200" fillOpacity={0.8} />
        {pts.map(([x, y], i) => <circle key={i} cx={x * R} cy={-y * R} r={5} className="fill-white dark:fill-gray-900 stroke-brand-600" strokeWidth={2} />)}
      </svg>
      <div className="min-w-0 space-y-1"><p className="text-[11px] leading-snug text-gray-500 dark:text-gray-400">{t('Drag a corner; press beside the shape for one more, eight at most. The broken line is the baseline when the angle is 0.')}</p>
        {pts.length > 3 && <button type="button" onClick={() => put(pts.slice(0, -1))} className={btn}>{t('One corner less')}</button>}<button type="button" onClick={() => onChange({ shape: 'rect', points: undefined, thinness: 0.2 })} className={btn}>{t('A plain flat nib again')}</button></div>
    </div>
  );
};

/** How many points a stroke of this brush gets, said before one is painted with it: once it makes more than a plain brush does. */
const PointsNote = ({ brush, size, upm }) => {
  const t = useT(); const [n, setN] = useState(0);
  useEffect(() => {
    let here = true; const wait = setTimeout(() => { loadPathOps().then(() => { if (here) setN(pointsOf(brush, size, upm)); }).catch(() => {}); }, 300);
    return () => { here = false; clearTimeout(wait); };
  }, [brush, size, upm]);
  return n >= MANY_POINTS ? <p role="status" data-many-points className="text-[11px] leading-snug text-amber-700 dark:text-amber-300">{t('About {n} points for a stroke as high as a small letter: a plain brush makes some thirty. Many are hard to change by hand.', { n })}</p> : null;
};

/** Everything else, folded. `onChange(brush)`. */
export const BrushAdvanced = ({ brush, onChange, size = 80, upm = 1000, flat = false }) => {
  const t = useT(); const [asked, setOpen] = useState(false); const open = flat || asked; const [says, setSays] = useState(''); const file = useRef(null); const poly = brush.nib?.shape === 'poly';
  const pct = (v) => Math.round((v || 0) * 100);
  const load = async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; const b = brushFromFile(await f.text()); if (b) { onChange(b); setSays(t('Loaded “{n}”. Save it below to keep it with your brushes.', { n: b.name })); } else setSays(t('This file holds no brush.')); };
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-1 -ml-2">
        {!flat && <button type="button" data-brush-advanced aria-expanded={open} onClick={() => setOpen(o => !o)} className={btn}>{open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}{t('More settings')}</button>}
        <button type="button" data-brush-surprise onClick={() => onChange(surprise(brush))} title={t(flat ? 'A variation of this brush by chance. Put back, under Your own brush, brings the brush as it was made.' : 'A variation of this brush by chance. Put back, at the top, brings the brush as it was made.')} className={btn}><Dices size={13} />{t('Surprise me')}</button>
      </div>
      {open && <div className="space-y-2">
        <Slide id="pressure" label={t('Pressure')} title={t('How much thinner a light touch of a stylus is')} value={pct(moveDepth(brush, 'pressure'))} onChange={v => onChange(withDepth(brush, 'pressure', v / 100))} />
        <Slide id="speed" label={t('Thin when quick')} title={t('Quick parts of a stroke get thinner, with a mouse too')} value={pct(moveDepth(brush, 'speed'))} onChange={v => onChange(withDepth(brush, 'speed', v / 100))} />
        <Slide id="down" label={t('Thick downwards')} title={t('Strokes going down keep the full width, those going up or across get thinner: the rule of the pointed pen')} value={pct(moveDepth(brush, 'direction'))} onChange={v => onChange(withDepth(brush, 'direction', v / 100))} />
        {brush.stamp == null && <Slide id="pool" label={t('Ink pools')} title={t('How much the stroke swells where the pen rests, as wet ink does. The longer the rest, the more. 0: none')} value={pct(brush.pool)} onChange={v => onChange({ ...brush, pool: v > 0 ? v / 100 : undefined })} />}
        <Slide id="rough" label={t('Rough edge')} title={t('How much the grain of the paper breaks the edge. It makes many points.')} value={pct(brush.rough)} onChange={v => onChange({ ...brush, rough: v / 100 })} />
        <PointsNote brush={brush} size={size} upm={upm} />
        <Slide id="hairs" label={t('Bristles')} title={t('White streaks, as of a brush running dry. 0: none')} min={1} max={8} unit="" value={brush.hairs?.count || 1} says={brush.hairs?.count || 0 /* (one bristle is no streak: the first place is none, and the next one is two) */} onChange={v => onChange({ ...brush, hairs: v > 1 ? { spread: 0.8, drop: 0.5, seed: 1, ...brush.hairs, count: v } : null })} />
        <Slide id="hollow" label={t('Hollow')} title={t('An empty inside, as of two pencils tied together')} max={90} value={pct(brush.hollow)} onChange={v => onChange({ ...brush, hollow: v / 100 })} />
        <Slide id="gaps" label={t('Broken line')} title={t('Dashes: how long each piece is. 0: one unbroken line')} min={0} max={40} unit="" value={brush.stamp == null ? 0 : Math.max(1, Math.round(brush.stamp * 5))} onChange={v => onChange({ ...brush, stamp: v > 0 ? v / 5 : null })} />
        {poly ? <NibShape nib={brush.nib} onChange={patch => onChange({ ...brush, nib: { ...brush.nib, ...patch } })} /> : <button type="button" data-nib-draw onClick={() => onChange({ ...brush, nib: { ...brush.nib, shape: 'poly', round: 0, thinness: 1, points: [[-1, 0.25], [1, 0.25], [1, -0.25], [-1, -0.25]] } })} className={cn(btn, '-ml-2')}>{t('Draw the nib’s shape…')}</button>}
        <div className="flex flex-wrap gap-1 -ml-2"><button type="button" onClick={() => saveAs(new Blob([brushFile(brush)], { type: 'application/json' }), `${(brush.name || 'brush').replace(/[^\p{L}\p{N} _-]+/gu, '').trim() || 'brush'}.brush.json`)} className={btn}><Download size={13} />{t('Save as a file')}</button><button type="button" onClick={() => file.current?.click()} className={btn}><Upload size={13} />{t('Load a brush')}</button><input ref={file} data-brush-file type="file" accept=".json,application/json" onChange={load} className="hidden" /></div>
        {says && <p role="status" className="text-[11px] text-brand-700 dark:text-brand-300">{says}</p>}
      </div>}
    </div>
  );
};

/** The width of one stroke along its way, as a line of five points to drag. `item`: the stroke; `onChange(nibs)`. */
export const WidthGraph = ({ item, onChange }) => {
  const t = useT(); const el = useRef(null); const held = useRef(-1); const [now, setNow] = useState(null); const W = 240; const H = 64; const top = 2;
  const own = GRAPH_AT.map(at => nibAt(cleanNibs(item.nibs), at, { size: item.size }).size / item.size); const v = now || own;
  const share = (e) => { const b = el.current.getBoundingClientRect(); return Math.max(0.1, Math.min(top, top * (1 - (e.clientY - b.top - 6) / (b.height - 12)))); };
  const down = (e) => { e.preventDefault(); el.current.setPointerCapture?.(e.pointerId); const b = el.current.getBoundingClientRect(); held.current = Math.max(0, Math.min(4, Math.round(((e.clientX - b.left - 8) / (b.width - 16)) * 4))); setNow(v.map((q, i) => (i === held.current ? share(e) : q))); };
  const move = (e) => { if (held.current >= 0) setNow(v.map((q, i) => (i === held.current ? share(e) : q))); };
  const up = () => { if (held.current < 0) return; held.current = -1; if (now) onChange(graphNibs(item, GRAPH_AT.map((at, i) => [at, now[i]]))); setNow(null); };
  const X = (i) => 8 + ((W - 16) * i) / 4; const Y = (s) => 6 + (H - 12) * (1 - Math.min(top, s) / top);
  return (
    <div className="space-y-1"><span className={text}>{t('Width along the stroke')}</span>
      <svg ref={el} data-width-graph width="100%" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={t('Width along the stroke, from its start to its end')} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { held.current = -1; setNow(null); }} className="block rounded-md bg-gray-50 dark:bg-gray-950 border border-gray-200 dark:border-gray-700 touch-none cursor-ns-resize">
        <line x1={0} x2={W} y1={Y(1)} y2={Y(1)} className="stroke-gray-300 dark:stroke-gray-600" strokeDasharray="3 3" /><polyline points={v.map((s, i) => `${X(i)},${Y(s)}`).join(' ')} fill="none" className="stroke-brand-600 dark:stroke-brand-400" strokeWidth={2} />
        {v.map((s, i) => <circle key={i} cx={X(i)} cy={Y(s)} r={5} className="fill-white dark:fill-gray-900 stroke-brand-600 dark:stroke-brand-400" strokeWidth={2} />)}
      </svg></div>
  );
};
