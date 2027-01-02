// Choosing a brush and setting it up: the two buttons in the drawing window's options, the picker
// (BrushPicker.jsx) and the settings with a stroke that follows every change. A brush of the second
// engine is set with the nib dial (NibDial.jsx): its angle, width, thickness and how the pen is held;
// one of the first engine keeps its own sliders. On a phone both are sheets from the bottom.

import React, { useContext, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { SlidersHorizontal, X, Check } from 'lucide-react';
import { cn } from '../utils/utils';
import { useT } from '../fontlab/i18n';
import { cleanBrush, isNewBrush, knowsBarrel, measureFeel, penFeel, setPenFeel, ownBrushNamed, saveOwnBrush } from '../fontlab/engine/brushes';
import { radioKeys, useTakesFocus } from './tools';
import { Panel } from './ui';
import { endName, endOf } from './brushMore';
import { widthRange } from './sliderScale';
import BrushPicker, { BrushSample } from './BrushPicker';
import NibDial, { NibMark } from './NibDial';
import { BrushAdvanced, EndsAndSide, WidthGraph } from './BrushExtras';
import { OWN_BRUSHES, brushAsMade, hasFlatNib, nibAngle, penWay, withNib } from './brushList';
import { EarlierStrokes, TurningSlider } from './StrokeSets';
import { turning } from './brushMore';
import { FontNow, still } from './still';

export { BrushSample };

const choiceKeys = radioKeys();
/** Esc in an open panel closes it, and nothing else. */
const escCloses = (onClose) => (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(); } };

const SliderOf = ({ label, title, value, min = 0, max = 100, unit = '%', onChange, off }) => (
  <label className={cn('flex items-center gap-2 text-[11px] text-gray-600 dark:text-gray-300 max-md:min-h-10', off && 'opacity-50')} title={title}>
    <span className="w-24 shrink-0">{label}</span>
    <input type="range" min={min} max={max} value={Math.max(min, Math.min(max, value))} disabled={off} onChange={(e) => onChange(Number(e.target.value))} className="flex-1 min-w-0 max-md:h-10 accent-brand-600" />
    <span className="w-10 shrink-0 text-right tabular-nums text-gray-500 dark:text-gray-400">{value}{unit}</span>
  </label>
);
const Slider = still(SliderOf);
const Choice = ({ label, title, value, options, onChange }) => (
  <div className="flex items-center gap-2 text-[11px] text-gray-600 dark:text-gray-300" title={title} role="radiogroup" aria-label={label}>
    <span className="w-24 shrink-0">{label}</span>
    <div className="flex-1 min-w-0 flex bg-gray-100 dark:bg-gray-800 p-0.5 rounded-md" onKeyDown={choiceKeys}>
      {options.map(([id, text, about], i) => <button key={id} type="button" role="radio" aria-checked={value === id} title={about} tabIndex={value === id || (!i && !options.some(o => o[0] === value)) ? 0 : -1} onClick={() => onChange(id)} className={cn('flex-1 px-1.5 py-0.5 max-md:min-h-9 rounded leading-tight', value === id ? 'bg-white dark:bg-gray-950 shadow-sm font-semibold text-brand-700 dark:text-brand-300' : 'text-gray-500 dark:text-gray-400')}>{text}</button>)}
    </div>
  </div>
);
const Group = ({ title, children }) => <fieldset className="min-w-0 space-y-1.5"><legend className="text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400 mb-1">{title}</legend>{children}</fieldset>;

const card = 'pointer-events-auto rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-xl min-h-0 max-h-[34rem] overflow-y-auto'; // (as high as the canvas has room under the bar)

/**
 * The two buttons in the options bar: the brush in hand (opens the picker) and its settings. For a brush
 * with a nib that has an edge the second shows that nib at its angle, with the angle beside it.
 */
