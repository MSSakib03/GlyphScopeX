import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Upload, PanelLeftOpen, Keyboard, Sun, Moon, FileType } from 'lucide-react';
import FontList from './FontList';
import { cn } from '../utils/utils';
import { NAV_ITEMS } from '../utils/nav';

const FONT_ACCEPT = '.ttf,.otf,.woff,.woff2,.ttc,.otc';

const Item = ({ item, active, disabled, onClick, compact }) => {
  const Icon = item.icon;
  return (
    <button
      type="button" onClick={onClick} disabled={disabled} aria-current={active ? 'page' : undefined} title={item.hint}
      className={cn(
        'group relative flex flex-col items-center justify-center gap-1 rounded-xl font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 disabled:opacity-40 disabled:pointer-events-none',
        compact ? 'flex-1 min-w-0 py-1.5 text-[10px]' : 'w-14 py-1.5 text-[10px] leading-tight',
        active ? 'text-brand-700 dark:text-brand-200' : 'text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-100',
      )}
    >
      <span className={cn('flex items-center justify-center rounded-xl transition-colors', compact ? 'w-11 h-7' : 'w-10 h-8', active ? 'bg-brand-100 dark:bg-brand-900/60' : 'group-hover:bg-gray-100 dark:group-hover:bg-gray-800')}>
        <Icon size={compact ? 18 : 19} strokeWidth={active ? 2.25 : 2} />
      </span>
      <span className="truncate max-w-full">{item.label}</span>
    </button>
  );
};

const railBtn = 'w-10 h-10 flex items-center justify-center rounded-xl text-gray-500 dark:text-gray-400 hover:bg-gray-100 hover:text-gray-900 dark:hover:bg-gray-800 dark:hover:text-gray-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500';

/** A rail button with an icon over a short label. */
const RailButton = ({ icon, label, title, onClick, active, pressed, badge, ...rest }) => {
  const Icon = icon;
  return (
    <button type="button" onClick={onClick} title={title} aria-pressed={pressed} {...rest}
      className={cn('group relative w-14 flex flex-col items-center gap-1 py-1.5 rounded-xl text-[10px] font-medium leading-tight transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500',
        active ? 'text-brand-700 dark:text-brand-200' : 'text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-100')}>
      <span className={cn('relative w-10 h-8 flex items-center justify-center rounded-xl', active ? 'bg-brand-100 dark:bg-brand-900/60' : 'group-hover:bg-gray-100 dark:group-hover:bg-gray-800')}>
        <Icon size={19} />
        {badge ? <span className="absolute -top-1 -right-1 min-w-4 h-4 px-1 rounded-full bg-brand-600 text-white text-[9px] font-semibold flex items-center justify-center">{badge}</span> : null}
      </span>
      {label}
    </button>
  );
};

/**
 * The main menu: a rail down the left on wider screens (under the logo in the title bar),
 * a bar along the bottom on phones. At its top: the open fonts, the same in every place, and
 * the side panel's button while the panel is hidden.
 */
const AppNav = ({ current, onGo, hasFont, onOpenFonts, panelOpen, onTogglePanel, onShortcuts, darkMode, onToggleDark, fonts }) => {
  const [fontsOpen, setFontsOpen] = useState(false);
  const [at, setAt] = useState({ top: 72, left: 80 });
  const popRef = useRef(null);
  const btnRef = useRef(null);
  useEffect(() => {
    if (!fontsOpen) return undefined;
    const away = (e) => { if (!popRef.current?.contains(e.target) && !btnRef.current?.contains(e.target)) setFontsOpen(false); };
    const esc = (e) => { if (e.key === 'Escape') { setFontsOpen(false); btnRef.current?.focus(); } };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', esc); };
  }, [fontsOpen]);
  const count = fonts?.fontList?.length || 0;
  return (
  <>
    <nav aria-label="Main" className="hidden md:flex w-[72px] shrink-0 flex-col items-center gap-1 pt-2 pb-3 border-r border-gray-200 dark:border-gray-800 bg-white/90 dark:bg-gray-900/90 backdrop-blur z-30 relative">
      <span ref={btnRef}>
        <RailButton icon={FileType} label="Fonts" title="The open fonts: pick one, add or remove fonts" onClick={() => { const r = btnRef.current?.getBoundingClientRect(); if (r) setAt({ top: r.top, left: r.right + 10 }); setFontsOpen(o => !o); }} active={fontsOpen} aria-expanded={fontsOpen} aria-haspopup="dialog" badge={count > 1 ? count : null} />
      </span>
      {!panelOpen && <RailButton icon={PanelLeftOpen} label="Panel" title="Show the side panel: settings and export (B)" onClick={onTogglePanel} />}
      <div className="w-8 border-t border-gray-200 dark:border-gray-800 my-1.5" aria-hidden="true" />
      {NAV_ITEMS.map(item => (
        <Item key={item.id} item={item} active={current === item.id} disabled={item.needsFont && !hasFont} onClick={() => onGo(item.id)} />
      ))}
      <div className="mt-auto flex flex-col items-center gap-1">
        <label className={cn(railBtn, 'cursor-pointer has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-500')} title="Open fonts">
          <Upload size={18} /><input type="file" className="sr-only" accept={FONT_ACCEPT} multiple onChange={onOpenFonts} aria-label="Open fonts" />
        </label>
        <button type="button" onClick={onShortcuts} className={railBtn} title="Keyboard shortcuts (?)" aria-label="Keyboard shortcuts"><Keyboard size={18} /></button>
        <button type="button" onClick={onToggleDark} className={railBtn} title={darkMode ? 'Switch to light theme' : 'Switch to dark theme'} aria-label={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}>{darkMode ? <Sun size={18} /> : <Moon size={18} />}</button>
      </div>
      {fontsOpen && fonts && createPortal(
        <div ref={popRef} role="dialog" aria-label="Open fonts" style={{ top: at.top, left: at.left }}
          className="fixed w-80 max-w-[calc(100vw-6rem)] rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-2xl z-[60]">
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
