// "Pen, fingers and hands": how the canvas answers them, and a pad that says what this pen tells the browser.

import React, { useRef, useState } from 'react';
import { Check, X } from 'lucide-react';
import { DialogPanel } from '../components/UIComponents';
import { cn } from '../utils/utils';
import { useT } from '../fontlab/i18n';
import { useEscape } from './toolHelpers';
import { dialogBody, dialogFit } from './styles';
import { TOOLS, radioKeys } from './tools';
import { BARRELS, FINGERS, HANDS, toggleStrip } from './hands';
import { padFacts, padSays } from './penPad';
import { DWELLS, dwellTime, setDwell } from './dwell';

const keys = radioKeys();
const Part = ({ title, children }) => <fieldset className="min-w-0"><legend className="text-xs font-semibold text-gray-800 dark:text-gray-100 mb-1.5">{title}</legend>{children}</fieldset>;
const Row = ({ on, onChange, title, about }) => (
  <label className="flex items-start gap-3 min-h-11 py-1.5 cursor-pointer"><input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 w-4 h-4 accent-brand-600" /><span><span className="block text-sm text-gray-800 dark:text-gray-100">{title}</span><span className="block text-xs text-gray-500 dark:text-gray-400">{about}</span></span></label>
);
const Ways = ({ name, value, options, onChange }) => {
  const t = useT();
  return (
    <div role="radiogroup" aria-label={name} onKeyDown={keys} className="grid gap-1 sm:grid-cols-2">
      {options.map(([id, label, about]) => <button key={id} type="button" role="radio" aria-checked={value === id} tabIndex={value === id ? 0 : -1} onClick={() => onChange(id)} data-way={id}
        className={cn('min-h-11 px-3 py-2 rounded-lg border text-left', value === id ? 'border-brand-500 bg-brand-50 dark:bg-brand-900/30' : 'border-gray-200 dark:border-gray-700 hover:border-gray-400')}>
        <span className="block text-sm font-medium text-gray-800 dark:text-gray-100">{t(label)}</span><span className="block text-xs text-gray-500 dark:text-gray-400">{t(about)}</span></button>)}
    </div>
  );
};

/** Write here with a pen, a finger or a mouse: what the browser is told of it. */
const Pad = () => {
  const t = useT(); const [facts, setFacts] = useState(null); const [lines, setLines] = useState([]); const box = useRef(null);
  const at = (e) => { const r = box.current.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top, p: e.pressure }; };
  const told = (e) => setFacts(f => padFacts(f, e));
  return (
    <div className="space-y-2">
      <div className="relative">{!lines.length && <p aria-hidden="true" className="absolute inset-0 flex items-center justify-center px-6 text-center text-sm text-gray-500 dark:text-gray-400 pointer-events-none">{t('Write here: lightly, hard, leaning, with the other end, with the button held')}</p>}
      <svg ref={box} data-pen-pad role="img" aria-label={t('Write here')} className="w-full h-32 rounded-lg border border-dashed border-gray-300 dark:border-gray-600 bg-gray-50 dark:bg-gray-950 touch-none text-gray-900 dark:text-gray-100"
        onContextMenu={(e) => e.preventDefault()} onPointerDown={(e) => { e.currentTarget.setPointerCapture?.(e.pointerId); told(e); const p = at(e); setLines(l => [...l.slice(-20), [p]]); }}
        onPointerMove={(e) => { told(e); if (e.buttons) { const p = at(e); setLines(l => (l.length ? [...l.slice(0, -1), [...l[l.length - 1], p]] : l)); } }}>

        {lines.map((l, i) => l.slice(1).map((q, k) => <line key={`${i}:${k}`} x1={l[k].x} y1={l[k].y} x2={q.x} y2={q.y} stroke="currentColor" strokeWidth={0.8 + (q.p || 0.5) * 7} strokeLinecap="round" />))}
      </svg></div>
      <div className="flex items-start gap-2"><ul className="flex-1 grid gap-x-4 gap-y-1 sm:grid-cols-2 text-xs" aria-live="polite" data-pen-says>
        {padSays(facts).map(q => <li key={q.id} data-fact={q.id} data-seen={q.seen || undefined} className="flex items-start gap-1.5"><span aria-hidden className={cn('mt-px w-4 h-4 shrink-0 rounded-full flex items-center justify-center', q.seen ? 'bg-press text-onpress' : 'border border-gray-300 dark:border-gray-600')}>{q.seen && <Check size={11} />}</span><span className="text-gray-700 dark:text-gray-200">{t(q.name)}: <span className="text-gray-500 dark:text-gray-400">{t(q.says, q.of)}</span></span></li>)}
      </ul>{lines.length > 0 && <button type="button" onClick={() => { setLines([]); setFacts(null); }} className="min-h-10 px-2 text-xs font-medium text-brand-700 dark:text-brand-300 hover:underline">{t('Clear')}</button>}</div>
    </div>
  );
};