export const BrushButtons = ({ brush, open, onOpen, shapeOf, slim = false, roomy = true }) => {
  const t = useT(); const flat = hasFlatNib(brush);
  const btn = (on) => cn('flex items-center gap-1.5 h-7 px-2 rounded-md text-[11px] font-medium shrink-0', on ? 'bg-brand-100 text-brand-800 dark:bg-brand-800 dark:text-white' : 'text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800');
  return (
    <>
      <button type="button" data-brush-button aria-haspopup="dialog" aria-expanded={open === 'kinds'} onClick={() => onOpen(open === 'kinds' ? null : 'kinds')} title={t('Choose another brush')} className={btn(open === 'kinds')}><BrushSample brush={brush} shapeOf={shapeOf} className="!w-14 !h-5" /><span className={cn(roomy ? 'max-w-[9rem]' : 'max-w-[6.5rem]', 'truncate', slim && 'sr-only')}>{brush.name}</span></button>
      {flat
        ? <button type="button" data-nib-button aria-haspopup="dialog" aria-expanded={open === 'settings'} onClick={() => onOpen(open === 'settings' ? null : 'settings')} aria-label={t('The nib: {n}° from the baseline. Change its angle, width and thickness', { n: nibAngle(brush) })} title={t('The nib: its angle, width and thickness')} className={btn(open === 'settings')}><NibMark angle={nibAngle(brush)} thinness={brush.nib.thinness} off={penWay(brush) === 'line'} /><span className="tabular-nums">{nibAngle(brush)}°</span></button>
        : <button type="button" aria-haspopup="dialog" aria-expanded={open === 'settings'} onClick={() => onOpen(open === 'settings' ? null : 'settings')} title={t('Shape, edge, pressure and ends of this brush')} aria-label={t('Brush settings')} className={btn(open === 'settings')}><SlidersHorizontal size={14} /></button>}
    </>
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
        <button type="button" onClick={done} disabled={!marks.length} className="w-full py-1 rounded-md font-semibold bg-brand-600 text-onpress hover:bg-press/85 disabled:opacity-40">{t('Done')}</button></>}
      {says && <p role="status" className="text-brand-700 dark:text-brand-300">{says}</p>}
    </div>
  );
};

/** What a stylus does with this brush, in a line; null when it does nothing. */
const stylusSays = (b) => {
  const moves = b.moves || []; const press = moves.some(m => m.from === 'pressure'); const lean = moves.some(m => m.from === 'tilt' || m.from === 'twist');
  if (knowsBarrel() && hasFlatNib(b) && penWay(b) !== 'line') return press ? 'Pressing a stylus makes the stroke thicker, and turning it in the hand turns the nib.' : 'Turning the stylus in the hand turns the nib.';
  return press && lean ? 'Pressing a stylus makes the stroke thicker, and the nib follows how it leans.' : press ? 'Pressing a stylus makes the stroke thicker.' : lean ? 'The nib follows how a stylus leans.' : null;
};

// On a low window (a laptop) the settings stand in two columns, so that all of them are in sight without a scroll.
const LOW_WIDE = '[@media(max-height:900px)_and_(min-width:1024px)]:w-[36rem]';
const Columns = ({ left, right, end, sheet }) => (
  <div className={cn('space-y-3', !sheet && '[@media(max-height:900px)_and_(min-width:1024px)]:space-y-0 [@media(max-height:900px)_and_(min-width:1024px)]:grid [@media(max-height:900px)_and_(min-width:1024px)]:grid-cols-2 [@media(max-height:900px)_and_(min-width:1024px)]:gap-x-4')}>
    <div className="min-w-0 space-y-3">{left}</div>
    <div className="min-w-0 space-y-3">{right}{end}</div>
  </div>
);

