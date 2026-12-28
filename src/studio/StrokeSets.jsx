// Small controls that change strokes together, beside the Brush's and the Stroke tool's own: the stroke painted last goes
// along with the Brush's sliders, one Smooth slider for a stroke or its whole letter, strokes painted with an earlier form
// of the brush in hand, strokes whose outline was changed by hand made strokes again, and how much a nib turns with the line.

import React, { useEffect, useMemo, useState } from 'react';
import { RefreshCw, Undo2 } from 'lucide-react';
import { cn } from '../utils/utils';
import { useT } from '../fontlab/i18n';
import { canSmooth, earlierStrokes, smoothOf, smoothOfAll } from '../fontlab/engine/strokeSets';
import { leansWithPen, turning, withLean, withTurning } from './brushMore';

const say = 'text-[11px] text-gray-500 dark:text-gray-400';
const press = 'flex items-center gap-1 h-7 max-md:h-10 pointer-coarse:h-10 px-2 rounded-md text-[11px] font-medium text-brand-700 dark:text-brand-300 hover:bg-brand-50 dark:hover:bg-gray-800 disabled:opacity-40 shrink-0';

/** "And the last stroke": while it is on, the Brush's width, steadiness and brush change the stroke painted last as well. */
export const LastStrokeToo = ({ on, onChange, short = false }) => {
  const t = useT();
  return <label data-last-too className={cn('flex items-center gap-1 shrink-0 max-md:min-h-10', say)} title={t('The width, the steadiness and the brush you set here change the stroke you painted last, too')}><input type="checkbox" checked={!!on} onChange={(e) => onChange(e.target.checked)} className="accent-brand-600" />{t(short ? 'Last stroke too' : 'Change the last stroke too')}</label>;
};

/** How much shake is taken out of the chosen stroke, or of every stroke of the letter. `onChange(level, all)`, level 0 to 20. */
export const SmoothSlider = ({ item, items, upm, all, onAll, onChange, className }) => {
  const t = useT(); const every = smoothOfAll(items, upm); const whole = (all || !item) && every.n > 0; const level = whole ? every.level : smoothOf(item, upm); const none = whole ? !every.n : !canSmooth(item);
  return (
    <span data-stroke-smooth className={cn('flex items-center gap-1.5 shrink-0 max-md:min-h-10', say, className)}>
      <label className="flex items-center gap-1.5" title={t('How much of the hand’s shake is taken out. At 0 the line is as the hand drew it, and you can always come back to that.')}>{t('Smooth')}
        <input type="range" min={0} max={20} value={level} disabled={none} onChange={(e) => onChange(Number(e.target.value), whole)} className="w-20 max-md:h-10 accent-brand-600 disabled:opacity-40" /></label>
      {every.n > 1 && item && <label data-smooth-all className="flex items-center gap-1" title={t('The slider smooths all {n} strokes of this letter', { n: every.n })}><input type="checkbox" checked={!!all} onChange={(e) => onAll(e.target.checked)} className="accent-brand-600" />{t('Whole letter')}</label>}
      {(whole ? every.level > 0 || every.mixed : level > 0) && <button type="button" data-as-drawn onClick={() => onChange(0, whole)} title={t(whole ? 'Every stroke of this letter as the hand drew it' : 'The stroke as the hand drew it')} className={press}><Undo2 size={13} />{t('As drawn')}</button>}
    </span>
  );
};

/** Strokes that were painted with the brush in hand as it was earlier: they stay as they are until they are updated here. */
export const EarlierStrokes = ({ project, brush, gid, onUpdate }) => {
  const t = useT(); const [seen, setSeen] = useState(null);
  // (the whole font is looked through a moment after the brush was last changed, not at each step of a slider)
  useEffect(() => { const id = setTimeout(() => setSeen({ brush, of: project.glyphs, ...earlierStrokes(project, brush, gid) }), 250); return () => clearTimeout(id); }, [project.glyphs, brush, gid]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!seen?.all) return null; const stale = seen.brush !== brush || seen.of !== project.glyphs; const n = seen.gids.length;
  return (
    <div data-earlier-strokes className="rounded-md border border-gray-200 dark:border-gray-700 px-2 py-1.5 text-[11px] text-gray-600 dark:text-gray-300">
      <p className="leading-snug">{t(seen.all === 1 ? '1 stroke was painted with this brush as it was before. It stays so until you update it.' : '{n} strokes in {m} were painted with this brush as it was before. They stay so until you update them.', { n: seen.all, m: n === 1 ? '1 letter' : `${n} letters` })}</p>
      <div className="flex flex-wrap items-center gap-1 -ml-2">
        {seen.here > 0 && <button type="button" data-update="letter" disabled={stale} onClick={() => onUpdate('glyph', seen)} className={press}><RefreshCw size={12} />{t('This letter')}</button>}
        {(n > 1 || !seen.here) && <button type="button" data-update="font" disabled={stale} onClick={() => onUpdate('font', seen)} className={press}><RefreshCw size={12} />{t('Whole font')}</button>}
      </div>
    </div>
  );
};

/** Strokes of this letter whose outline was changed by hand: they can be strokes again. */
export const WakeStrokes = ({ count, onWake }) => {
  const t = useT(); if (!count) return null;
  return <button type="button" data-wake-strokes onClick={onWake} title={t('The outline was changed by hand, so it is no stroke any more. This puts back what was painted: it can be bent and widened again. Your changes to the outline go; Undo brings them back.')} className={press}><Undo2 size={13} />{t(count === 1 ? 'Make it a stroke again' : 'Make {n} strokes again', { n: count })}</button>;
};

/** One slider for how the pen is held: the nib keeps its angle, or turns so that it always lies across the line, or anything between. */
export const TurningSlider = ({ brush, onChange }) => {
  const t = useT(); const v = Math.round(turning(brush) * 100); const lean = useMemo(() => leansWithPen(brush), [brush]);
  return (
    <div data-turning className="pt-1 space-y-1">
      <label className="block text-[11px] text-gray-600 dark:text-gray-300" title={t('At the left the nib keeps its angle, as a pen in the hand does: thick one way, thin the other. At the right it turns with the stroke: one thickness, whichever way it goes.')}>{t('How the pen is held')}
        <input type="range" min={0} max={100} step={5} value={v} onChange={(e) => onChange(withTurning(brush, Number(e.target.value) / 100))} aria-valuetext={v === 0 ? t('Keeps its angle') : v === 100 ? t('Turns with the stroke') : `${v}%`} className="block w-full mt-0.5 max-md:h-10 accent-brand-600" />
        <span className="flex justify-between text-[11px] leading-tight text-gray-500 dark:text-gray-400"><span>{t('Keeps its angle')}</span><span>{t('Turns with the stroke')}</span></span></label>
      <label className={cn('flex items-center gap-1.5 max-md:min-h-10', say)} title={t('The nib turns as a stylus that knows its lean is turned; with a mouse or a finger it keeps its angle')}><input type="checkbox" data-pen-lean checked={lean} onChange={(e) => onChange(withLean(brush, e.target.checked))} className="accent-brand-600" />{t('Follow how a stylus leans')}</label>
    </div>
  );
};
