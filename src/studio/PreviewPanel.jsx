// The Preview panel along the bottom (FontLab's Preview): a line of your own text set in the font
// as it is now, solid and large, with its features and kerning.

import React, { memo, useMemo, useRef, useState } from 'react';
import { ScanEye, ChevronDown, Contrast, Eye, PenTool, Pencil } from 'lucide-react';
import { cn } from '../utils/utils';
import { useT } from '../fontlab/i18n';
import { holdSolid } from './holdSolid';
import { columnSize, useStands } from './uprightText';
import { IconBtn, Popover } from './ui';
import { useLow } from './useDismiss';
import { paleLine } from './ghost';
import { useModels } from '../fontlab/models';
import { scriptOf } from '../fontlab/engine/scripts';
import { glyphOf, lacksIn, lettersOf, lineFor, showsGlyph, wordsHolding } from './wordBank';

/** Ways to look at the same line with fresh eyes. */
const VIEWS = [
  { id: 'blur', name: 'Blurred', about: 'Dark spots and gaps stand out' },
  { id: 'down', name: 'Upside down', about: 'Shapes instead of letters' },
  { id: 'mirror', name: 'Mirrored', about: 'A lean shows at once' },
  { id: 'sizes', name: 'Small sizes', about: 'As in text, on screen and in print' },
  { id: 'page', name: 'A page of text', about: 'Is the grey even?' },
];
const TINY = [32, 24, 18, 14, 12, 10, 8];

/**
 * The line as letters: the one in hand stands out, a click on any of them opens it. A click beside the letters, or Enter, types in the line.
 * (Every letter is a span of the same font and size: the browser still joins and shapes them as one text.)
 */
const LetterLine = ({ line, project, gid, onOpen, onType, style, className, columns = false }) => {
  const t = useT(); const g = project?.glyphs[gid]; const parts = useMemo(() => lettersOf(line), [line]);
  const open = (e) => { const i = e.target.closest?.('[data-at]')?.dataset.at; const to = i === undefined || !onOpen ? -1 : glyphOf(project, parts[i]); if (to > 0 && to !== gid) onOpen(to); else if (i === undefined || !onOpen) onType(); };
  return (
    <div role="button" tabIndex={0} aria-label={`${t('Preview text')}: ${line}. ${t('Click a letter to open it, or beside the letters to type')}`} data-letter-line dir="auto" onClick={open} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onType(); } }}
      data-columns={columns || undefined} className={cn('h-full cursor-text', columns ? 'min-w-full overflow-y-auto no-scrollbar [writing-mode:vertical-lr]' : 'w-full flex items-center whitespace-pre', 'focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-500', className)} style={style}>
      <span className="opacity-90">{parts.map((c, i) => { const now = showsGlyph(g, c); return <span key={i} data-at={/\S/.test(c) ? i : undefined} data-now={now || undefined} title={/\S/.test(c) && !now && onOpen ? t('Open {c}', { c }) : undefined} className={cn(/\S/.test(c) && 'cursor-pointer', now ? 'shadow-[inset_0_-2px_0_rgb(var(--ink))]' : /\S/.test(c) && 'hover:text-quiet')}>{c}</span>; })}</span>
    </div>
  );
};

/** Words with the letter in hand, at the start, inside and at the end: a click sets one in the line. */
const WordChips = ({ slim, project, ch, words, line, own, onText }) => {
  const t = useT(); const chip = (on) => cn('shrink-0 h-6 [@media(pointer:coarse)]:h-9 px-2 rounded-full border text-xs whitespace-nowrap', on ? 'border-brand-600 bg-brand-600 text-onpress' : 'border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:border-brand-400');
  return (
    <div className={cn('shrink-0 flex items-center gap-1.5 [@media(pointer:coarse)]:h-11 px-3', slim ? 'h-7' : 'h-8', ' overflow-x-auto no-scrollbar')} role="group" aria-label={t('Words with this letter')}>
      <button type="button" aria-pressed={!own} title={t('The letter at the start, inside and at the end of a word; the words change with the letter')} onClick={() => onText(undefined)} className={chip(!own)}>{t('{c} in words', { c: ch })}</button>
      {[['start', 'at the start'], ['middle', 'inside'], ['end', 'at the end']].filter(([k]) => words[k].length).map(([k, name]) => (
        <React.Fragment key={k}><span className="shrink-0 pl-1 text-[11px] text-gray-500 dark:text-gray-400">{t(name)}</span>{words[k].slice(0, 5).map(w => <button key={w} type="button" aria-pressed={own && line === w} title={lacksIn(project, w, ch) ? t('Some of its letters are not drawn yet') : t('Set this word')} onClick={() => onText(w)} className={cn(chip(own && line === w), lacksIn(project, w, ch) > 0 && !(own && line === w) && 'border-dashed text-gray-500 dark:text-gray-400')}>{w}</button>)}</React.Fragment>
      ))}
    </div>
  );
};