/** The settings of a brush of the second engine: the nib. `end`: what stands under them. */
/** (the font from around it where the settings are kept still: only this line looks through it at every stroke) */
const Earlier = ({ project, ...rest }) => { const now = useContext(FontNow); const font = project || now; return font && <EarlierStrokes project={font} {...rest} />; };
const NibSettings = ({ brush, onChange, size, onSize, upm, sheet, end, stroke = null, onNibs = null, onAllJoins = null, project = null, gid = -1, onUpdate = null, panels = false }) => {
  const t = useT(); const flat = hasFlatNib(brush); const says = stylusSays(brush);
  const { least, most } = widthRange(upm);
  const earlier = onUpdate && <Earlier project={project} brush={brush} gid={gid} onUpdate={onUpdate} />;
  if (panels) return <>
    <Panel id="tool-nib" title="Nib" summary={flat ? `${nibAngle(brush)}°` : ''}><div className="space-y-2.5">
      {flat && <NibDial size={104} angle={nibAngle(brush)} thinness={brush.nib.thinness} off={turning(brush) >= 1} onChange={v => onChange(withNib(brush, { angle: v }))} onThinness={brush.nib.shape === 'poly' ? null : v => onChange(withNib(brush, { thinness: v }))} />}
      <div className="space-y-1.5">
        {onSize && <Slider label={t('Width')} title={t('How wide the nib is: the thickest a stroke gets. Also [ and ] while drawing')} value={Math.round(size)} min={least} max={Math.max(most, Math.round(size))} unit="" onChange={onSize} />}
        <Slider label={t('Nib thickness')} title={t('The nib’s short side as a share of its width: the thinnest a stroke gets. 100% is a tip as thick as it is wide')} value={Math.round(brush.nib.thinness * 100)} min={2} onChange={v => onChange(withNib(brush, { thinness: v / 100 }))} />
        {brush.stamp == null && <Slider label={t('Thin the joins')} title={t('Where two strokes meet, each gets thinner, so the join does not clot. 0 leaves them as drawn.')} value={Math.round((Number(brush.thinJoins) || 0) * 100)} onChange={v => onChange({ ...brush, thinJoins: v > 0 ? v / 100 : undefined })} />}
        {brush.stamp == null && onAllJoins && <button type="button" data-all-joins onClick={() => onAllJoins(Number(brush.thinJoins) || 0)} title={t('Every stroke of the font that can still be changed gets this much thinning at its joins, and so does what is painted from now on')} className="block text-left text-[11px] text-brand-700 dark:text-brand-300 hover:underline max-md:min-h-10">{t('Use this in the whole font')}</button>}
        {brush.stamp == null && <Slider label={t('Keep turns open')} title={t('In turns so tight that their inside would fill with ink the stroke gets thinner. 0 leaves them as drawn; a corner is never changed.')} value={Math.round((Number(brush.openTurns) || 0) * 100)} onChange={v => onChange({ ...brush, openTurns: v > 0 ? v / 100 : undefined })} />}
        {brush.stamp == null && <Slider label={t('Lighter round tops')} title={t('A bow looks heavier where it runs level than a stem of the same width. Here it gets this much narrower at its top and foot; about 10% is usual. A straight bar is never changed.')} value={Math.round((Number(brush.thinTops) || 0) * 100)} max={30} onChange={v => onChange({ ...brush, thinTops: v > 0 ? v / 100 : undefined })} />}
      </div>
      {flat && <TurningSlider brush={brush} onChange={onChange} />}
      {says && <><p className="text-[11px] leading-snug text-gray-500 dark:text-gray-400">{t(says)}</p><PenTrial /></>}
      {earlier}
    </div></Panel>
    {stroke && onNibs && <Panel id="tool-graph" title="Width along the stroke"><WidthGraph key={stroke.id} item={stroke} onChange={onNibs} /></Panel>}
    <Panel id="tool-ends" title="Ends and side" summary={t(endName(endOf(brush, 'exit')))} defaultOpen={false}><EndsAndSide bare brush={brush} onChange={onChange} /></Panel>
    <Panel id="tool-moves" title="Pressure, pace, texture" defaultOpen={false}><BrushAdvanced flat brush={brush} onChange={onChange} size={size} upm={upm} /></Panel>
  </>;
  return (
    <Columns sheet={sheet} end={end} left={<>
      {flat && <NibDial angle={nibAngle(brush)} thinness={brush.nib.thinness} off={turning(brush) >= 1} onChange={v => onChange(withNib(brush, { angle: v }))} onThinness={brush.nib.shape === 'poly' ? null : v => onChange(withNib(brush, { thinness: v }))} />}
      <Group title={t('Nib')}>
        {onSize && <Slider label={t('Width')} title={t('How wide the nib is: the thickest a stroke gets. Also [ and ] while drawing')} value={Math.round(size)} min={least} max={Math.max(most, Math.round(size))} unit="" onChange={onSize} />}
        <Slider label={t('Nib thickness')} title={t('The nib’s short side as a share of its width: the thinnest a stroke gets. 100% is a tip as thick as it is wide')} value={Math.round(brush.nib.thinness * 100)} min={2} onChange={v => onChange(withNib(brush, { thinness: v / 100 }))} />
        {brush.stamp == null && <Slider label={t('Thin the joins')} title={t('Where two strokes meet, each gets thinner, so the join does not clot. 0 leaves them as drawn.')} value={Math.round((Number(brush.thinJoins) || 0) * 100)} onChange={v => onChange({ ...brush, thinJoins: v > 0 ? v / 100 : undefined })} />}
        {brush.stamp == null && onAllJoins && <button type="button" data-all-joins onClick={() => onAllJoins(Number(brush.thinJoins) || 0)} title={t('Every stroke of the font that can still be changed gets this much thinning at its joins, and so does what is painted from now on')} className="block text-left text-[11px] text-brand-700 dark:text-brand-300 hover:underline max-md:min-h-10">{t('Use this in the whole font')}</button>}
        {brush.stamp == null && <Slider label={t('Keep turns open')} title={t('In turns so tight that their inside would fill with ink the stroke gets thinner. 0 leaves them as drawn; a corner is never changed.')} value={Math.round((Number(brush.openTurns) || 0) * 100)} onChange={v => onChange({ ...brush, openTurns: v > 0 ? v / 100 : undefined })} />}
        {brush.stamp == null && <Slider label={t('Lighter round tops')} title={t('A bow looks heavier where it runs level than a stem of the same width. Here it gets this much narrower at its top and foot; about 10% is usual. A straight bar is never changed.')} value={Math.round((Number(brush.thinTops) || 0) * 100)} max={30} onChange={v => onChange({ ...brush, thinTops: v > 0 ? v / 100 : undefined })} />}
      </Group>
      <EndsAndSide brush={brush} onChange={onChange} /></>}
    right={<>
      {earlier}
      {stroke && onNibs && <WidthGraph key={stroke.id} item={stroke} onChange={onNibs} />}
      {flat && <TurningSlider brush={brush} onChange={onChange} />}
      {says && <><p className="text-[11px] leading-snug text-gray-500 dark:text-gray-400">{t(says)}</p><PenTrial /></>}
      <BrushAdvanced brush={brush} onChange={onChange} size={size} upm={upm} /></>} />
  );
};

