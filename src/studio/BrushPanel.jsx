// Choosing a brush and setting it up: the list of brushes with a stroke of each, and the settings
// with a stroke that follows every change. Both open under the drawing window's options.

import React, { useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { Brush, SlidersHorizontal, Trash2, X, Check } from 'lucide-react';
import { cn, tabKeys } from '../utils/utils';
import { useT } from '../fontlab/i18n';
import { BRUSHES, PATTERNS, cleanBrush, measureFeel, penFeel, setPenFeel, brushPreview, listOwnBrushes, ownBrushNamed, saveOwnBrush, removeOwnBrush } from '../fontlab/engine/brushes';
import { radioKeys, useTakesFocus } from './tools';

// a hand's stroke, pressed harder in the middle
const SAMPLE = Array.from({ length: 60 }, (_, i) => { const t = i / 59; return { x: 12 + t * 116, y: 20 + 13 * Math.sin(t * 7.4 + 0.5), p: 0.2 + 0.7 * Math.sin(t * Math.PI), t: i * 10 }; });

const choiceKeys = radioKeys();
/** Esc in an open panel closes it, and nothing else. */
const escCloses = (onClose) => (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(); } };

/** A stroke painted with a brush, as a small picture. `shapeOf` gives the glyph a brush may repeat. */
export const BrushSample = ({ brush, size = 11, className, shapeOf = null }) => {
  const d = useMemo(() => brushPreview(SAMPLE, size, brush, { raw: SAMPLE, flip: false, shapeOf }), [brush, size, shapeOf]);
  return <svg viewBox="0 0 140 40" className={cn('w-full h-10', className)} aria-hidden="true"><path d={d} fill="currentColor" /></svg>;
};

const Slider = ({ label, title, value, min = 0, max = 100, unit = '%', onChange, off }) => (
  <label className={cn('flex items-center gap-2 text-[11px] text-gray-600 dark:text-gray-300', off && 'opacity-50')} title={title}>
    <span className="w-24 shrink-0">{label}</span>
    <input type="range" min={min} max={max} value={value} disabled={off} onChange={(e) => onChange(Number(e.target.value))} className="flex-1 min-w-0 accent-brand-600" />
    <span className="w-10 shrink-0 text-right tabular-nums text-gray-500 dark:text-gray-400">{value}{unit}</span>
  </label>
);
const Choice = ({ label, title, value, options, onChange }) => (
  <div className="flex items-center gap-2 text-[11px] text-gray-600 dark:text-gray-300" title={title} role="radiogroup" aria-label={label}>
    <span className="w-24 shrink-0">{label}</span>
    <div className="flex-1 min-w-0 flex bg-gray-100 dark:bg-gray-800 p-0.5 rounded-md" onKeyDown={choiceKeys}>
      {options.map(([id, text], i) => <button key={id} type="button" role="radio" aria-checked={value === id} tabIndex={value === id || (!i && !options.some(o => o[0] === value)) ? 0 : -1} onClick={() => onChange(id)} className={cn('flex-1 px-1.5 py-0.5 rounded', value === id ? 'bg-white dark:bg-gray-950 shadow-sm text-brand-700 dark:text-brand-300' : 'text-gray-500 dark:text-gray-400')}>{text}</button>)}
    </div>
  </div>
);
const Group = ({ title, children }) => <fieldset className="min-w-0 space-y-1.5"><legend className="text-[10px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400 mb-1">{title}</legend>{children}</fieldset>;

const card = 'pointer-events-auto rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-xl min-h-0 max-h-[34rem] overflow-y-auto'; // (as high as the canvas has room under the bar)

/** The two buttons in the options bar. */
export const BrushButtons = ({ brush, open, onOpen, shapeOf }) => {
  const t = useT();
  const btn = (on) => cn('flex items-center gap-1.5 h-7 px-2 rounded-md text-[11px] font-medium shrink-0', on ? 'bg-brand-100 text-brand-800 dark:bg-brand-800 dark:text-white' : 'text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800');
  return (
    <>
      <button type="button" aria-expanded={open === 'kinds'} onClick={() => onOpen(open === 'kinds' ? null : 'kinds')} title={t('Choose another brush')} className={btn(open === 'kinds')}><Brush size={13} /><BrushSample brush={brush} shapeOf={shapeOf} className="!w-14 !h-5" />{brush.name}</button>
      <button type="button" aria-expanded={open === 'settings'} onClick={() => onOpen(open === 'settings' ? null : 'settings')} title={t('Shape, edge, pressure and ends of this brush')} className={btn(open === 'settings')}><SlidersHorizontal size={13} />{t('Brush settings')}</button>
    </>
  );
};

