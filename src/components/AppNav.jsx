import React from 'react';
import { Upload, PanelLeftOpen, PanelLeftClose, Keyboard, Sun, Moon } from 'lucide-react';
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

/**
 * The main menu: a rail down the left on wider screens (under the logo in the title bar),
 * a bar along the bottom on phones. The side panel's button sits at the top of the rail.
 */
const AppNav = ({ current, onGo, hasFont, onOpenFonts, panelOpen, onTogglePanel, onShortcuts, darkMode, onToggleDark }) => (
  <>
    <nav aria-label="Main" className="hidden md:flex w-[72px] shrink-0 flex-col items-center gap-1 pt-2 pb-3 border-r border-gray-200 dark:border-gray-800 bg-white/90 dark:bg-gray-900/90 backdrop-blur z-30">
      <button
        type="button" onClick={onTogglePanel} aria-pressed={panelOpen}
        title={panelOpen ? 'Hide the side panel (B)' : 'Show the side panel: fonts, settings and export (B)'}
        className={cn('group w-14 flex flex-col items-center gap-1 py-1.5 rounded-xl text-[10px] font-medium leading-tight transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500',
          panelOpen ? 'text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-100' : 'text-brand-700 dark:text-brand-200')}
      >
        <span className={cn('w-10 h-8 flex items-center justify-center rounded-xl', panelOpen ? 'group-hover:bg-gray-100 dark:group-hover:bg-gray-800' : 'bg-brand-100 dark:bg-brand-900/60')}>
          {panelOpen ? <PanelLeftClose size={19} /> : <PanelLeftOpen size={19} />}
        </span>
        {panelOpen ? 'Hide panel' : 'Panel'}
      </button>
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
    </nav>
    <nav aria-label="Main" className="md:hidden fixed inset-x-0 bottom-0 z-40 flex items-stretch gap-0.5 px-1 pt-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] border-t border-gray-200 dark:border-gray-800 bg-white/95 dark:bg-gray-900/95 backdrop-blur">
      {NAV_ITEMS.map(item => (
        <Item key={item.id} compact item={item} active={current === item.id} disabled={item.needsFont && !hasFont} onClick={() => onGo(item.id)} />
      ))}
    </nav>
  </>
);

export default AppNav;
