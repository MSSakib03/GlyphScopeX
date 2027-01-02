// The toolbar across the top: every tool in the open as a button of its own, in groups with a thin line between
// them, and a "View" button for what the canvas shows. It measures its own width: when the room gets less the names
// go first, then the groups used least fold into "More" (toolbarFit.js); nothing wraps to a second row.
// On a phone the tools stand in a strip at the foot of the drawing, with a sheet for the rest (PhoneStrip, ToolSheet).
// Masters sit on the left, the flag, zoom and search on the right.

import React, { memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Type, Combine, Ellipsis, PanelLeft, PanelRight, PanelBottom, Search, Flag, CircleHelp, Maximize2, Minimize2, Eye, LayoutGrid, X, Files, Shapes, Grid2x2, Hand } from 'lucide-react';
import { cn } from '../utils/utils';
import { DialogPanel } from '../components/UIComponents';
import { useT } from '../fontlab/i18n';
import { FLAGS } from '../editor/editorUtils';
import { Popover, IconBtn } from './ui';
import { showKeys } from './commands';
import { liveTool, useKeySet } from './keySet';
import { GlyphThumb } from './FontTab';
import { TOOLS, LINE_TOOLS, keysForCanvas } from './tools';
import { useNarrow } from './useDismiss';
import { BENDS, LAYOUT, PHONE_STRIP, SHAPES, fitToolbar, levels, namedAt } from './toolbarFit';
import { changedAids } from './viewAids';
import ViewList from './ViewList';
import { WORDS_SLOT } from './PhoneWords';

const TEXT = liveTool({ id: 'text', name: 'Text', label: 'Text: type a line to draw in', icon: Type, keys: 'T' }, 'focus-text');
const CONJUNCTS = { id: 'conjuncts', name: 'Conjuncts', label: 'Conjuncts: build one from its letters', icon: Combine };
const SHOW = { id: 'show', name: 'View', label: 'View: what the canvas shows', icon: Eye };
const SHAPE = { id: 'shape', name: 'Shapes', label: 'Shapes', about: 'Rectangle, ellipse, polygon and star, line and arc, bricks.', icon: Shapes };
const BEND = { id: 'bend', name: 'Bend', label: 'Bend', about: 'Warp with a mesh, or push the outline like clay.', icon: Grid2x2 };
const ITEMS = Object.fromEntries([...TOOLS, ...LINE_TOOLS, TEXT, CONJUNCTS, SHOW, SHAPE, BEND].map(x => [x.id, x]));
const LINE = new Set(LINE_TOOLS.map(x => x.id));
/** The groups of the toolbar with what each button is; `conjuncts`: whether this font has any. */
const groupsOf = (conjuncts) => LAYOUT.map(g => ({ id: g.id, items: g.items.filter(id => id !== 'conjuncts' || conjuncts).map(id => ITEMS[id]) })).filter(g => g.items.length);

/** The buttons that hold several tools. */
const STACKS = { shape: SHAPES, bend: BENDS };
/** Where there is room for a list with names (More, the sheet of a phone) the tools of such a button stand there themselves. */
const spread = (items) => items.flatMap(x => (STACKS[x.id] ? STACKS[x.id].map(id => ITEMS[id]) : [x]));

const pill = (on) => (on ? 'bg-brand-600 text-onpress' : 'text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800');
/** One tool in the open: its icon, and its name under it where there is room. */
const ToolBtn = ({ item, on, names, onClick, extra = null, ...rest }) => {
  const t = useT(); const Icon = item.icon;
  return (
    <button type="button" data-tool={item.id} onClick={onClick} aria-pressed={!!on} aria-label={t(item.label)} title={`${t(item.label)}${item.keys ? ` (${showKeys(item.keys)})` : ''}${item.about ? `\n${t(item.about)}` : ''}`} {...rest}
      className={cn('relative shrink-0 flex items-center justify-center transition-colors', names ? 'h-11 min-w-[3rem] px-1.5 flex-col gap-0.5 rounded-lg' : 'w-8 h-8 rounded-lg', pill(on))}>
      <Icon size={17} />{names && <span className="text-[10px] leading-none font-medium whitespace-nowrap">{t(item.name)}</span>}{extra}
    </button>
  );
};