const Kinds = ({ brush, onPick, onClose, glyphNames = [], shapeOf }) => {
  const t = useT(); const box = useTakesFocus();
  const [page, setPage] = useState(brush.motif ? 'patterns' : 'brushes'); const [own1, setOwn1] = useState(''); const known = glyphNames.includes(own1.trim());
  const [own, setOwn] = useState(() => listOwnBrushes());
  const drop = (b) => {
    const gone = listOwnBrushes().find(x => x.id === b.id);
    setOwn(removeOwnBrush(b.id));
    if (!gone) return;
    toast((tt) => (
      <span className="flex items-center gap-3">
        {t('Deleted “{n}”.', { n: gone.name })}
        <button type="button" className="font-semibold text-brand-600 dark:text-brand-400 hover:underline" onClick={() => { toast.dismiss(tt.id); saveOwnBrush(gone.name, gone); setOwn(listOwnBrushes()); }}>{t('Undo')}</button>
      </span>
    ), { duration: 10000 });
  };
  const tile = (b) => (
    <div key={b.id} className="relative group">
      <button type="button" onClick={() => onPick(b)} aria-pressed={brush.id === b.id} title={b.about || b.name} className={cn('w-full p-1.5 rounded-md border text-left', brush.id === b.id ? 'border-brand-500 bg-brand-50 dark:bg-brand-900/30' : 'border-gray-200 dark:border-gray-700 hover:border-brand-400')}>
        <BrushSample brush={b} shapeOf={shapeOf} className="text-gray-800 dark:text-gray-100" />
        <span className="block text-[11px] font-medium text-gray-700 dark:text-gray-200 truncate">{b.name}</span>
        {b.about && <span className="block text-[10px] leading-tight text-gray-500 dark:text-gray-400">{b.about}</span>}
      </button>
      {b.own && <button type="button" onClick={() => drop(b)} aria-label={t('Delete the brush {name}', { name: b.name })} title={t('Delete this brush')} className="absolute top-1 right-1 p-1 rounded text-gray-500 dark:text-gray-400 hover:text-red-600"><Trash2 size={12} /></button>}
    </div>
  );
  return (
    <div ref={box} tabIndex={-1} onKeyDown={escCloses(onClose)} className={cn(card, 'w-[26rem] max-w-full p-2.5 space-y-2 focus:outline-none')} role="dialog" aria-label={t('Brushes')}>
      <div className="flex items-center"><span className="flex-1 text-[12px] font-semibold text-gray-800 dark:text-gray-100">{t('Brushes')}</span><button type="button" onClick={onClose} aria-label={t('Close')} className="p-1 rounded text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"><X size={14} /></button></div>
      {own.length > 0 && <><p className="text-[10px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">{t('Your brushes')}</p><div className="grid grid-cols-2 gap-1.5">{own.map(tile)}</div></>}
      <div className="flex bg-gray-100 dark:bg-gray-800 p-0.5 rounded-md text-[12px]" role="tablist" aria-label={t('Brushes and patterns')} onKeyDown={tabKeys}>{[['brushes', t('Brushes')], ['patterns', t('Patterns')]].map(([id, text]) => <button key={id} type="button" role="tab" aria-selected={page === id} onClick={() => setPage(id)} className={cn('flex-1 py-1 rounded', page === id ? 'bg-white dark:bg-gray-950 shadow-sm font-medium text-brand-700 dark:text-brand-300' : 'text-gray-500 dark:text-gray-400')}>{text}</button>)}</div>
      <div className="grid grid-cols-2 gap-1.5">{(page === 'patterns' ? PATTERNS : BRUSHES).map(tile)}</div>
      {page === 'patterns' && glyphNames.length > 0 && (
        <form onSubmit={(e) => { e.preventDefault(); const n = own1.trim(); if (known) onPick({ ...PATTERNS[0], id: `pat-glyph-${n}`, name: n, motif: `glyph:${n}` }); }} className="space-y-1">
          <label className="block text-[11px] text-gray-500 dark:text-gray-400" htmlFor="own-motif">{t('Or repeat a shape you drew: the name of its glyph')}</label>
          <div className="flex gap-1.5"><input id="own-motif" value={own1} onChange={(e) => setOwn1(e.target.value)} list="own-motif-names" placeholder="A" className="flex-1 min-w-0 px-2 py-1 rounded-md border border-gray-200 dark:border-gray-700 bg-transparent text-[12px]" /><datalist id="own-motif-names">{glyphNames.slice(0, 400).map(n => <option key={n} value={n} />)}</datalist>
            <button type="submit" disabled={!known} className="px-2.5 rounded-md text-[11px] font-semibold bg-brand-600 text-white hover:bg-brand-700 disabled:opacity-40">{t('Use it')}</button></div>
        </form>
      )}
    </div>
  );
};