/** The settings of a brush of the first engine. */
const OldSettings = ({ brush, set, sheet, end, panels = false }) => {
  const t = useT();
  if (brush.motif) return <><Slider label={t('Room between')} title={t('Room between the repeats of the pattern; below 0 they overlap')} value={brush.gap || 0} min={-50} max={200} onChange={v => set({ gap: v })} />{end}</>;
  const tip = <>
      <Slider label={t('Tip thickness')} title={t('How thick the tip is, as a share of its length: 100% is a round or square one')} value={brush.thin} min={4} onChange={v => set({ thin: v })} />
      <Slider label={t('Angle')} title={t('Which way the tip’s long side points')} value={brush.angle} min={-90} max={90} unit="°" onChange={v => set({ angle: v })} />
      <Choice label={t('Turning')} title={t('Held at one angle, turning with the line, or following how a stylus leans')} value={brush.turn} options={[['stay', t('Held')], ['line', t('With line')], ['pen', t('Stylus')]]} onChange={v => set({ turn: v })} />
      <Slider label={t('Corners')} title={t('0% is a sharp-edged tip, 100% an oval one')} value={brush.edge} onChange={v => set({ edge: v })} />
      <Slider label={t('Rough edge')} title={t('How uneven the edge of the ink is')} value={brush.rough} onChange={v => set({ rough: v })} />
  </>;
  const ends = <>
      <Slider label={t('Thin start')} value={brush.start} onChange={v => set({ start: v })} />
      <Slider label={t('Thin finish')} value={brush.end} onChange={v => set({ end: v })} />
      <Choice label={t('Shape')} title={t('For a tip that never changes; other tips leave their own shape')} value={brush.cap} options={[['round', t('Round')], ['butt', t('Flat')], ['square', t('Square')]]} onChange={v => set({ cap: v })} />
  </>;
  const force = <>
      <Slider label={t('Pressure')} title={t('How much pressing a stylus changes the width. A mouse has no pressure and paints at full width.')} value={brush.pressure} onChange={v => set({ pressure: v })} />
      <Slider label={t('Light touch')} title={t('How wide the line is when you hardly press, as a share of its full width')} value={brush.least} min={2} off={!brush.pressure} onChange={v => set({ least: v })} />
      <Slider label={t('Soft to firm')} title={t('Below 0 a light touch already paints wide; above 0 you have to press')} value={brush.feel} min={-100} unit="" off={!brush.pressure} onChange={v => set({ feel: v })} />
      <Slider label={t('Thin when quick')} title={t('Quick parts of a stroke grow thinner; works with a mouse too')} value={brush.speed} onChange={v => set({ speed: v })} />
      <Slider label={t('Swell downwards')} title={t('Strokes going down are thicker than those going up or across; works with a mouse too')} value={brush.swell} max={95} onChange={v => set({ swell: v })} />
  </>;
  if (panels) return <><Panel id="tool-nib" title="Tip" summary={brush.name}><div className="space-y-2.5">{tip}</div></Panel><Panel id="tool-ends" title="Ends" defaultOpen={false}><div className="space-y-2.5">{ends}</div></Panel><Panel id="tool-moves" title="Pressure and speed" defaultOpen={false}><div className="space-y-2.5">{force}<PenTrial /></div></Panel></>;
  return <Columns sheet={sheet} end={end} left={<><Group title={t('Tip')}>{tip}</Group><Group title={t('Ends')}>{ends}</Group></>} right={<><Group title={t('Pressure and speed')}>{force}</Group><PenTrial /></>} />;
};

