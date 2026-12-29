// The sliders of the options bar. On a wide window a plain slider with its name beside it; where the bar is one row (a phone)
// a fat bar a finger can take anywhere, with the name and the value written inside it.

import React from 'react';
import { cn } from '../utils/utils';
import { useT } from '../fontlab/i18n';
import { atWidth, toWidth, widthByKey, widthRange } from './sliderScale';
import { still } from './still';

/**
 * @param {{ label: string, value: number, min?: number, max?: number, step?: number, onChange: Function, says?: string, spoken?: string, fat?: boolean, title?: string, wide?: string }} o
 *   `says`: what is written for the value (a word, a number); `spoken`: the same for a screen reader
 */
const Bar = ({ label, value, min = 0, max = 100, step = 1, onChange, onEnd, says = String(value), spoken = says, fat = false, long = false, name = label, title, wide = 'w-24', ...rest }) => {
  const input = <input type="range" min={min} max={max} step={step} value={Math.max(min, Math.min(max, value))} onChange={(e) => onChange(Number(e.target.value))} onPointerUp={onEnd} onKeyUp={onEnd} onBlur={onEnd} aria-label={name} aria-valuetext={spoken} {...rest}
    className={fat ? 'absolute inset-0 w-full h-full m-0 opacity-0 cursor-ew-resize touch-none' : cn(wide, 'shrink-0 accent-brand-600')} />;
  if (!fat) return <label className="flex items-center gap-1.5 shrink-0 text-[11px] text-gray-600 dark:text-gray-300" title={title}>{label && <span>{label}</span>}{input}{says && <span className="min-w-[2.6rem] text-gray-500 dark:text-gray-400 tabular-nums">{says}</span>}</label>;
  return (
    <span data-fat-slider className={cn('relative inline-block align-middle shrink-0 h-10 rounded-lg overflow-hidden bg-gray-100 dark:bg-gray-800 text-[11px] font-medium text-gray-700 dark:text-gray-100 focus-within:ring-2 focus-within:ring-brand-500', long ? 'w-[9.5rem]' : 'w-[7.75rem]')} title={title}>
      <span aria-hidden className="absolute inset-y-0 left-0 bg-brand-200 dark:bg-brand-700" style={{ width: `${(100 * (Math.max(min, Math.min(max, value)) - min)) / (max - min || 1)}%` }} />
      <span aria-hidden className="absolute inset-0 px-2.5 flex items-center justify-between gap-1 pointer-events-none"><span className="truncate">{label}</span><span className="tabular-nums shrink-0">{says}</span></span>
      {input}
    </span>
  );
};

const BarSlider = still(Bar);

/** How wide the brush or the eraser is: the slider goes from the least to the most the field takes, finely where it is thin. */
export const WidthSlider = ({ value, upm, least = 2, onChange, fat = false, name, title, wide = undefined }) => {
  const t = useT(); const { most } = widthRange(upm);
  const keys = (e) => { const to = e.altKey || e.ctrlKey || e.metaKey ? null : widthByKey(e.key, value, least, most); if (to === null) return; e.preventDefault(); if (to !== value) onChange(to); };
  return <BarSlider label={fat ? t('Width') : ''} name={name} title={title} fat={fat} wide={wide} min={0} max={200} value={atWidth(value, least, most)} says={fat ? String(Math.round(value)) : ''} spoken={String(Math.round(value))} onKeyDown={keys} onChange={(v) => onChange(toWidth(v, least, most))} />;
};

export default BarSlider;