/** A trial on the user's own tablet: light, usual and hard strokes set what a brush takes as light and hard. */
const PenTrial = () => {
  const t = useT();
  const [feel, setFeel] = useState(penFeel); const [open, setOpen] = useState(false); const [says, setSays] = useState(''); const [marks, setMarks] = useState([]); const got = useRef([]);
  const at = (e) => { const b = e.currentTarget.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top, p: e.pressure }; };
  const down = (e) => { if (e.pointerType === 'mouse') { setSays(t('A mouse has no pressure. Use a stylus here.')); return; } e.currentTarget.setPointerCapture?.(e.pointerId); setMarks(m => [...m, [at(e)]]); };
  const move = (e) => { if (!e.buttons || e.pointerType === 'mouse') return; const q = at(e); got.current.push(q.p); setMarks(m => [...m.slice(0, -1), [...(m[m.length - 1] || []), q]]); };
  const done = () => { const f = measureFeel(got.current); if (!f) { setSays(t('Press a little lighter and a little harder too, then try again.')); return; } setFeel(setPenFeel(f)); setOpen(false); setSays(t('Your pen is set. Every brush with pressure uses it.')); };
  return (
    <div className="space-y-1.5 text-[11px] text-gray-600 dark:text-gray-300">
      <div className="flex items-center gap-2"><span className="flex-1">{feel ? t('Set to your own pen') : t('Strokes too thin or too thick from your pen?')}</span>
        <button type="button" onClick={() => { setOpen(o => !o); got.current = []; setMarks([]); setSays(''); }} className="text-brand-700 dark:text-brand-300 font-medium hover:underline">{open ? t('Cancel') : feel ? t('Set it again') : t('Set up my pen')}</button>
        {feel && <button type="button" onClick={() => { setPenFeel(null); setFeel(null); setSays(''); }} className="hover:underline">{t('Reset')}</button>}</div>
      {open && <><p>{t('Write here with your stylus: some strokes lightly, some as usual, some hard.')}</p>
        <svg onPointerDown={down} onPointerMove={move} className="w-full h-24 rounded-md border border-dashed border-gray-300 dark:border-gray-600 touch-none text-gray-800 dark:text-gray-100">{marks.map((m, i) => m.slice(1).map((q, k) => <line key={`${i}:${k}`} x1={m[k].x} y1={m[k].y} x2={q.x} y2={q.y} stroke="currentColor" strokeWidth={0.5 + q.p * 8} strokeLinecap="round" />))}</svg>
        <button type="button" onClick={done} disabled={!marks.length} className="w-full py-1 rounded-md font-semibold bg-brand-600 text-white hover:bg-brand-700 disabled:opacity-40">{t('Done')}</button></>}
      {says && <p role="status" className="text-brand-700 dark:text-brand-300">{says}</p>}
    </div>
  );
};

