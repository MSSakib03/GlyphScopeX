// New font, third column: its name, what to begin from, and a line for each thing that is settled already, which opens the page where it can be changed.

import React from 'react';
import { ChevronDown } from 'lucide-react';
import { cn, plural } from '../utils/utils';
import { useT } from '../fontlab/i18n';
import Settled from './NewFontPages';
import { darkBtn, fieldBox, ring } from './frontUi';

const WAYS = [['draw', 'Empty canvas'], ['pictures', 'Photos of letters'], ['sheet', 'A scanned page'], ['svg', 'SVG files'], ['copy', 'A font']];

/** The button that makes the font, here or at the foot of a small screen. */
const Create = ({ f, className }) => { const t = useT(); const draws = f.begin === 'empty' && !f.start; return <button type="button" data-create onClick={f.create} disabled={f.busy || !f.cps.length || !!f.lacks} className={cn(darkBtn, 'h-12', className)}>{t(f.busy ? 'Making the font…' : draws ? 'Create and draw' : 'Create the font')}</button>; };

/** The same with what it still waits for over it, if anything. */
export const Foot = ({ f, className }) => { const t = useT(); return <div className={className}>{f.lacks && <p role="status" className="mb-2 text-note text-ink/75">{t(f.lacks)}</p>}<Create f={f} className="w-full" /></div>; };

/** `lines`: [id, name, what is settled] each; `page`: the one that is open, in its place under its line. */
const SetUpColumn = ({ f, at, lines, page, onPage, onOpenFonts, foot = true }) => {
  const t = useT(); const way = f.begin === 'empty' ? f.start || 'draw' : f.begin; const small = cn('h-[30px] [@media(pointer:coarse)]:h-9 min-w-0 rounded-md border border-edge bg-paper text-note text-ink', ring);
  const choose = (id) => { if (id === 'svg' || id === 'copy') { f.setBegin(id); f.setStart(null); } else { f.setBegin('empty'); f.setStart(id === 'draw' ? null : id); } };
  const beside = { // (what a way still asks for stands on its own line)
    svg: <label className={cn(small, 'inline-flex items-center px-2.5 font-medium cursor-pointer has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ink')}>{f.svgs.length ? plural(f.svgs.length, 'file') : t('Choose…')}<input type="file" multiple accept=".svg" aria-label={t('Choose SVG files')} className="sr-only" onChange={(e) => { const files = [...(e.target.files || [])]; e.target.value = ''; f.chooseSvgs(files); }} /></label>,
    copy: f.fontList.length ? <select value={f.baseId} onChange={e => f.setBaseId(e.target.value)} aria-label={t('Font to copy from')} className={cn(small, 'w-[150px] px-1.5')}><option value="">{t('Pick one…')}</option>{f.fontList.map(x => <option key={x.id} value={String(x.id)}>{x.name}</option>)}</select>
      : onOpenFonts && <label className={cn(small, 'inline-flex items-center px-2.5 font-medium cursor-pointer has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ink')}>{t('Open it…')}<input type="file" accept=".ttf,.otf,.woff,.woff2,.ttc,.otc" multiple className="sr-only" onChange={onOpenFonts} /></label>,
  };
  return (
    <div className="h-full min-h-0 flex flex-col">
      <div className="flex-1 min-h-0 lg:overflow-y-auto quiet-scrollbar lg:pl-5 lg:pr-3 pb-3">
        <label className="block"><span className="block mb-1.5 text-note text-quiet">{t('Name')}</span><input value={f.family} onChange={e => f.setFamily(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing && !f.busy && f.cps.length && !f.lacks) f.create(); }} aria-label={t('Name of the font')} placeholder="Untitled" className={cn(fieldBox, 'h-10')} /></label>
        <div role="radiogroup" aria-label={t('Start from')} className="mt-3.5"><span className="block mb-0.5 text-note text-quiet">{t('Start from')}</span>
          {WAYS.map(([id, name]) => { const on = way === id; return <div key={id} className="flex items-center gap-2 h-8 [@media(pointer:coarse)]:h-11"><label className={cn('flex-1 h-full min-w-0 flex items-center gap-3 text-row text-ink cursor-pointer', on && 'font-semibold')}><input type="radio" name="begin" checked={on} onChange={() => choose(id)} className={cn('appearance-none w-[17px] h-[17px] shrink-0 rounded-full bg-paper', ring, 'focus-visible:ring-offset-2 focus-visible:ring-offset-paper', on ? 'border-[5px] border-press' : 'border-[1.5px] border-quiet/60')} />{t(name)}</label>{on && beside[id]}</div>; })}
        </div>
        <ul className="mt-2.5 border-t border-line">
          {lines.map(([id, name, value]) => { const open = page === id; return <li key={id} className="border-b border-line"><button type="button" data-page={id} aria-expanded={open} aria-controls={`set-${id}`} onClick={(e) => { onPage(open ? null : id); const li = e.currentTarget.parentElement; if (!open) requestAnimationFrame(() => li.scrollIntoView({ block: 'start', behavior: 'smooth' })); }} className={cn('w-full flex items-center gap-2 h-[33px] [@media(pointer:coarse)]:h-11 text-sm text-left rounded', ring)}><span className="shrink-0 text-quiet">{t(name)}</span><span className="min-w-0 flex-1 truncate text-right font-medium text-ink">{value}</span><ChevronDown size={15} aria-hidden="true" className={cn('shrink-0 text-quiet transition-transform', open && 'rotate-180')} /></button>{open && <div id={`set-${id}`} className="pt-2 pb-5"><Settled id={id} f={f} script={at} /></div>}</li>; })}
        </ul>
      </div>
      {foot && <Foot f={f} className="shrink-0 px-5 pt-2 pb-4" />}
    </div>
  );
};
export default SetUpColumn;
