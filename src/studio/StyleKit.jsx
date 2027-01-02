// The kit of the style, where one draws: its brushes, tools and finishes, each one press ("Stems and bowls", "Thin strokes", "Ink in the
// corners"). In the Tool tab it is the first panel, with what each step is for; while that is folded away the steps stand in the row above
// the canvas; on a phone they are the first thing in the sheet of brushes.

import React from 'react';
import { Check } from 'lucide-react';
import { cn } from '../utils/utils';
import { useT } from '../fontlab/i18n';
import { Panel } from './ui';
import { TOOLS } from './tools';
import { BrushSample } from './BrushPicker';

const Picture = ({ s, className }) => { if (s.brush) return <BrushSample brush={s.brush} size={13} className={className} />; const Icon = s.tool && TOOLS.find(x => x.id === s.tool.id)?.icon; return <span aria-hidden="true" className={cn('flex items-center justify-center', className)}>{Icon ? <Icon size={16} /> : <span className={cn('h-4 w-4 flex items-center justify-center rounded border', s.on ? 'bg-brand-600 border-brand-600 text-onpress' : 'border-gray-400 dark:border-gray-500')}>{s.on && <Check size={12} strokeWidth={3} />}</span>}</span>; };

/** The steps, each with its picture, its name and what it is for. */
export const KitSteps = ({ kit, sheet = false, onDone = null }) => {
  const t = useT();
  return <div data-kit className={cn('space-y-1', !sheet && '-mx-1')}>{kit.steps.map(s => (
    <button key={s.id} type="button" data-kit-step={s.id} aria-pressed={s.on} onClick={() => { s.press(); if (!s.design) onDone?.(); }} className={cn('w-full flex items-start gap-2 p-1.5 rounded-lg border text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500', s.on ? 'border-brand-500 bg-brand-50 dark:bg-brand-900/30' : 'border-gray-200 dark:border-gray-700 hover:border-brand-400')}>
      <Picture s={s} className="!w-14 !h-7 shrink-0 text-gray-800 dark:text-gray-100" />
      <span className="min-w-0 flex-1"><span className="block text-xs leading-4 font-semibold text-gray-900 dark:text-gray-100">{t(s.name)}</span><span className="block mt-0.5 text-[11px] leading-[14px] text-gray-600 dark:text-gray-300">{t(s.for)}</span></span>
    </button>))}</div>;
};
export const KitPanel = ({ kit }) => <Panel id="tool-kit" title={kit.title}><KitSteps kit={kit} /></Panel>;

/** The same steps by name, in the row above the canvas. */
export const KitRow = ({ kit }) => {
  const t = useT();
  return <div role="group" aria-label={kit.title} data-kit className="flex items-center gap-1 shrink-0">{kit.steps.map(s => (
    <button key={s.id} type="button" data-kit-step={s.id} aria-pressed={s.on} title={t(s.for)} onClick={s.press} className={cn('h-7 px-2 rounded-md text-[11px] font-medium whitespace-nowrap flex items-center gap-1', s.on ? 'bg-brand-100 text-brand-800 dark:bg-brand-800 dark:text-white' : 'text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800')}>{s.design && s.on && <Check size={12} strokeWidth={3} aria-hidden="true" />}{t(s.name)}</button>))}</div>;
};