const STACKED = new Set(['Khmr', 'Mymr', 'Tibt', 'Sinh', 'Telu', 'Knda', 'Mlym', 'Orya']);
/** Its height, the same before and after the first stroke and for every letter: another one would size the canvas anew and move the letter under the hand. */
const ROOM = 'h-[124px]'; const SLIM = 'h-[80px]'; // (slim: on a laptop, where the canvas needs the height more; never for words set as columns, nor for fingers)
const FINGER = typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches;
/** `project`, `gid`, `onOpen`: the letter in hand, to show it in words, bright, with every other letter a way to open that one. */
const PreviewPanel = ({ family, text, onText, fallback: usual, onClose, blank = false, next = null, onDraw, pale = '', project = null, gid = null, onOpen = null }) => {
  const t = useT();
  // letters with others below them need more height than the panel has at the usual size
  const deep = [...(text || usual || '')].some(c => STACKED.has(scriptOf(c.codePointAt(0)))); const [ownSize, setSize] = useState(null); const lowWindow = useLow(820);
  const [dark, setDark] = useState(false);
  const [views, setViews] = useState([]); const has = (id) => views.includes(id);
  const flip = (id) => setViews(v => (v.includes(id) ? v.filter(x => x !== id) : [...v.filter(x => !['sizes', 'page'].includes(id) || !['sizes', 'page'].includes(x)), id]));
  const held = project && gid !== null ? project.glyphs[gid] : null; const ch = held?.unicodes?.length && /[\p{L}\p{M}\p{N}]/u.test(String.fromCodePoint(held.unicodes[0])) ? String.fromCodePoint(held.unicodes[0]) : '';
  useModels(); const said = blank && pale && project ? paleLine(project, pale) : null; // (in the font of the type that was chosen)
  const words = useMemo(() => (ch ? wordsHolding(project, ch) : null), [project, ch]); const found = !!words && (words.start.length + words.middle.length + words.end.length) > 0;
  const [typing, setTyping] = useState(false); const field = useRef(null);
  const fallback = (found && lineFor(project, ch)) || usual;
  const line = text || fallback; const stands = useStands(line); const letters = ((!!held && !!onOpen) || stands) && !typing; const paleStands = useStands(pale); const slim = lowWindow && !FINGER && !stands && !paleStands; const room = slim ? SLIM : ROOM; const size = ownSize ?? (slim ? (deep ? 24 : 36) : deep ? 40 : 56); /* (a script written downwards: its words as columns, as tall as the strip has room) */ const down = stands ? { writingMode: 'vertical-lr' } : null; const tall = !stands ? size : ownSize ?? columnSize(project, line, found ? 72 : 104, 56); const type = { fontFamily: family ? `"${family}"` : undefined }; const many = has('sizes') || has('page');
  const look = { filter: has('blur') ? 'blur(3px)' : undefined, transform: `${has('down') ? 'rotate(180deg) ' : ''}${has('mirror') ? 'scaleX(-1)' : ''}` || undefined };
  // nothing to show before the first letter is drawn: one line that says so
  // beside the canvas it keeps its height, so the first stroke doesn't move the letter being drawn
  if (blank) {
    return (
      <section className={cn('shrink-0 flex items-center gap-2', pale ? room : 'h-9', 'pl-3 pr-1 border-t border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 text-xs text-gray-500 dark:text-gray-400')} aria-label={t('Preview')}>
        <span className={cn('flex-1 min-w-0 truncate', paleStands && 'flex items-center gap-4 h-full')}>{pale && <span data-columns={paleStands || undefined} className={cn('block text-gray-300 dark:text-gray-700', paleStands ? 'shrink-0 py-1 leading-normal whitespace-normal [writing-mode:vertical-lr]' : cn('truncate leading-normal', slim ? 'text-3xl' : 'pb-1 text-4xl'))} style={{ ...(paleStands && { height: 116, fontSize: columnSize(null, pale, 100, 36) }), fontFamily: said?.family || undefined, visibility: said?.state === 'coming' ? 'hidden' : undefined }} lang={said?.lang || undefined} dir="auto" aria-hidden="true">{pale}</span>}<span className="font-medium text-gray-700 dark:text-gray-200">{t('Preview')}</span> · {t('Your font shows here as soon as a letter is drawn.')}</span>
        {next && <button type="button" onClick={() => onDraw(next.gid)} className="flex items-center gap-1.5 h-7 px-2.5 rounded-md text-brand-700 dark:text-brand-300 font-medium hover:bg-brand-50 dark:hover:bg-gray-800"><PenTool size={13} /> {t('Draw {n}', { n: next.ch })}</button>}
        <IconBtn icon={ChevronDown} label="Hide the preview" onClick={onClose} className="w-7 h-7 [@media(pointer:coarse)]:w-10 [@media(pointer:coarse)]:h-10" size={14} />
      </section>
    );
  }
  return (
    <section className={cn(many ? 'h-[min(44vh,22rem)]' : room, 'shrink-0 flex border-t border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900')} aria-label={t('Preview')}>
      <div className="w-7 shrink-0 flex flex-col items-center border-r border-gray-200 dark:border-gray-800 py-1">
        <IconBtn icon={ChevronDown} label="Hide the preview" onClick={onClose} className="w-6 h-6 [@media(pointer:coarse)]:w-10 [@media(pointer:coarse)]:h-10" size={14} />
        <span className={cn(slim && !many ? 'hidden' : 'flex', 'flex-1 items-center text-[11px] font-semibold uppercase tracking-widest text-gray-500 dark:text-gray-400 [writing-mode:vertical-rl] rotate-180')}>{t('Preview')}</span>
      </div>
      <div className="flex-1 min-w-0 flex flex-col">
      {found && <WordChips slim={slim} project={project} ch={ch} words={words} line={line} own={text !== undefined && text !== null} onText={onText} />}
      <div className={cn('flex-1 min-h-0 min-w-0', many ? 'px-4' : 'px-1', many ? 'flex flex-col overflow-hidden' : 'flex items-center overflow-x-auto overflow-y-hidden no-scrollbar', dark ? 'bg-gray-950 text-white' : 'bg-white dark:bg-gray-950 text-gray-950 dark:text-gray-50')}>
        {letters ? <LetterLine columns={stands} line={line} project={project} gid={gid} onOpen={onOpen} onType={() => { setTyping(true); requestAnimationFrame(() => field.current?.focus()); }} className={many ? cn(stands ? '!h-24' : '!h-14', 'shrink-0') : undefined} style={{ ...type, ...look, fontSize: stands ? Math.min(many ? 28 : 96, tall) : many ? 28 : size, lineHeight: 1.5, ...(stands ? { paddingLeft: many ? undefined : 12, paddingBlock: undefined } : { paddingInline: many ? undefined : Math.max(12, Math.round(size * 0.35)) }) }} /> :
        <input ref={field} onBlur={() => setTyping(false)} onKeyDown={(e) => { if (typing && (e.key === 'Enter' || e.key === 'Escape')) { e.preventDefault(); e.stopPropagation(); e.currentTarget.blur(); } }} dir="auto" value={text ?? fallback} onChange={(e) => onText(e.target.value)} placeholder={t('Type to preview')} aria-label={t('Preview text')} spellCheck={false}
          className={cn('w-full bg-transparent', many ? 'shrink-0' : '', ' border-0 focus:outline-none focus:ring-0 p-0 placeholder:text-gray-300 dark:placeholder:text-gray-700')} style={{ ...type, ...look, fontSize: many ? 28 : size, height: 'auto', lineHeight: deep ? 2.8 : 2 /* (a field with a height of its own cuts its letters off at the ascender: tall capitals, stacked marks) */, textIndent: many ? undefined : Math.max(12, Math.round(size * 0.35)) /* a field cuts its text at the edge: room for ink that stands outside the first letter's width */ }} />}
        {many && <div dir="auto" className="flex-1 min-h-0 overflow-auto custom-scrollbar pb-3"><div style={{ ...type, ...look, ...down, ...(stands && { height: '100%' }) }}>
          {has('sizes') ? TINY.map(px => <p key={px} style={{ fontSize: px, lineHeight: 1.6 }} className="whitespace-nowrap"><span className="inline-block w-9 text-[11px] text-gray-500 dark:text-gray-400 font-sans" dir="ltr">{px}</span>{line}</p>) : <div className={stands ? 'h-full' : 'columns-2 lg:columns-3 gap-6 text-justify'} style={{ fontSize: Math.max(10, Math.min(24, size / 4)), lineHeight: 1.6 }}>{Array.from({ length: Math.max(6, Math.ceil(1500 / (line.length + 1))) }, () => line).join(' ')}</div>}
        </div></div>}
      </div>
      </div>
      <div className={cn(slim && !many ? 'w-[5.75rem] grid grid-cols-3 content-center justify-items-center [&_input]:!col-span-2' : 'w-9 flex flex-col', 'shrink-0 items-center gap-0.5 py-1 border-l border-gray-200 dark:border-gray-800 [@media(pointer:coarse)]:w-[5.25rem] [@media(pointer:coarse)]:grid [@media(pointer:coarse)]:grid-cols-2 [@media(pointer:coarse)]:content-start [@media(pointer:coarse)]:gap-0 [@media(pointer:coarse)]:px-0.5 [@media(pointer:coarse)]:[&>button]:!w-10 [@media(pointer:coarse)]:[&>button]:!h-10 [@media(pointer:coarse)]:[&>div>button]:!w-10 [@media(pointer:coarse)]:[&>div>button]:!h-10')}>
        {held && onOpen && <IconBtn icon={Pencil} label="Type your own words" active={typing} onClick={() => { setTyping(true); requestAnimationFrame(() => field.current?.focus()); }} className="w-7 h-6" size={13} />}
        <Popover align="right" menu={t('Look at it another way')} button={({ toggle, aria }) => <IconBtn icon={Eye} label="Look at it another way" {...aria} active={views.length > 0} onClick={toggle} className="w-7 h-6" size={14} />} className="w-60">
          {() => <div className="p-1">{VIEWS.map(v => <button key={v.id} type="button" role="menuitemcheckbox" aria-checked={has(v.id)} onClick={() => flip(v.id)} className={cn('w-full text-left px-2 py-1.5 rounded-md text-xs', has(v.id) ? 'bg-brand-50 dark:bg-brand-900/40 text-brand-700 dark:text-brand-300' : 'text-gray-800 dark:text-gray-100 hover:bg-gray-50 dark:hover:bg-gray-800')}><span className="block font-medium">{t(v.name)}</span><span className="block text-[11px] text-gray-500 dark:text-gray-400">{t(v.about)}</span></button>)}</div>}
        </Popover>
        {held && onOpen && <button type="button" aria-label={t('Hold to see the letter as it prints')} title={t('Hold: as it prints')} data-hold-eye onPointerDown={(e) => { e.preventDefault(); e.currentTarget.setPointerCapture?.(e.pointerId); holdSolid(true); }} onPointerUp={() => holdSolid(false)} onPointerCancel={() => holdSolid(false)} onLostPointerCapture={() => holdSolid(false)} onContextMenu={e => e.preventDefault()} className="hidden [@media(pointer:coarse)]:inline-flex w-10 h-10 items-center justify-center rounded-md text-gray-600 dark:text-gray-300 active:bg-gray-900 active:text-white touch-none select-none"><ScanEye size={14} /></button>}
        <IconBtn icon={Contrast} label="Light on dark" active={dark} onClick={() => setDark(d => !d)} className="w-7 h-6" size={14} />
        <input type="range" min={20} max={96} value={tall} onChange={(e) => setSize(Number(e.target.value))} aria-label={t('Size')} title={`${tall} px`} className={cn(slim && !many ? 'h-5 w-14' : 'size-upright h-9 w-4', 'accent-brand-600 shrink-0 [@media(pointer:coarse)]:col-span-2 [@media(pointer:coarse)]:h-8 [@media(pointer:coarse)]:w-full')} />
      </div>
    </section>
  );
};

export default memo(PreviewPanel); // drawn again only when what it is given changes
