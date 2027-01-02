import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { PanelLeftOpen, Keyboard, FileType, BookOpen } from 'lucide-react';
import FontList from './FontList';
import { cn } from '../utils/utils';
import { NAV_ITEMS, guideUrl } from '../utils/nav';
import { addressForPage } from '../utils/route';

const Item = ({ item, active, disabled, onClick, compact }) => {
  const Icon = item.icon;
  // A real link, so a middle click or Ctrl+click opens the place in a new tab; a plain click stays in the app
  const Tag = disabled ? 'button' : 'a';
  const go = (e) => { if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return; e.preventDefault(); onClick(); };
  const how = disabled ? { type: 'button', disabled: true } : { href: addressForPage(window.location, item.id === 'glyphs' ? null : item.id), onClick: go, draggable: false };
  return (
    <Tag
      {...how} aria-current={active ? 'page' : undefined} title={disabled ? `${item.hint}. Open a font first.` : item.hint}
      className={cn(
        'group relative flex flex-col items-center justify-center gap-1 rounded-xl font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 disabled:opacity-40 disabled:cursor-not-allowed',
        compact ? 'flex-1 min-w-0 py-1.5 text-[10px]' : 'w-14 py-1.5 [@media(max-height:720px)]:py-0.5 text-[10px] leading-tight',
        active ? 'text-brand-700 dark:text-brand-200' : 'text-gray-600 dark:text-gray-400', !active && !disabled && 'hover:text-gray-900 dark:hover:text-gray-100',
      )}
    >
      <span className={cn('flex items-center justify-center rounded-xl transition-colors', compact ? 'w-11 h-7' : 'w-10 h-8 [@media(max-height:720px)]:h-7', active ? 'bg-brand-100 dark:bg-brand-900/60' : !disabled && 'group-hover:bg-gray-100 dark:group-hover:bg-gray-800')}>
        <Icon size={compact ? 18 : 19} strokeWidth={active ? 2.25 : 2} />
      </span>
      <span className="truncate max-w-full">{item.label}</span>
    </Tag>
  );
};

const railBtn = 'w-10 h-10 flex items-center justify-center rounded-xl text-gray-500 dark:text-gray-400 hover:bg-gray-100 hover:text-gray-900 dark:hover:bg-gray-800 dark:hover:text-gray-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500';