const Settings = ({ brush, onChange, onClose, shapeOf }) => {
  const t = useT(); const box = useTakesFocus();
  const [name, setName] = useState(''); const [saved, setSaved] = useState(''); const [failed, setFailed] = useState(false);
  const [asked, setAsked] = useState(null); // the brush whose name is taken, until Replace is pressed
  const set = (patch) => { setSaved(''); onChange({ ...brush, ...patch }); };
  const base = BRUSHES.find(b => b.id === brush.id) || PATTERNS.find(b => b.id === brush.id) || listOwnBrushes().find(b => b.id === brush.id);
  const changed = base && JSON.stringify(cleanBrush(base)) !== JSON.stringify(cleanBrush(brush));
  const save = (e) => {
    e.preventDefault(); setSaved(''); setFailed(false);
    const there = ownBrushNamed(name);
    if (there && there.id !== brush.id && there.id !== asked?.id) { setAsked(there); return; }
    setAsked(null);
    const made = saveOwnBrush(name, brush); if (made) { onChange(made); setSaved(made.name); setName(''); } else setFailed(true);
  };
  return (
    <div ref={box} tabIndex={-1} onKeyDown={escCloses(onClose)} className={cn(card, 'w-80 max-w-full p-3 space-y-3 focus:outline-none')} role="dialog" aria-label={t('Brush settings')}>
      <div className="flex items-center gap-2">
        <span className="flex-1 text-[12px] font-semibold text-gray-800 dark:text-gray-100 truncate">{brush.name}</span>
        {changed && <button type="button" onClick={() => onChange(base)} className="text-[11px] text-brand-700 dark:text-brand-300 hover:underline">{t('Put back')}</button>}
        <button type="button" onClick={onClose} aria-label={t('Close')} className="p-1 rounded text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"><X size={14} /></button>
      </div>
      <BrushSample brush={brush} shapeOf={shapeOf} size={14} className="h-16 rounded-md bg-gray-50 dark:bg-gray-950 text-gray-900 dark:text-gray-100" />
      {brush.motif && <Slider label={t('Room between')} title={t('Room between the repeats of the pattern; below 0 they overlap')} value={brush.gap || 0} min={-50} max={200} onChange={v => set({ gap: v })} />}
      {!brush.motif && <><Group title={t('Tip')}>
        <Slider label={t('Thinnest side')} title={t('How thin the tip is, as a share of its width: 100% is as wide as long')} value={brush.thin} min={4} onChange={v => set({ thin: v })} />
        <Slider label={t('Angle')} title={t('Which way the tip’s long side points')} value={brush.angle} min={-90} max={90} unit="°" onChange={v => set({ angle: v })} />
        <Choice label={t('Turning')} title={t('Held at one angle, turning with the line, or following how a stylus leans')} value={brush.turn} options={[['stay', t('Held')], ['line', t('With line')], ['pen', t('Stylus')]]} onChange={v => set({ turn: v })} />
        <Slider label={t('Corners')} title={t('0% is a sharp-edged tip, 100% an oval one')} value={brush.edge} onChange={v => set({ edge: v })} />
        <Slider label={t('Rough edge')} title={t('How uneven the edge of the ink is')} value={brush.rough} onChange={v => set({ rough: v })} />
      </Group>
      <Group title={t('Pressure and speed')}>
        <Slider label={t('Pressure')} title={t('How much pressing a stylus changes the width. A mouse has no pressure and paints at full width.')} value={brush.pressure} onChange={v => set({ pressure: v })} />
        <Slider label={t('Thinnest')} title={t('The width at the lightest touch')} value={brush.least} min={2} off={!brush.pressure} onChange={v => set({ least: v })} />
        <Slider label={t('Soft to firm')} title={t('Below 0 a light touch already paints wide; above 0 you have to press')} value={brush.feel} min={-100} unit="" off={!brush.pressure} onChange={v => set({ feel: v })} />
        <Slider label={t('Thin when quick')} title={t('Quick parts of a stroke grow thinner; works with a mouse too')} value={brush.speed} onChange={v => set({ speed: v })} />
        <Slider label={t('Swell downwards')} title={t('Strokes going down are thicker than those going up or across; works with a mouse too')} value={brush.swell} max={95} onChange={v => set({ swell: v })} />
      </Group>
      <Group title={t('Ends')}>
        <Slider label={t('Thin start')} value={brush.start} onChange={v => set({ start: v })} />
        <Slider label={t('Thin finish')} value={brush.end} onChange={v => set({ end: v })} />
        <Choice label={t('Shape')} title={t('For a tip that never changes; other tips leave their own shape')} value={brush.cap} options={[['round', t('Round')], ['butt', t('Flat')], ['square', t('Square')]]} onChange={v => set({ cap: v })} />
      </Group>
      <PenTrial /></>}
      <form onSubmit={save} className="flex gap-1.5">
        <input value={name} onChange={(e) => { setName(e.target.value); setAsked(null); setFailed(false); }} maxLength={40} placeholder={t('Save as a brush of your own')} aria-label={t('Name for this brush')} className="flex-1 min-w-0 px-2 py-1 rounded-md border border-gray-200 dark:border-gray-700 bg-transparent text-[12px]" />
        <button type="submit" disabled={!name.trim()} className="px-2.5 rounded-md text-[11px] font-semibold bg-brand-600 text-white hover:bg-brand-700 disabled:opacity-40">{asked ? t('Replace') : t('Save')}</button>
      </form>
      {asked && <p role="alert" className="text-[11px] text-amber-700 dark:text-amber-400">{t('You already have a brush called “{name}”. Replace it, or choose another name.', { name: asked.name })}</p>}
      {failed && <p role="alert" className="text-[11px] text-red-600 dark:text-red-400">{t('The brush could not be kept: this browser’s storage is full or switched off.')}</p>}
      {saved && <p role="status" className="flex items-center gap-1 text-[11px] text-brand-700 dark:text-brand-300"><Check size={12} />{t('Saved “{name}” with your brushes', { name: saved })}</p>}
    </div>
  );
};

export const BrushPanel = ({ open, brush, onChange, onClose, glyphNames, shapeOf }) => (open === 'kinds'
  ? <Kinds brush={brush} glyphNames={glyphNames} shapeOf={shapeOf} onClose={onClose} onPick={(b) => { onChange(b); onClose(); }} />
  : open === 'settings' ? <Settings brush={brush} shapeOf={shapeOf} onChange={onChange} onClose={onClose} /> : null);