/** The brush as it is now kept under a name of one's own. */
const KeepBrush = ({ brush, onChange }) => {
  const t = useT();
  const [name, setName] = useState(''); const [saved, setSaved] = useState(''); const [failed, setFailed] = useState(false);
  const [asked, setAsked] = useState(null); // the brush whose name is taken, until Replace is pressed
  const save = (e) => {
    e.preventDefault(); setSaved(''); setFailed(false);
    const there = ownBrushNamed(name);
    if (there && there.id !== brush.id && there.id !== asked?.id) { setAsked(there); return; }
    setAsked(null);
    const made = saveOwnBrush(name, brush); if (made) { onChange(made); window.dispatchEvent(new Event(OWN_BRUSHES)); setSaved(made.name); setName(''); } else setFailed(true);
  };
  return (
    <div className="space-y-3">
        <form onSubmit={save} className="flex gap-1.5">
          <input value={name} onChange={(e) => { setName(e.target.value); setAsked(null); setFailed(false); }} maxLength={40} placeholder={t('Save as a brush of your own')} aria-label={t('Name for this brush')} className="flex-1 min-w-0 px-2 py-1 max-md:h-10 rounded-md border border-gray-200 dark:border-gray-700 bg-transparent text-xs" />
          <button type="submit" disabled={!name.trim()} className="px-2.5 rounded-md text-[11px] font-semibold bg-brand-600 text-onpress hover:bg-press/85 disabled:opacity-40">{asked ? t('Replace') : t('Save')}</button>
        </form>
        {asked && <p role="alert" className="text-[11px] text-amber-700 dark:text-amber-400">{t('You already have a brush called “{name}”. Replace it, or choose another name.', { name: asked.name })}</p>}
        {failed && <p role="alert" className="text-[11px] text-red-600 dark:text-red-400">{t('The brush could not be kept: this browser’s storage is full or switched off.')}</p>}
        {saved && <p role="status" className="flex items-center gap-1 text-[11px] text-brand-700 dark:text-brand-300"><Check size={12} />{t('Saved “{name}” with your brushes', { name: saved })}</p>}
    </div>
  );
};

/** Everything a brush can be told, as folding panels of the Tool tab. `size`, `onSize`: the width painted with. */
const Groups = ({ brush, onChange, shapeOf, glyphNames, script, size, onSize, upm, ...more }) => {
  const t = useT(); const base = brushAsMade(brush); const changed = base && JSON.stringify(cleanBrush(base)) !== JSON.stringify(cleanBrush(brush));
  return <>
    <Panel id="tool-brush" title="Brush" summary={brush.name}><BrushPicker panel script={script} brush={brush} glyphNames={glyphNames} shapeOf={shapeOf} onClose={() => {}} onPick={onChange} /></Panel>
    {isNewBrush(brush) ? <NibSettings panels brush={brush} onChange={onChange} size={size} onSize={onSize} upm={upm} {...more} /> : brush.motif ? <Panel id="tool-nib" title="Pattern"><OldSettings brush={brush} set={(patch) => onChange({ ...brush, ...patch })} /></Panel> : <OldSettings panels brush={brush} set={(patch) => onChange({ ...brush, ...patch })} />}
    <Panel id="tool-keep" title="Your own brush" defaultOpen={false}><div className="space-y-2">{changed && <button type="button" onClick={() => onChange(base)} className="text-[11px] font-medium text-brand-700 dark:text-brand-300 hover:underline">{t('Put “{n}” back as it was made', { n: brush.name })}</button>}<KeepBrush brush={brush} onChange={onChange} /></div></Panel>
  </>;
};