/** A grid of tools with their names: the "More" of a narrow toolbar and the sheet of a phone. */
const ToolGrid = ({ items, active, onItem, cols = 'grid-cols-4' }) => {
  const t = useT();
  return (
    <div className={cn('grid gap-1', cols)}>
      {items.map(x => (
        <button key={x.id} type="button" role="menuitemradio" aria-checked={x.id === active} data-tool={x.id} aria-label={t(x.label)} title={`${t(x.label)}${x.keys ? ` (${showKeys(x.keys)})` : ''}`} onClick={() => onItem(x)} className={cn('flex flex-col items-center justify-center gap-1 min-h-[56px] px-1 py-1.5 rounded-lg text-center', x.id === active ? 'bg-brand-600 text-onpress' : 'text-gray-700 dark:text-gray-200 hover:bg-brand-50 dark:hover:bg-gray-800')}>
          <x.icon size={18} /><span className="text-[11px] leading-tight font-medium">{t(x.name)}</span>
        </button>
      ))}
    </div>
  );
};

/** The masters as small drawings of the current glyph; the one being drawn is outlined. */
const MasterStrip = ({ masters, frame, current, onPick }) => (
  <div className="hidden lg:flex items-center gap-1 ml-1" role="radiogroup" aria-label="Masters" onKeyDown={(e) => {
    const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!by || e.altKey || keysForCanvas(e.target)) return;
    e.preventDefault(); e.stopPropagation(); // not for the points on the canvas
    const to = (masters.findIndex(m => m.on) + by + masters.length) % masters.length; onPick(masters[to].main ? null : masters[to].name); e.currentTarget.children[to]?.focus();
  }}>
    {masters.map(m => (
      <button key={m.name} type="button" role="radio" aria-checked={m.on} tabIndex={m.on ? 0 : -1} title={m.name} onClick={() => onPick(m.main ? null : m.name)}
        className={cn('w-8 h-8 rounded-md border p-0.5 text-gray-800 dark:text-gray-100', m.on ? 'border-brand-500 ring-1 ring-brand-500' : 'border-gray-200 dark:border-gray-700 hover:border-gray-400')}>
        <GlyphThumb project={m.project} gid={current} frame={frame} className="w-full h-full" />
      </button>
    ))}
  </div>
);


/** One button for several tools: a press takes the one used last and shows the list, which goes away as the drawing begins. */
const Stack = ({ head, ids, active, names, onPick }) => {
  const t = useT(); const [last, setLast] = useState(ids[0]); const on = ids.includes(active); if (on && active !== last) setLast(active); const now = ITEMS[on ? active : last];
  return (
    <Popover free className="w-52 p-1" menu={t(head.name)} button={({ open, toggle, aria }) => (
      <ToolBtn item={{ ...head, icon: now.icon, label: `${t(head.name)}: ${t(now.name)}` }} names={names} on={on} onClick={() => { if (!open && !on) onPick(now); toggle(); }} {...aria}
        extra={<svg aria-hidden viewBox="0 0 6 6" className="absolute bottom-1.5 right-1.5 w-1.5 h-1.5 fill-current"><path d="M6 0V6H0Z" /></svg>} />
    )}>
      {({ close }) => ids.map((id) => { const x = ITEMS[id]; const here = id === active; return (
        <button key={id} type="button" role="menuitemradio" aria-checked={here} data-tool={id} aria-label={t(x.label)} onClick={() => { close(); onPick(x); }} className={cn('w-full flex items-center gap-2.5 px-2.5 min-h-10 rounded-md text-left text-[13px]', here ? 'bg-brand-600 text-onpress' : 'text-gray-700 dark:text-gray-200 hover:bg-brand-50 dark:hover:bg-gray-800')}>
          <x.icon size={17} /><span className="flex-1">{t(x.name)}</span><span className={cn('text-[11px]', here ? 'text-white' : 'text-gray-500 dark:text-gray-400')}>{showKeys(x.keys)}</span>
        </button>
      ); })}
    </Popover>
  );
};

/**
 * On a phone: the tools used most, one tap away at the foot of the drawing, where the thumb is. The app's own
 * navigation is hidden while a letter is drawn; the first button is the way out.
 */