const HandsDialog = ({ hands = HANDS, onHands, phone = false, onClose }) => {
  const t = useT(); useEscape(onClose); const [rest, setRest] = useState(dwellTime);
  return (
    <div className="fixed inset-0 z-[70] bg-gray-950/40 flex items-start justify-center pt-[8vh] max-sm:pt-0 max-sm:items-end px-3 max-sm:px-0" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <DialogPanel role="dialog" aria-modal="true" aria-label={t('Pen, fingers and hands')} data-hands className={cn(dialogFit, 'w-full max-w-xl rounded-xl max-sm:rounded-b-none bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 shadow-2xl')}>
        <div className="shrink-0 flex items-center gap-3 px-4 min-h-12 border-b border-gray-100 dark:border-gray-800"><h2 className="flex-1 text-sm font-semibold text-gray-900 dark:text-white">{t('Pen, fingers and hands')}</h2>
          <button type="button" onClick={onClose} aria-label={t('Close')} className="w-10 h-10 -mr-2 flex items-center justify-center rounded-full text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800"><X size={18} /></button></div>
        <div className={cn(dialogBody, 'p-4 space-y-5')}>
          <Part title={t('Try your pen')}><Pad /></Part>
          <Part title={t('One finger')}><Ways name={t('One finger')} value={hands.finger} options={FINGERS} onChange={(finger) => onHands({ finger })} /></Part>
          <Part title={t('More fingers')}>
            <Row on={hands.taps} onChange={(taps) => onHands({ taps })} title={t('Tap with two fingers: Undo · with three: Redo')} about={t('A short tap with all of them at once. Two fingers that move still zoom and move the page.')} />
            <Row on={hands.second} onChange={(second) => onHands({ second })} title={t('Hold a second finger down while the first one drags: straight and regular')} about={t('As Shift does: level, upright, 45°, a circle, the same proportions.')} />
          </Part>
          <Part title={t('The button on the side of the pen')}><Ways name={t('The button on the side of the pen')} value={hands.barrel} options={BARRELS} onChange={(barrel) => onHands({ barrel })} /></Part>
          <Part title={t('Your hand')}><Row on={hands.left} onChange={(left) => onHands({ left })} title={t('I draw with my left hand')} about={t('What stands at the right edge of the canvas moves to the left, and the other way round, so that your hand does not cover it.')} /></Part>
          <Part title={t('Press by resting')}><p className="mb-1.5 text-xs text-gray-600 dark:text-gray-300">{t('For a hand that shakes: rest the pointer on a button and it is pressed. A ring shows it coming; move away and nothing happens. The drawing itself is never pressed this way.')}</p>
            <div role="radiogroup" aria-label={t('How long to rest')} onKeyDown={keys} className="grid grid-cols-4 gap-1">{DWELLS.map(([ms, label]) => <button key={ms} type="button" role="radio" aria-checked={rest === ms} tabIndex={rest === ms ? 0 : -1} onClick={() => { setDwell(ms); setRest(ms); }} className={cn('min-h-11 px-2 rounded-lg border text-sm font-medium text-gray-800 dark:text-gray-100', rest === ms ? 'border-brand-500 bg-brand-50 dark:bg-brand-900/30' : 'border-gray-200 dark:border-gray-700 hover:border-gray-400')}>{t(label)}</button>)}</div></Part>
          {phone && <Part title={t('Tools at the foot of the screen ({n} of 6)', { n: hands.strip.length })}>
            <div className="grid grid-cols-4 gap-1" data-strip-choice>{TOOLS.map((x) => { const on = hands.strip.includes(x.id); return <button key={x.id} type="button" aria-pressed={on} disabled={!on && hands.strip.length >= 6} onClick={() => onHands({ strip: toggleStrip(hands.strip, x.id) })} className={cn('min-h-[52px] flex flex-col items-center justify-center gap-1 rounded-lg text-[11px] font-medium disabled:opacity-40', on ? 'bg-brand-600 text-onpress' : 'text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800')}><x.icon size={17} />{t(x.name)}</button>; })}</div>
            <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{t('Tap a tool to take it out, another to put it in.')}</p></Part>}
        </div>
      </DialogPanel>
    </div>
  );
};
export default HandsDialog;
