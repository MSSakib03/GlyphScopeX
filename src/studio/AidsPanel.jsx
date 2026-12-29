// The drawing aids in the options at the top: tidy shapes, straight steps, the mirror and the rulers
// for the painting tools, and what can be done with a ruler while the Rulers tool is in hand.

import React, { createContext, useContext, useEffect, useState } from 'react';
import { Copy, DraftingCompass, Eye, EyeOff, Lock, Rows3, Save, Sparkles, Trash2, X } from 'lucide-react';
import { cn } from '../utils/utils';
import { useT } from '../fontlab/i18n';
import NumberField from './NumberField';
import { IconBtn, Panel } from './ui';
import { still } from './still';
import { radioKeys, useTakesFocus } from './tools';
import { TIDY } from '../fontlab/engine/aids';
import { GRIPS, gripOf } from './rulerGrip';
import { SHAPES, layOwnRuler, listOwnRulers, newRuler, parallelTo, removeOwnRuler, saveOwnRuler, setField } from '../fontlab/engine/rulers';

const keys = radioKeys();
const NAMES = { off: 'Off', gentle: 'Gentle', exact: 'Exact' };
/** Choices side by side, one of them taken: rows of [id, name, what it does (a tooltip)]. */
export const Choice = ({ label, value, options, onChange, wide = false, wraps = false }) => {
  const t = useT();
  return (
    <div className={cn('flex bg-gray-100 dark:bg-gray-800 p-0.5 rounded-md text-[11px]', wraps ? 'flex-wrap max-w-full' : 'shrink-0', wide && 'w-full')} role="radiogroup" aria-label={t(label)} onKeyDown={keys}>
      {options.map(([id, text, about], i) => <button key={id} type="button" role="radio" aria-checked={value === id} tabIndex={value === id || (!i && !options.some(o => o[0] === value)) ? 0 : -1 /* (with none taken the first one has the keys) */} onClick={() => onChange(id)} title={about ? t(about) : undefined} className={cn('h-6 px-2 rounded whitespace-nowrap', wide && 'flex-1', value === id ? 'bg-white dark:bg-gray-950 shadow-sm font-semibold text-brand-700 dark:text-brand-300' : 'text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white')}>{t(text)}</button>)}
    </div>
  );
};
const TIDY_CHOICES = TIDY.map(id => [id, NAMES[id]]);
const btn = 'flex items-center gap-1.5 h-7 px-2 rounded-md text-[11px] font-medium shrink-0';
const plain = 'text-brand-700 dark:text-brand-300 hover:bg-brand-50 dark:hover:bg-gray-800 disabled:opacity-40';

/** How many aids are switched on that change what is drawn. */
const inUse = (aids, axis, rulers) => (aids.tidy !== 'off') + !!aids.steps + !!axis + !!(aids.rulers && rulers);
/** The aids in the options bar: the switch for tidy shapes (where there is room) and the button for the rest. */
export const AidsButton = ({ aids, onAids, axis, rulers, open, onOpen, phone }) => {
  const t = useT(); const n = inUse(aids, axis, rulers);
  return (
    <span className="contents" data-aids>{/* (two things of the bar, so that the button stays in the first row where Tidy does not fit) */}
      <button type="button" aria-expanded={open} onClick={onOpen} title={t('Only straight strokes, mirror and rulers')} className={cn(btn, open || n ? 'bg-brand-100 text-brand-800 dark:bg-brand-800 dark:text-white' : 'text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800')}><Sparkles size={13} />{t('Aids')}{n > 0 && <span className="tabular-nums">{n}</span>}</button>
      {!phone && <span className="flex items-center gap-1 shrink-0"><span className="text-[11px] text-gray-500 dark:text-gray-400" title={t('A stroke that is nearly a line, an arc or a circle becomes one')}>{t('Tidy')}</span><Choice label="Tidy shapes" value={aids.tidy} options={TIDY_CHOICES} onChange={(tidy) => onAids({ tidy })} /></span>}
    </span>
  );
};