// (what a pattern of the font's own letters looks like is needed while it is drawn)
const StillGroups = still(Groups, (k, { brush }) => k === 'shapeOf' && !!brush.motif);
export const BrushGroups = ({ project = null, ...rest }) => <FontNow.Provider value={project}><StillGroups {...rest} /></FontNow.Provider>;

const Settings = ({ brush, onChange, onClose, shapeOf, size, onSize, upm, sheet, ...more }) => {
  const t = useT(); const box = useTakesFocus();
  const change = (next) => onChange(next); const base = brushAsMade(brush); const changed = base && JSON.stringify(cleanBrush(base)) !== JSON.stringify(cleanBrush(brush));
  const keep = <KeepBrush brush={brush} onChange={onChange} />;
  const body = (
    <div ref={box} tabIndex={-1} onKeyDown={escCloses(onClose)} role="dialog" aria-label={t('Brush settings')}
      className={cn('focus:outline-none', sheet ? 'fixed inset-x-0 bottom-0 z-[60] max-h-[78dvh] flex flex-col rounded-t-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-2xl' : cn(card, 'w-[22rem] max-w-full', !brush.motif && LOW_WIDE))}>
      {/* the stroke stays in sight while the rest is pushed up and down */}
      <div className={cn('z-10 bg-white dark:bg-gray-900 p-3 pb-2 space-y-2', sheet ? 'shrink-0 rounded-t-xl' : 'sticky top-0')}>
        <div className="flex items-center gap-2">
          <span className="flex-1 text-xs font-semibold text-gray-800 dark:text-gray-100 truncate">{brush.name}</span>
          {changed && <button type="button" onClick={() => change(base)} className="text-[11px] text-brand-700 dark:text-brand-300 hover:underline max-md:min-h-10 max-md:px-2">{t('Put back')}</button>}
          <button type="button" onClick={onClose} aria-label={t('Close')} title={`${t('Close')} (Esc)`} className={cn('flex items-center justify-center rounded text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200', sheet ? 'w-10 h-10 -m-1.5' : 'p-1')}><X size={sheet ? 18 : 14} /></button>
        </div>
        <BrushSample now brush={brush} shapeOf={shapeOf} size={14} className={cn('!h-14 rounded-md bg-gray-50 dark:bg-gray-950 text-gray-900 dark:text-gray-100')} />
      </div>
      <div className={cn('px-3 pb-3 space-y-3', sheet && 'flex-1 min-h-0 overflow-y-auto overscroll-contain pb-5')}>
        {isNewBrush(brush) ? <NibSettings brush={brush} onChange={change} size={size} onSize={onSize} upm={upm} sheet={sheet} end={keep} {...more} /> : <OldSettings brush={brush} set={(patch) => change({ ...brush, ...patch })} sheet={sheet} end={keep} />}
      </div>
    </div>
  );
  return sheet ? createPortal(<><div className="fixed inset-0 z-[59] bg-black/20" onClick={onClose} aria-hidden="true" />{body}</>, document.body) : body;
};

/**
 * What opens under the brush's buttons. `size`, `onSize`: the width painted with, set beside the nib;
 * `sheet`: on a phone, from the bottom.
 */
export const BrushPanel = ({ kit = null, script = undefined, open, brush, onChange, onClose, glyphNames, shapeOf, size, onSize, upm, sheet = false, ...more }) => (open === 'kinds'
  ? <BrushPicker kit={kit} script={script} brush={brush} glyphNames={glyphNames} shapeOf={shapeOf} sheet={sheet} onClose={onClose} onPick={(b) => { onChange(b); onClose(); }} />
  : open === 'settings' ? <Settings brush={brush} shapeOf={shapeOf} onChange={onChange} onClose={onClose} size={size} onSize={onSize} upm={upm} sheet={sheet} {...more} /> : null);