export const PhoneStrip = memo(({ tool, mode, onTool, onOut, onMore, strip = PHONE_STRIP, left = false }) => {
  const t = useT(); const active = mode === 'draw' ? tool : mode; const inStrip = strip.includes(active);
  const other = !inStrip ? ITEMS[active] : null; const MoreIcon = other?.icon || Ellipsis;
  const cell = 'flex-1 min-w-10 h-12 flex flex-col items-center justify-center gap-0.5 rounded-lg';
  return (
    <div data-phone-strip role="toolbar" aria-label={t('Drawing tools')} className={cn(left && 'flex-row-reverse', 'shrink-0 flex items-center gap-0 px-1 pt-0.5 pb-[max(0.125rem,env(safe-area-inset-bottom))] border-t border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900')}>
      <button type="button" onClick={onOut} aria-label={t('All glyphs: leave the drawing')} className={cn(cell, 'text-gray-600 dark:text-gray-300')}><LayoutGrid size={18} /><span className="text-[9.5px] leading-none font-medium">{t('Glyphs')}</span></button>
      <span aria-hidden className="w-px h-7 mx-0.5 bg-gray-200 dark:bg-gray-700" />
      {strip.filter(id => ITEMS[id]).map((id) => { const x = ITEMS[id]; const on = id === active; return (
        <button key={id} type="button" data-tool={id} onClick={() => onTool(id)} aria-pressed={on} aria-label={t(x.label)} className={cn(cell, pill(on))}><x.icon size={18} /><span className="text-[9.5px] leading-none font-medium">{t(x.name)}</span></button>
      ); })}
      <button type="button" onClick={onMore} aria-haspopup="dialog" aria-label={other ? `${t('More tools')}: ${t(other.name)}` : t('More tools')} className={cn(cell, pill(!!other))}><MoreIcon size={18} /><span className="text-[9.5px] leading-none font-medium">{t(other ? other.name : 'More')}</span></button>
    </div>
  );
});
PhoneStrip.displayName = 'PhoneStrip';

/** The sheet of a phone: every tool with its name, what the canvas shows, and every page of the Studio. */
export const ToolSheet = ({ part = 'tools', tool, mode, inText, onTool, onMode, onText, onConjuncts, pages = [], onPage, onHands = null, display, onDisplay, onClose }) => {
  const t = useT(); const active = inText ? (mode === 'draw' ? tool : mode) : null; const ref = useRef(null);
  useEffect(() => { const esc = (e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }; window.addEventListener('keydown', esc, true); ref.current?.querySelector('[aria-checked=true]')?.focus({ preventScroll: true }); return () => window.removeEventListener('keydown', esc, true); }, [onClose]);
  const items = spread(groupsOf(!!onConjuncts).flatMap(g => g.items)).filter(x => x.id !== 'show');
  const pick = (x) => { onClose(); if (x.id === 'text') onText(); else if (x.id === 'conjuncts') onConjuncts(); else if (LINE.has(x.id)) onMode(x.id); else onTool(x.id); };
  const head = 'px-1 pt-3 pb-1.5 text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400';
  const pagesPart = pages.length > 0 && <><p className={head}>{t('Pages')}</p>
          <div className="grid grid-cols-4 gap-1" data-pages>
            {pages.map(p => <button key={p.id} type="button" onClick={() => { onClose(); onPage(p.id); }} aria-current={p.on ? 'page' : undefined} className={cn('flex flex-col items-center justify-center gap-1 min-h-[56px] px-1 py-1.5 rounded-lg text-center', p.on ? 'bg-brand-50 dark:bg-gray-800 text-brand-700 dark:text-brand-200' : 'text-gray-700 dark:text-gray-200 hover:bg-brand-50 dark:hover:bg-gray-800')}><p.icon size={18} /><span className="text-[11px] leading-tight font-medium">{t(p.label)}</span></button>)}
          </div></>;
  return (
    <div ref={ref} className="fixed inset-0 z-[60]" data-tool-sheet={part}>
      <button type="button" aria-label={t('Close')} onClick={onClose} className="absolute inset-0 w-full h-full bg-black/30 cursor-default" tabIndex={-1} />
      <DialogPanel role="dialog" aria-modal="true" aria-label={t('Tools and pages')} className="absolute inset-x-0 bottom-0 max-h-[85dvh] overflow-y-auto overscroll-contain rounded-t-2xl bg-white dark:bg-gray-900 shadow-2xl px-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <div className="sticky top-0 z-10 flex items-center justify-between -mx-3 px-4 h-12 bg-white dark:bg-gray-900 border-b border-gray-200 dark:border-gray-800"><span className="text-sm font-semibold text-gray-900 dark:text-white">{t(part === 'pages' ? 'Pages and tools' : 'Tools and pages')}</span><button type="button" onClick={onClose} aria-label={t('Close')} className="w-10 h-10 -mr-2 flex items-center justify-center rounded-full text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800"><X size={18} /></button></div>
        {/* (the part that was asked for stands first: Pages opens on the pages, Tools and More on the tools) */}
        {part === 'pages' && pagesPart}
        <p className={head}>{t('Tools')}</p>
        <ToolGrid items={items} active={active} onItem={pick} />
        {onHands && <button type="button" data-open-hands onClick={() => { onClose(); onHands(); }} className="mt-2 w-full min-h-11 px-3 flex items-center gap-2.5 rounded-lg border border-gray-200 dark:border-gray-700 text-[13px] font-medium text-gray-700 dark:text-gray-200"><Hand size={17} />{t('Pen, fingers and hands')}</button>}
        {part !== 'pages' && pagesPart}
        {inText && onDisplay && <><p className={head}>{t('What the canvas shows')}</p><div className="-mx-2"><ViewList display={display} tool={tool} onDisplay={onDisplay} /></div></>}
      </DialogPanel>
    </div>
  );
};