/** A rail button with an icon over a short label. */
const RailButton = ({ icon, label, title, onClick, active, pressed, badge, ...rest }) => {
  const Icon = icon;
  return (
    <button type="button" onClick={onClick} title={title} aria-pressed={pressed} {...rest}
      className={cn('group relative w-14 flex flex-col items-center gap-1 py-1.5 rounded-xl text-[10px] font-medium leading-tight transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500',
        active ? 'text-brand-700 dark:text-brand-200' : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-100')}>
      <span className={cn('relative w-10 h-8 flex items-center justify-center rounded-xl', active ? 'bg-brand-100 dark:bg-brand-900/60' : 'group-hover:bg-gray-100 dark:group-hover:bg-gray-800')}>
        <Icon size={19} />
        {badge ? <span className="absolute -top-1 -right-1 min-w-4 h-4 px-1 rounded-full bg-brand-600 text-onpress text-[9px] font-semibold flex items-center justify-center">{badge}</span> : null}
      </span>
      {label}
    </button>
  );
};

/**
 * The main menu: a rail down the left on wider screens (under the logo in the title bar),
 * a bar along the bottom on phones. At its top: the side panel's button while the panel is
 * hidden (only in places that have a panel), then the open fonts, the same in every place.
 * Opening and adding fonts happens in the Fonts pop-up. The theme switch is in the title bar,
 * so it shows at every window height.
 */
const AppNav = ({ current, onGo, hasFont, panelOpen, hasPanel = true, onTogglePanel, onShortcuts, fonts }) => {
  const [fontsOpen, setFontsOpen] = useState(false);
  const [at, setAt] = useState({ top: 72, left: 80 });
  const popRef = useRef(null);
  const btnRef = useRef(null);
  useEffect(() => {
    if (!fontsOpen) return undefined;
    const away = (e) => { if (!popRef.current?.contains(e.target) && !btnRef.current?.contains(e.target)) setFontsOpen(false); };
    // Escape closes only the pop-up: the app's own Escape (back to the grid, clear the selection) stays out of it
    // (a question on top of it, such as Remove font, takes Escape first)
    const esc = (e) => { if (e.key === 'Escape' && !document.querySelector('[role="dialog"][aria-modal="true"]')) { e.preventDefault(); e.stopPropagation(); setFontsOpen(false); btnRef.current?.querySelector('button')?.focus(); } };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', esc, true);
    // Tab past its last control closes it; a question asked from it doesn't
    const left = (e) => { if (!e.target.closest?.('[role="dialog"]')) away(e); };
    document.addEventListener('focusin', left);
    popRef.current?.focus({ preventScroll: true }); // it sits at the end of the page: Tab goes on from here
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', esc, true); document.removeEventListener('focusin', left); };
  }, [fontsOpen]);
  // Keep the pop-up inside the window when the rail button sits low (short windows)
  useLayoutEffect(() => {
    if (!fontsOpen || !popRef.current) return;
    const h = popRef.current.getBoundingClientRect().height;
    const top = Math.max(8, Math.min(at.top, window.innerHeight - h - 8));
    if (top !== at.top) setAt(a => ({ ...a, top }));
  }, [fontsOpen, at.top, fonts?.fontList?.length]);
  const count = fonts?.fontList?.length || 0;
  const openFonts = () => { const r = btnRef.current?.getBoundingClientRect(); if (r) setAt({ top: r.top, left: r.right + 10 }); setFontsOpen(o => !o); };
  return (
  <>
    <nav aria-label="Main" className="hidden md:flex w-[72px] shrink-0 flex-col items-center pt-2 pb-2 border-r border-gray-200 dark:border-gray-800 bg-white/90 dark:bg-gray-900/90 backdrop-blur z-30 relative">
      <div className="flex flex-col items-center gap-1 shrink-0">
        {hasPanel && !panelOpen && <RailButton icon={PanelLeftOpen} label="Panel" title="Show the side panel: settings and export (B)" onClick={onTogglePanel} />}
        <span ref={btnRef}>
          <RailButton icon={FileType} label="Fonts" title="The open fonts: open, pick, add or remove fonts" onClick={openFonts} active={fontsOpen} aria-expanded={fontsOpen} aria-haspopup="dialog" badge={count > 1 ? count : null} />
        </span>
        <div className="w-8 border-t border-gray-200 dark:border-gray-800 my-1" aria-hidden="true" />
      </div>
      {/* The places scroll on their own in a short window, so nothing below them is cut off */}
      <div className="flex-1 min-h-0 w-full overflow-y-auto no-scrollbar flex flex-col items-center gap-1 pb-1">
        {NAV_ITEMS.map(item => (
          <Item key={item.id} item={item} active={current === item.id} disabled={item.needsFont && !hasFont} onClick={() => onGo(item.id)} />
        ))}
      </div>
      <div className="shrink-0 pt-1 flex flex-col items-center">
        <a href={guideUrl()} target="_blank" rel="noopener" className={railBtn} title="Guides: how to do things, step by step (opens a new tab)" aria-label="Guides"><BookOpen size={18} /></a>
        <button type="button" onClick={onShortcuts} className={railBtn} title="Keyboard shortcuts (?)" aria-label="Keyboard shortcuts"><Keyboard size={18} /></button>
      </div>
      {fontsOpen && fonts && createPortal(
        <div ref={popRef} tabIndex={-1} role="dialog" aria-label="Open fonts" style={{ top: at.top, left: at.left }}

          className="outline-none fixed w-80 max-w-[calc(100vw-6rem)] rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-2xl z-[60]">
          <FontList {...fonts} foldable={false} switchFont={(i) => { fonts.switchFont(i); setFontsOpen(false); }} className="pb-3" />
        </div>, document.body)}
    </nav>
    <nav aria-label="Main" className="md:hidden fixed inset-x-0 bottom-0 z-40 flex items-stretch gap-0.5 px-1 pt-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] border-t border-gray-200 dark:border-gray-800 bg-white/95 dark:bg-gray-900/95 backdrop-blur">
      {NAV_ITEMS.map(item => (
        <Item key={item.id} compact item={item} active={current === item.id} disabled={item.needsFont && !hasFont} onClick={() => onGo(item.id)} />
      ))}
    </nav>
  </>
  );
};

export default AppNav;
