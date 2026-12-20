import React from 'react';
import { LayoutGrid, BarChart3, TextCursorInput, GitCompare, FlaskConical, Upload, PanelLeftOpen, PanelLeftClose, Keyboard, Sun, Moon } from 'lucide-react';
import { AppLogo } from './UIComponents';
import { cn } from '../utils/utils';
import { navOf } from '../utils/nav';

const FONT_ACCEPT = '.ttf,.otf,.woff,.woff2,.ttc,.otc';

/** The app's main places, in the order they show in the menu. */
const NAV_ITEMS = [
  { id: 'glyphs', label: 'Glyphs', icon: LayoutGrid, hint: 'Browse, search and export glyphs' },
  { id: 'overview', label: 'Overview', icon: BarChart3, hint: 'Coverage, languages, features, kerning and a specimen (O)', needsFont: true },
  { id: 'tester', label: 'Tester', icon: TextCursorInput, hint: 'Try fonts on your own text (T)' },
  { id: 'compare', label: 'Compare', icon: GitCompare, hint: 'Compare fonts side by side (C)' },
  { id: 'lab', label: 'Font Lab', icon: FlaskConical, hint: 'Fix, edit and make fonts: glyphs, metrics, names, joining, variable fonts (L)', lab: true },
];


const Item = ({ item, active, disabled, onClick, compact }) => {
  const Icon = item.icon;
  return (
    <button
      type="button" onClick={onClick} disabled={disabled} aria-current={active ? 'page' : undefined} title={item.hint}
      className={cn(
        'group relative flex flex-col items-center justify-center gap-1 rounded-xl font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 disabled:opacity-40 disabled:pointer-events-none',
        compact ? 'flex-1 min-w-0 py-1.5 text-[10px]' : 'w-14 py-2 text-[10px] leading-tight',
        active
          ? 'text-brand-700 dark:text-brand-200'
          : 'text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-100',
      )}
    >
      <span className={cn(
        'flex items-center justify-center rounded-xl transition-colors',
        compact ? 'w-12 h-7' : 'w-10 h-8',
        active ? 'bg-brand-100 dark:bg-brand-900/60' : item.lab ? 'bg-brand-50 text-brand-700 dark:bg-brand-950/50 dark:text-brand-300 group-hover:bg-brand-100 dark:group-hover:bg-brand-900/50' : 'group-hover:bg-gray-100 dark:group-hover:bg-gray-800',
      )}>
        <Icon size={compact ? 18 : 19} strokeWidth={active ? 2.25 : 2} />
      </span>
      <span className={cn('truncate max-w-full', item.lab && !active && 'text-brand-700 dark:text-brand-300')}>{item.label}</span>
    </button>
  );
};

/**
 * The main menu: a rail down the left on wider screens, a bar along the bottom on phones.
 * It is always there, so every part of the app is one click away.
 */
const AppNav = ({ view, onGo, hasFont, onHome, onOpenFonts, panelOpen, onTogglePanel, onShortcuts, darkMode, onToggleDark }) => {
  const current = navOf(view);
  return (
    <>
      <nav aria-label="Main" className="hidden md:flex w-[72px] shrink-0 flex-col items-center gap-1 py-3 border-r border-gray-200 dark:border-gray-800 bg-white/90 dark:bg-gray-900/90 backdrop-blur z-30">
        <AppLogo compact onHome={onHome} />
        <div className="w-8 border-t border-gray-200 dark:border-gray-800 my-2" aria-hidden="true" />
        {NAV_ITEMS.map(item => (
          <Item key={item.id} item={item} active={current === item.id} disabled={item.needsFont && !hasFont} onClick={() => onGo(item.id)} />
        ))}
        <div className="mt-auto flex flex-col items-center gap-1">
          <label className="w-10 h-10 flex items-center justify-center rounded-xl text-gray-500 dark:text-gray-400 hover:bg-gray-100 hover:text-gray-900 dark:hover:bg-gray-800 dark:hover:text-gray-100 cursor-pointer has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-500" title="Open fonts">
            <Upload size={18} /><input type="file" className="sr-only" accept={FONT_ACCEPT} multiple onChange={onOpenFonts} aria-label="Open fonts" />
          </label>
          <button type="button" onClick={onTogglePanel} className="w-10 h-10 flex items-center justify-center rounded-xl text-gray-500 dark:text-gray-400 hover:bg-gray-100 hover:text-gray-900 dark:hover:bg-gray-800 dark:hover:text-gray-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500" title={panelOpen ? 'Hide the side panel' : 'Show the side panel: fonts, settings and export'} aria-label={panelOpen ? 'Hide the side panel' : 'Show the side panel'} aria-pressed={panelOpen}>
            {panelOpen ? <PanelLeftClose size={18} /> : <PanelLeftOpen size={18} />}
          </button>
          <button type="button" onClick={onShortcuts} className="w-10 h-10 flex items-center justify-center rounded-xl text-gray-500 dark:text-gray-400 hover:bg-gray-100 hover:text-gray-900 dark:hover:bg-gray-800 dark:hover:text-gray-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500" title="Keyboard shortcuts (?)" aria-label="Keyboard shortcuts"><Keyboard size={18} /></button>
          <button type="button" onClick={onToggleDark} className="w-10 h-10 flex items-center justify-center rounded-xl text-gray-500 dark:text-gray-400 hover:bg-gray-100 hover:text-gray-900 dark:hover:bg-gray-800 dark:hover:text-gray-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500" title={darkMode ? 'Switch to light theme' : 'Switch to dark theme'} aria-label={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}>{darkMode ? <Sun size={18} /> : <Moon size={18} />}</button>
        </div>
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