const lastRoom = { w: 0 }; // the width the row had last: the first guess when it is made again
/** The tools in the open, fitted to the room they have. On its own, so that a change of zoom or of the flag draws none of it again. */
const ToolsRow = memo(({ names, low, active, tool, inText, onTool, onMode, onText, onConjuncts, display, onDisplay }) => {
  const t = useT(); useKeySet();
  // the room the tools have, measured; a level found too wide once measured is left for the next (until the width changes)
  const centre = useRef(null); const [room, setRoom] = useState(() => (typeof ResizeObserver === 'function' ? lastRoom.w : 0)); const [tight, setTight] = useState({ room: 0, at: 0 });
  useLayoutEffect(() => {
    const el = centre.current; if (!el) return undefined;
    if (typeof ResizeObserver !== 'function') { setRoom(el.clientWidth); return undefined; }
    // (told by the browser once it has laid the page out: asking for the width here would lay the whole page out twice)
    const ro = new ResizeObserver(() => { lastRoom.w = el.clientWidth; setRoom(el.clientWidth); }); ro.observe(el); return () => ro.disconnect();
  }, []);
  const known = room > 0 || typeof ResizeObserver !== 'function'; // (until the width is known the row is empty, not drawn wrong and then again)
  const groups = groupsOf(!!onConjuncts);
  const coarse = typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse) and (min-height: 481px)').matches; // (there a button is 40 px wide: .touch-40)
  const fit = fitToolbar(room, groups, { names: names && !low, from: tight.room === room ? tight.at : 0, ...(coarse ? { icon: 42 } : {}) });
  const bareMore = fit.width > room || !!fit.bare; // (too wide with its word, or the word made room for one more tool: "More" is an icon)
  useLayoutEffect(() => { const el = centre.current; if (el && room > 0 && el.scrollWidth > el.clientWidth + 1 && fit.at < levels().length - 1) setTight({ room, at: fit.at + 1 }); }, [room, fit.at, groups.length]); // eslint-disable-line react-hooks/set-state-in-effect -- (what was drawn is measured: a row found too wide takes the next level)
  const pick = (x) => { if (x.id === 'text') onText(); else if (x.id === 'conjuncts') onConjuncts(); else if (LINE.has(x.id)) onMode(x.id); else onTool(x.id); };
  // (a folded group may still have its most used tools in the open, where the row had room left: fit.extra)
  const open = groups.map(g => (fit.more.includes(g.id) ? { ...g, items: g.items.filter(x => fit.extra.includes(x.id)) } : g)).filter(g => g.items.length); const folded = spread(groups.filter(g => fit.more.includes(g.id)).flatMap(g => g.items).filter(x => !fit.extra.includes(x.id)));
  const inMore = folded.find(x => x.id === active); const changed = changedAids(display, tool);
  const divider = <span aria-hidden className="shrink-0 w-px h-6 mx-0.5 bg-gray-200 dark:bg-gray-700" />;
  const stack = (x) => <Stack key={x.id} head={x} ids={STACKS[x.id]} active={active} names={namedAt(fit, x.id === 'bend' ? 'change' : x.id)} onPick={pick} />;
  const view = (
    <Popover key="show" free align="right" className="w-[22rem] py-1" menu={t('What the canvas shows')} button={({ toggle, aria }) => (
      <ToolBtn item={changed > 0 ? { ...SHOW, about: `${changed} changed from the usual` } : SHOW} names={fit.names === true} on={false} onClick={toggle} {...aria} disabled={!inText || !onDisplay} extra={changed > 0 ? <span className="absolute top-0.5 right-0.5 min-w-[14px] h-[14px] px-0.5 rounded-full bg-brand-600 text-onpress text-[9px] leading-[14px] font-semibold text-center">{changed}</span> : null} />
    )}>
      {() => <ViewList display={display} tool={tool} onDisplay={onDisplay} />}
    </Popover>
  );
  return (
      <div ref={centre} data-tools-room data-level={fit.at} className="flex-1 min-w-0 flex lg:justify-center items-center gap-0.5 overflow-hidden">
        {known && open.map((g, i) => (
          <React.Fragment key={g.id}>
            {i > 0 && divider}
            <div role="group" data-group={g.id} className="shrink-0 flex items-center gap-0.5">
              {g.items.map(x => (x.id === 'show' ? view : STACKS[x.id] ? stack(x) : <ToolBtn key={x.id} item={x} names={namedAt(fit, g.id)} on={x.id === active} onClick={() => pick(x)} />))}
            </div>
          </React.Fragment>
        ))}
        {known && folded.length > 0 && <>
          {divider}
          <Popover free align="right" className="w-80 p-2" menu={t('More tools')} button={({ toggle, aria }) => (
            <button type="button" data-more-tools onClick={toggle} {...aria} aria-label={inMore ? `${t('More tools')}: ${t(inMore.name)}` : t('More tools')} title={t('More tools')} className={cn('shrink-0 flex items-center justify-center gap-1 h-8 px-2.5 rounded-lg text-[11px] font-semibold', pill(!!inMore))}>{inMore ? <inMore.icon size={17} /> : <Ellipsis size={17} />}{!bareMore && t(inMore ? inMore.name : 'More')}</button>
          )}>
            {({ close }) => <ToolGrid items={folded} active={active} onItem={(x) => { close(); pick(x); }} />}
          </Popover>
        </>}
      </div>
  );
});
ToolsRow.displayName = 'ToolsRow';