const Check = still(({ on, onChange, children, title }) => <label className="flex items-start gap-2 py-0.5 text-xs text-gray-700 dark:text-gray-200" title={title}><input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 accent-brand-600" /><span>{children}</span></label>);
const Folding = createContext(false);
const PartOf = ({ title, children }) => <fieldset className="min-w-0 space-y-1.5 pt-2 first:pt-0"><legend className="text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">{title}</legend>{children}</fieldset>;
/** A part of the aids: under a heading in the sheet of a phone, a folding panel in the Tool tab. `now`: what is set, said while it is folded. */
const Part = ({ title, id, now, open = false, children }) => (useContext(Folding) ? <Panel id={`tool-${id}`} title={title} summary={now} defaultOpen={open}><div className="space-y-1.5">{children}</div></Panel> : <PartOf title={title}>{children}</PartOf>);
const About = ({ children }) => <p className="text-[11px] leading-snug text-gray-500 dark:text-gray-400">{children}</p>;

/** Every aid with what it does. `axis`: the letter's mirror { x, y } or null; `middle`: () → where a new one goes. */
const Parts = ({ aids, onAids, axis, middle, onAxis, rulers, lays = [], onLay = null, onRulerTool, tool, onUsual, onAgain, canAgain, raw = null, narrowBar = false, panels = false }) => {
  const t = useT();
  const way = !axis ? 'off' : axis.x !== null && axis.y !== null ? 'both' : axis.x !== null ? 'x' : 'y';
  const lay = (id) => onAxis(id === 'off' ? null : { x: id === 'y' ? null : axis?.x ?? middle().x, y: id === 'x' ? null : axis?.y ?? middle().y });
  const num = { className: 'flex items-center gap-1', inputClassName: '!mt-0 !py-0.5 w-[4.2rem]' };
  const handChecks = <>
        {raw && <Check on={raw.on} onChange={raw.set} title={t('One switch for all of it: no steadying, straightening, tidying or corners at a pause. Switched off, your own settings come back.')}>{t('Leave my lines as I draw them')}</Check>}
        <Check on={aids.pause !== false} onChange={(pause) => onAids({ pause })} title={t('A blue dot says when a corner was set')}>{t('Rest a moment while drawing: a sharp corner')}</Check>
        <Check on={aids.follow !== false} onChange={(follow) => onAids({ follow })}>{t('Steady a finger, a mouse and a slow hand more')}</Check>
  </>;
  const squareChoice = <Choice wide label="Which strokes are set straight" value={aids.square || 'off'} options={[['off', 'Off'], ['stems', 'Upright', 'A stroke that is nearly upright becomes a true stem; everything else stays as drawn'], ['level', 'Level', 'A stroke that is nearly level becomes level and meets the headline or another line of the font near it'], ['both', 'Both']]} onChange={(square) => onAids({ square })} />;
  const body = <>
      {tool !== 'eraser' && (narrowBar || panels) && <Part id="tidy" title={t('Tidy shapes')} now={t(NAMES[aids.tidy])} open>
        <Choice wide label="Tidy shapes" value={aids.tidy} options={TIDY_CHOICES} onChange={(tidy) => onAids({ tidy })} />
        <About>{t(aids.tidy === 'exact' ? 'What you draw becomes a line, an arc, a circle, a box or an S. Undo gives your own line back.' : aids.tidy === 'gentle' ? 'Only what is clearly a line, an arc or a circle is made true. Undo gives your own line back.' : 'What you draw stays as your hand made it.')}</About>
        <Check on={aids.hold} onChange={(hold) => onAids({ hold })} title={t('Hold still at the end of a stroke for a tidy shape; then move to size and turn it')}>{t('Hold at the end to tidy a shape')}</Check>
        {panels && tool === 'brush' && <div className="pt-1 space-y-1"><span className="block text-[11px] text-gray-500 dark:text-gray-400">{t('Stems and headline')}</span>{squareChoice}
          <Check on={aids.steps} onChange={(steps) => onAids({ steps })} title={t('Every stroke is a straight line, in steps of 15° or an angle the letter has')}>{t('Only straight strokes')}</Check></div>}
      </Part>}
      <Part id="rulers" title={t('Rulers')} now={rulers > 0 ? String(rulers) : ''}>
        {rulers > 0 && <><Check on={aids.rulers} onChange={(on) => onAids({ rulers: on })}>{t(rulers === 1 ? 'Draw along the ruler that lies here' : 'Draw along the {n} rulers that lie here', { n: rulers })}</Check>
          <div className="flex items-center gap-2 text-[11px] text-gray-500 dark:text-gray-400">{t('On its edge')}<Choice label="What of the stroke lies on the edge" value={aids.side} options={[['middle', 'Middle'], ['outside', 'Side']]} onChange={(side) => onAids({ side })} /></div></>}
        {/* (the grip stands where a ruler is laid, also before one lies here: no trip to the Rulers tool for it) */}
        {<div className="flex items-center gap-2 text-[11px] text-gray-500 dark:text-gray-400" title={t('How firmly a ruler holds the line you draw along it')}>{t('Ruler grip')}<Choice label="Ruler grip" value={gripOf(aids)} options={GRIPS} onChange={(grip) => onAids({ grip })} /></div>}
        {onLay && <div role="group" aria-label={t('Lay a ruler')}><p className="text-[11px] text-gray-500 dark:text-gray-400">{t('Lay a ruler')}</p>
          <div className="flex flex-wrap gap-1 -ml-2">{lays.map(([id, name, about]) => <button key={id} type="button" onClick={() => onLay(id)} title={t(about)} className={cn(btn, plain)}><DraftingCompass size={13} />{t(name)}</button>)}</div></div>}
        <button type="button" onClick={onRulerTool} className={cn(btn, plain, '-ml-2')}><DraftingCompass size={13} />{t(rulers ? 'Move or change the rulers' : 'Other rulers: arc, circle, curve…')}</button>
      </Part>
      {tool === 'brush' && !panels && <Part title={t('Your hand')}>{handChecks}</Part>}
      {tool === 'brush' && !panels && <Part title={t('Stems and headline')}>{squareChoice}</Part>}
      {tool === 'brush' && !panels && <Part title={t('Only straight strokes')}><Check on={aids.steps} onChange={(steps) => onAids({ steps })} title={t('Every stroke is a straight line, in steps of 15° or an angle the letter has')}>{t('Only straight strokes')}</Check></Part>}
      <Part id="mirror" title={t('Mirror')} now={t({ off: 'Off', x: 'Upright', y: 'Level', both: 'Both' }[way])}>
        <Choice wide label="Mirror" value={way} options={[['off', 'Off'], ['x', 'Upright'], ['y', 'Level'], ['both', 'Both']]} onChange={lay} />
        {axis && <div className="flex flex-wrap items-center gap-2">
          {axis.x !== null && <NumberField label="X" ariaLabel={t('Axis at X')} value={axis.x} onChange={(x) => onAxis({ ...axis, x })} {...num} />}
          {axis.y !== null && <NumberField label="Y" ariaLabel={t('Axis at Y')} value={axis.y} onChange={(y) => onAxis({ ...axis, y })} {...num} />}
          <button type="button" onClick={() => onAxis({ x: axis.x === null ? null : middle().x, y: axis.y === null ? null : middle().y })} title={t('Put the axis in the middle of the drawing')} className={cn(btn, plain)}>{t('Middle')}</button></div>}
      </Part>
      {tool === 'brush' && <Part id="font" title={t('From the font')}>
        <div className="flex flex-wrap gap-1 -ml-2"><button type="button" onClick={onUsual} title={t('The width most stems of the font have; again for the next one')} className={cn(btn, plain)}><Rows3 size={13} className="rotate-90" />{t('Usual stem')}</button>
          <button type="button" onClick={onAgain} disabled={!canAgain} title={t('The last stroke again, where you tap next')} className={cn(btn, plain)}><Copy size={13} />{t('Last stroke again')}</button></div>
      </Part>}
    </>;
  return panels ? <Folding.Provider value>{body}</Folding.Provider> : body;
};
export const AidsParts = still(Parts);

/** The same as a sheet at the foot of the canvas, on a phone. */
export const AidsPanel = ({ onClose, ...parts }) => {
  const t = useT(); const ref = useTakesFocus();
  return (
    <div ref={ref} tabIndex={-1} role="region" aria-label={t('Drawing aids')} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }}
      data-aids-panel="sheet" className={cn('pointer-events-auto max-w-full space-y-2 divide-y divide-gray-100 dark:divide-gray-800 border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 min-h-0 overflow-y-auto overscroll-contain focus:outline-none',
        // where the bar is one row (a phone) the aids are a sheet at the foot of the canvas: the letter stays in sight above it
        'mt-auto self-stretch max-h-[46%] px-3 pb-3 rounded-t-2xl rounded-b-lg shadow-[0_-6px_24px_rgba(0,0,0,0.18)]')}>
      {<div className="sticky top-0 z-10 -mx-3 px-3 h-11 flex items-center gap-2.5 bg-white dark:bg-gray-900 border-b border-gray-100 dark:border-gray-800"><span aria-hidden className="w-9 h-1 rounded-full bg-gray-300 dark:bg-gray-600" /><span className="flex-1 text-xs font-semibold text-gray-800 dark:text-gray-100">{t('Drawing aids')}</span><button type="button" onClick={onClose} aria-label={t('Close the aids')} className="w-10 h-10 -mr-2 flex items-center justify-center rounded-full text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800"><X size={18} /></button></div>}
      <AidsParts narrowBar {...parts} />
    </div>
  );
};