/** `low`: a window with little height keeps the names off; on a phone the tools wait in the strip at the foot and in the sheet (`onSheet`), the zoom and the help in the menus, and the flag until it is upright. */
const StudioToolbar = ({ names = true, low = false, tool, mode, inText, onTool, onMode, onText, onConjuncts, conjunctsOn, masters, frame, current, onMaster, flag, onFlag, canFlag = current !== null, zoom, onZoom, onSearch, panels, why = {}, onPanel, full, onFull, display, onDisplay, onSheet }) => {
  const t = useT();
  const active = inText ? (mode === 'draw' ? tool : mode) : conjunctsOn ? 'conjuncts' : null;
  const aside = low && 'max-lg:hidden'; const phone = useNarrow(640);
  const flagColor = FLAGS.find(f => f.value === flag)?.value;
  const sheetItem = ITEMS[active] && inText ? ITEMS[active] : null; const SheetIcon = sheetItem?.icon || Ellipsis;
  return (
    <div className="touch-40 relative z-40 flex items-center gap-1 px-1 py-1 min-h-[44px] border-b border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900" role="toolbar" aria-label={t('Tools')}>
      <IconBtn icon={PanelLeft} label="Font map" keys="Alt+[" active={panels.map && !why.map} why={why.map} onClick={() => onPanel('map')} className="hidden md:inline-flex" />
      {masters.length > 1 && current !== null && <MasterStrip masters={masters} frame={frame} current={current} onPick={onMaster} />}
      {phone ? (
        <div className="flex-1 min-w-0 flex items-center gap-1">
          <button type="button" onClick={() => onSheet('tools')} aria-haspopup="dialog" aria-label={sheetItem ? `${t('Tools')}: ${t(sheetItem.name)}` : t('Tools')} className={cn('shrink-0 flex items-center justify-center gap-1.5 h-10 min-w-10 px-2.5 rounded-lg text-xs font-semibold', pill(!!sheetItem))}><SheetIcon size={17} className="shrink-0" />{(!sheetItem || t(sheetItem.name).length <= 7) && t(sheetItem ? sheetItem.name : 'Tools') /* (a long name stands in the strip at the foot; here it would push the row) */}</button>
          <button type="button" onClick={() => onSheet('pages')} aria-haspopup="dialog" aria-label={t('Pages: Space, Forms, Design, Styles, Info')} className="flex items-center gap-1 h-10 px-2 rounded-lg text-xs font-semibold text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 min-w-0"><Files size={17} className="shrink-0" /><span className="truncate">{t('Pages')}</span></button>
          <span id={WORDS_SLOT} className="shrink-0 flex" />
        </div>
      ) : (
        <ToolsRow names={names} low={low} active={active} tool={tool} inText={inText} onTool={onTool} onMode={onMode} onText={onText} onConjuncts={onConjuncts} display={display} onDisplay={onDisplay} />
      )}
      <div className={cn(aside)}><Popover align="right" className="p-2 flex gap-1.5 max-w-[calc(100vw-1rem)] flex-wrap" menu={t('Flag')} across button={({ toggle, aria }) => (
        <button type="button" onClick={toggle} {...aria} disabled={!canFlag} title={t('Flag')} aria-label={t('Flag')} className="hidden sm:flex w-8 h-8 items-center justify-center rounded-md hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-500 dark:text-gray-400 disabled:opacity-40"><Flag size={16} style={flagColor ? { color: flagColor, fill: flagColor } : undefined} /></button>
      )}>
        {({ close }) => (
          <>
            <button type="button" role="menuitemradio" aria-checked={!flag} onClick={() => { onFlag(undefined); close(); }} aria-label={t('No flag')} className="w-6 h-6 [@media(pointer:coarse)]:w-10 [@media(pointer:coarse)]:h-10 rounded-full border border-gray-300 dark:border-gray-600" />
            {FLAGS.map(f => <button key={f.value} type="button" role="menuitemradio" aria-checked={f.value === flag} onClick={() => { onFlag(f.value); close(); }} aria-label={`${f.label} flag`} title={f.label} style={{ background: f.value }} className="w-6 h-6 [@media(pointer:coarse)]:w-10 [@media(pointer:coarse)]:h-10 rounded-full" />)}
          </>
        )}
      </Popover></div>
      {inText && zoom && (
        <div className={cn(aside)}><Popover align="right" className="w-32 py-1" menu={t('Zoom')} button={({ toggle, aria }) => <button type="button" onClick={toggle} {...aria} aria-label={t('Zoom')} className="hidden sm:block h-8 w-11 rounded-lg text-center text-[11px] font-semibold tabular-nums hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-200">{Math.round(zoom * 100)}%</button>}>
          {({ close }) => [['fit', t('Fit')], [0.25, '25%'], [0.5, '50%'], [1, '100%'], [2, '200%'], [4, '400%']].map(([z, label]) => <button key={label} type="button" role="menuitem" onClick={() => { onZoom(z); close(); }} className="w-full px-3 py-1 text-left text-[13px] text-gray-700 dark:text-gray-200 hover:bg-brand-50 dark:hover:bg-gray-800">{label}</button>)}
        </Popover></div>
      )}
      {!(inText && zoom) && <span aria-hidden="true" className={cn('hidden sm:block shrink-0 w-11', aside)} /> /* (its place is kept where there is no letter, so that the tools stand the same on every tab) */}
      <IconBtn icon={Search} name="Find" label="Commands and glyphs" keys="Ctrl+K" onClick={onSearch} />
      <IconBtn icon={CircleHelp} label="Help for this tool" keys="F1" active={panels.help} onClick={() => onPanel('help')} className={cn('max-sm:hidden', aside)} />
      {full !== null && <IconBtn icon={full ? Minimize2 : Maximize2} name={full ? 'Less' : 'Full'} label={full ? 'Show the panels again' : 'Full canvas: only the tools and the letter'} keys="F" active={full} onClick={onFull} />}
      {full === null && <span aria-hidden="true" className="hidden sm:block shrink-0 w-8" />}
      <IconBtn icon={PanelBottom} label="Preview" of="preview" keys="Alt+V" active={panels.preview && !why.preview} why={why.preview} onClick={() => onPanel('preview')} className="hidden md:inline-flex" />
      <IconBtn icon={PanelRight} name="Panels" label={panels.inspector ? 'Hide the panels' : 'Show the panels'} keys="Alt+]" active={panels.inspector && !why.inspector} why={why.inspector} onClick={() => onPanel('inspector')} />
    </div>
  );
};

export default memo(StudioToolbar); // drawn again only when what it is given changes