const pickCls = 'h-7 max-w-[9rem] rounded-md border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-[11px] text-gray-700 dark:text-gray-200 py-0 pl-2 pr-6 shrink-0';
const num = { className: 'flex items-center gap-1 shrink-0', inputClassName: '!mt-0 !py-0.5 w-[4.2rem]' };
const OWN_RULERS = 'gsx:own-rulers'; // (the bar stands in two parts on a desk: a ruler kept in the one is offered in the other)
/**
 * The options of the Rulers tool. `onChange(list, label, merge)` puts the font's rulers in place of those there are.
 * @param {{ list: object[], pick: string|null, onPick: Function, onChange: Function, place: {x:number,y:number}, upm: number, taken: Function|null }} o
 */
export const RulerBar = ({ letter = '', list, pick, onPick, onChange, place, upm, taken, aids, onAids, lay = [], onLay = null, phone = false, brief = false, rest = false }) => {
  const t = useT(); const [own, setOwn] = useState(listOwnRulers); const [name, setName] = useState(null); const [full, setFull] = useState(false);
  const it = list.find(r => r.id === pick) || null;
  useEffect(() => { const on = () => setOwn(listOwnRulers()); window.addEventListener(OWN_RULERS, on); return () => window.removeEventListener(OWN_RULERS, on); }, []);
  const tellOwn = () => window.dispatchEvent(new Event(OWN_RULERS));
  const put = (r, label) => { if (!r) return; onChange([...list, r], label); onPick(r.id); if (!aids.rulers) onAids({ rulers: true }); };
  const edit = (next, label, merge = true) => onChange(list.map(r => (r.id === it.id ? next : r)), label, merge);
  const keep = (e) => { e.preventDefault(); if (!name.trim()) return; if (saveOwnRuler(name, { ...it, of: undefined } /* (kept for every font: it belongs to no letter) */, upm)) { tellOwn(); setName(null); setFull(false); } else setFull(true); };
  const mine = own.find(o => o.name === it?.name);
  const placeOf = (r) => <>
    <NumberField label="X" value={r.x} disabled={!!r.lock} onChange={(x) => edit({ ...r, x }, t('Moved a ruler'))} {...num} />
    <NumberField label="Y" value={r.y} disabled={!!r.lock} onChange={(y) => edit({ ...r, y }, t('Moved a ruler'))} {...num} />
  </>;
  return (
    <>
      {phone && it && placeOf(it) /* (first in a row that is pushed aside: what a finger cannot set exactly) */}
      {!rest && <select value="" aria-label={t('Lay a ruler')} onChange={(e) => {
        const v = e.target.value; if (!v) return;
        if (v.startsWith('lay:')) { onLay(v.slice(4)); return; }
        if (v === 'taken') put(taken(), t('Made a ruler from the letter')); else if (v.startsWith('own:')) put(layOwnRuler(own.find(o => o.id === v.slice(4)), { ...place, upm }), t('Laid a ruler')); else put(newRuler(v, { ...place, upm }), t('Laid a ruler'));
      }} className={cn(pickCls, 'font-semibold', phone && 'w-[5.75rem]')}>
        <option value="">{t('+ Ruler')}</option>
        {Object.entries(SHAPES).filter(([id]) => id !== 'taken').map(([id, s]) => <option key={id} value={id} title={t(s.about)}>{t(s.name)}</option>)}
        {taken && <option value="taken">{t('From the letter')}</option>}
        {onLay && lay.length > 0 && <optgroup label={t('On a line of the font')}>{lay.filter(([id]) => id !== 'stroke').map(([id, name]) => <option key={id} value={`lay:${id}`}>{t(name)}</option>)}</optgroup>}
        {own.length > 0 && <optgroup label={t('My rulers')}>{own.map(o => <option key={o.id} value={`own:${o.id}`}>{o.name}</option>)}</optgroup>}
      </select>}
      {!rest && list.length > 1 && <select value={it?.id || ''} aria-label={t('Ruler in hand')} onChange={(e) => onPick(e.target.value || null)} className={pickCls}><option value="">{t('Pick one')}</option>{list.map((r, i) => <option key={r.id} value={r.id}>{i + 1}. {r.name || t(SHAPES[r.shape].name)}</option>)}</select>}
      {!it && <span className="text-[11px] text-gray-500 dark:text-gray-400 shrink-0">{t(list.length ? 'Tap a ruler to change it.' : 'Lay one, then draw along it with the Brush.')}</span>}
      {it && (
        <>
          {!brief && SHAPES[it.shape].fields.map(f => <NumberField key={f.key} label={t(f.label)} value={it[f.key]} min={f.least} max={f.most} suffix={f.unit} disabled={!!it.lock} onChange={(v) => edit(setField(it, f.key, v), t('Changed a ruler'))} {...num} />)}
          {!phone && !brief && placeOf(it)}
          {!rest && <NumberField label="↻" ariaLabel={t('Turned by degrees (anticlockwise)')} title={t('Turned by degrees (anticlockwise)')} value={it.turn} round={false} suffix="°" disabled={!!it.lock} onChange={(turn) => edit(setField(it, 'turn', turn), t('Turned a ruler'))} {...num} />}
          {!brief && it.shape === 'curve' && <label className="flex items-center gap-1 text-[11px] text-gray-500 dark:text-gray-400 shrink-0"><input type="checkbox" checked={!!it.closed} onChange={(e) => edit({ ...it, closed: e.target.checked }, t('Changed a ruler'))} className="accent-brand-600" />{t('Closed')}</label>}
          {!brief && it.shape === 'straight' && <button type="button" onClick={() => { const r = parallelTo(it, { gap: Math.round(upm * 0.08), count: 2 }); if (r) { onChange(list.map(x => (x.id === it.id ? r : x)), t('Made parallel lines')); onPick(r.id); } }} title={t('Two lines at a distance, for even stems')} className={cn(btn, plain)}><Rows3 size={13} />{t('Parallels')}</button>}
          {!rest && <><IconBtn icon={Lock} label={it.lock ? 'Unlock the ruler' : 'Lock the ruler'} active={!!it.lock} onClick={() => edit({ ...it, lock: !it.lock }, t(it.lock ? 'Unlocked a ruler' : 'Locked a ruler'), false)} className="w-7 h-7" size={14} />
          <IconBtn icon={it.hide ? EyeOff : Eye} label={it.hide ? 'Show the ruler' : 'Hide the ruler'} active={!!it.hide} onClick={() => edit({ ...it, hide: !it.hide }, t(it.hide ? 'Showed a ruler' : 'Hid a ruler'), false)} className="w-7 h-7" size={14} /></>}
          {!brief && letter && <label data-ruler-every className="flex items-center gap-1 text-[11px] text-gray-500 dark:text-gray-400 shrink-0" title={t('A ruler lies in the letter it was laid in. Ticked, it lies in every letter of the font, at the same place.')}><input type="checkbox" checked={!it.of} onChange={(e) => edit({ ...it, of: e.target.checked ? undefined : letter }, t(e.target.checked ? 'Laid a ruler in every letter' : 'Kept a ruler to one letter'), false)} className="accent-brand-600" />{t('In every letter')}</label>}
          {brief ? null : name === null ? <button type="button" onClick={() => setName(it.name || '')} title={t('Keep it on this device, for every font')} className={cn(btn, plain)}><Save size={13} />{t('Keep')}</button>
            : <form onSubmit={keep} className="flex items-center gap-1 shrink-0"><input autoFocus value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setName(null); } }} placeholder={t('Name')} aria-label={t('Name of the ruler')} maxLength={40} className="w-24 h-7 px-2 rounded-md border border-gray-200 dark:border-gray-700 bg-transparent text-[11px]" /><button type="submit" disabled={!name.trim()} className={cn(btn, plain)}>{t('Keep')}</button>{full && <span role="alert" className="text-[11px] text-red-600 dark:text-red-400">{t('No room to keep it')}</span>}</form>}
          {!brief && mine && <button type="button" onClick={() => { removeOwnRuler(mine.id); tellOwn(); }} title={t('It stays in this font')} className={cn(btn, plain)}>{t('Forget “{n}”', { n: mine.name })}</button>}
          {!rest && <IconBtn icon={Trash2} label="Remove the ruler" keys="Delete" onClick={() => { onChange(list.filter(r => r.id !== it.id), t('Removed a ruler')); onPick(null); }} className="w-7 h-7" size={14} />}
        </>
      )}
      {!rest && list.length > 0 && <label className="flex items-center gap-1 text-[11px] text-gray-500 dark:text-gray-400 shrink-0"><input type="checkbox" checked={aids.rulers} onChange={(e) => onAids({ rulers: e.target.checked })} className="accent-brand-600" />{t('Draw along them')}</label>}
      {!rest && list.length > 0 && aids.rulers && <span className="flex items-center gap-1 text-[11px] text-gray-500 dark:text-gray-400 shrink-0" title={t('How firmly a ruler holds the line you draw along it')}>{t('Ruler grip')}<Choice label="Ruler grip" value={gripOf(aids)} options={GRIPS} onChange={(grip) => onAids({ grip })} /></span>}
    </>
  );
};
