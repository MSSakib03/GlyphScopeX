// Small building blocks of the Studio window, in the app's own look (one colour and white: src/index.css).

import React, { memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import toast from 'react-hot-toast';
import { cn } from '../utils/utils';
import { backToButton, menuKeys, useDismiss, useMenuFocus } from './useDismiss';
import { MENUS, canRun, showKeys } from './commands';
import { keysNow, useKeySet } from './keySet';
import { useT } from '../fontlab/i18n';
import { PANEL_OPEN, folded } from './folded';
import { placeCard } from './toolbarFit';


/** A square icon button with a tooltip; `active` shows it pressed. `why`: it can't be used now, for this reason; a press says so. */
/** `name`: a short name under the icon on a phone, where no pointer can ask what it is. */
/** `of`: the command the button stands for, so that a key the user changed is the one it names. */
export const IconBtn = ({ icon, label: rawLabel, keys: usual, of = null, active = false, disabled = false, why = null, onClick, className, size = 16, name = null, ...rest }) => {
  const Icon = icon; useKeySet(); const keys = of ? [].concat(keysNow(of, usual))[0] : usual;
  const t = useT();
  const label = t(rawLabel);
  return (
  <button
    type="button" onClick={why ? () => toast(`${label}: ${t(why)}`, { id: 'cmd-why' }) : onClick} disabled={disabled} aria-disabled={why ? true : undefined} aria-label={label} aria-pressed={active || undefined}
    title={`${keys ? `${label} (${showKeys(keys)})` : label}${why ? `: ${t(why)}` : ''}`}
    className={cn('shrink-0 inline-flex items-center justify-center rounded-md transition-colors disabled:opacity-35 disabled:pointer-events-none',
      'w-8 h-8 text-gray-600 dark:text-gray-300 hover:bg-gray-100 hover:text-gray-900 dark:hover:bg-gray-800 dark:hover:text-white',
      name && 'max-sm:flex-col max-sm:gap-0.5', active && 'bg-brand-100 text-brand-800 hover:bg-brand-100 dark:bg-brand-800 dark:text-white dark:hover:bg-brand-700', why && 'opacity-35', className)}
    {...rest}
  ><Icon size={size} className="shrink-0" />{name && <span className="sm:hidden text-[9px] leading-none font-medium" aria-hidden="true">{t(name)}</span>}</button>
  );
};

/** A keyboard key as text. */
export const Kbd = ({ children }) => (
  <kbd className="for-keys px-1 py-px rounded border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 text-[11px] font-sans text-gray-500 dark:text-gray-400">{children}</kbd>
);

// (only the list it stands in scrolls: scrollIntoView moves everything around it too, also the page itself, which then stands cut off at the top)
const toTop = (el) => { let box = el?.parentElement; while (box && !(/auto|scroll/.test(getComputedStyle(box).overflowY) && box.scrollHeight > box.clientHeight)) box = box.parentElement; if (box && box !== document.scrollingElement) box.scrollTop += el.getBoundingClientRect().top - box.getBoundingClientRect().top; };

/** A folding section of the inspector. Its open state is remembered by `id`. */
export const Panel = ({ id, title, summary, children, actions, defaultOpen = true }) => {
  const t = useT();
  const [open, setOpen] = useState(() => (folded.has(id) ? false : folded.has(`+${id}`) ? true : defaultOpen)); const at = useRef(null);
  useEffect(() => { const on = (e) => { if (e.detail !== id) return; setOpen(true); requestAnimationFrame(() => toTop(at.current)); }; window.addEventListener(PANEL_OPEN, on); return () => window.removeEventListener(PANEL_OPEN, on); }, [id]);
  const toggle = () => {
    setOpen(o => !o);
    folded.delete(id); folded.delete(`+${id}`);
    if (open) folded.add(id); else if (!defaultOpen) folded.add(`+${id}`);
    try { localStorage.setItem('gsx-studio-folded', JSON.stringify([...folded])); } catch { /* private mode */ }
  };
  return (
    <section ref={at} data-panel={id} className="border-b border-gray-200 dark:border-gray-800">
      <div className="flex items-center gap-1 pl-2 pr-1.5 h-8 [@media(pointer:coarse)]:h-10">
        <button type="button" onClick={toggle} aria-expanded={open} className="flex-1 min-w-0 h-full flex items-center gap-1 text-left text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200">
          {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
          <span className="truncate">{t(title)}</span>
          {!open && summary && <span className="ml-1 normal-case tracking-normal font-normal text-gray-500 dark:text-gray-400 truncate">{summary}</span>}
        </button>
        {open && actions}
      </div>
      {open && <div className="px-3 pb-3">{children}</div>}
    </section>
  );
};

/** A list of commands as menu items; disabled ones say why. `onRun` runs one (the editor's own, which remembers it for Repeat). */
export const CommandList = ({ items, ctx, onDone, onRun = (c) => c.run(ctx), keys = true, tall = false }) => {
  const t = useT(); const ref = useRef(null);
  useMenuFocus(ref);
  return (
  <div ref={ref} role="menu" onKeyDown={menuKeys} className="py-1">
    {items.map((c, i) => {
      if (c === '-' || c.sep) return <div key={`s${i}`} role="separator" className="my-1 border-t border-gray-100 dark:border-gray-800" />;
      if (c.heading) return <div key={`h${i}`} className="px-3 pt-2 pb-0.5 text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">{c.heading}</div>;
      const ok = canRun(c, ctx);
      return (
        <button
          key={`${c.id ?? ''}${i}`} type="button" role={c.checked === undefined ? 'menuitem' : 'menuitemcheckbox'} aria-checked={c.checked === undefined ? undefined : !!c.checked} disabled={ok !== true}
          title={ok === true ? c.hint : typeof ok === 'string' ? ok : c.hint}
          onClick={() => { onDone?.(); onRun(c); }}
          className={cn('w-full flex items-center gap-3 px-3 py-1.5 text-left text-sm text-gray-700 dark:text-gray-200 hover:bg-brand-50 dark:hover:bg-gray-800 disabled:opacity-40 disabled:hover:bg-transparent', tall && 'min-h-10')}
        >
          <span className="flex-1 truncate">{t(c.label)}{c.checked && <span aria-hidden="true" className="ml-1 text-brand-600 dark:text-brand-300">✓</span>}</span>
          {keys && c.keys && <span className="for-keys text-[11px] text-gray-500 dark:text-gray-400 tabular-nums">{showKeys([].concat(c.keys)[0])}</span>}
        </button>
      );
    })}
  </div>
  );
};

/**
 * The menus as groups that open one at a time: the ☰ of a window too narrow for the menu bar. A screen that is
 * touched and has no keys gets rows a finger can take, and no keyboard shortcuts.
 */
export const FoldedMenus = ({ menus = MENUS, menuItems, ctx, onRun, onDone }) => {
  const t = useT(); const [open, setOpen] = useState(null);
  const touchOnly = typeof window !== 'undefined' && !!window.matchMedia?.('(hover: none) and (pointer: coarse)').matches;
  return (
    <div className="py-1" data-folded-menus>
      {menus.filter(m => menuItems[m.id]?.length).map((m) => { const on = open === m.id; const n = menuItems[m.id].filter(c => c.id).length; return (
        <div key={m.id} data-menu-group={m.id}>
          <button type="button" aria-expanded={on} onClick={(e) => { const el = e.currentTarget; setOpen(on ? null : m.id); if (!on) requestAnimationFrame(() => el.scrollIntoView?.({ block: 'nearest' })); }} className={cn('w-full flex items-center gap-2 px-3 min-h-10 text-left text-sm font-semibold hover:bg-brand-50 dark:hover:bg-gray-800', on ? 'text-brand-700 dark:text-brand-200' : 'text-gray-800 dark:text-gray-100')}>
            <ChevronRight size={14} className={cn('shrink-0 transition-transform', on && 'rotate-90')} /><span className="flex-1">{t(m.label)}</span><span className="text-[11px] font-normal text-gray-500 dark:text-gray-400 tabular-nums">{n}</span>
          </button>
          {on && <div className="border-y border-gray-100 dark:border-gray-800 bg-gray-50/70 dark:bg-gray-950/40"><CommandList items={menuItems[m.id]} ctx={ctx} onRun={onRun} onDone={onDone} keys={!touchOnly} tall={touchOnly} /></div>}
        </div>
      ); })}
    </div>
  );
};

/** The menu bar: File, Edit, Glyph… Each menu lists its commands (`menuItems[id]`). */
const MenuBarPlain = ({ menuItems, ctx, onRun }) => {
  const [open, setOpen] = useState(null);
  const ref = useRef(null);
  const t = useT();
  useDismiss(!!open, () => setOpen(null), ref);
  const menus = MENUS.filter(m => menuItems[m.id]?.length);
  // Left and Right go from menu to menu, Down opens the one in focus
  const onKeyDown = (e) => {
    const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; const down = e.key === 'ArrowDown' && !open;
    if (e.altKey || (!by && !down)) return;
    const at = menus.findIndex(m => m.id === (open || document.activeElement?.dataset.menu)); if (at < 0) return;
    e.preventDefault(); e.stopPropagation();
    const to = menus[(at + (by || 0) + menus.length) % menus.length];
    if (open || down) setOpen(to.id); else ref.current.querySelector(`[data-menu="${to.id}"]`)?.focus();
  };
  return (
    <nav ref={ref} onKeyDown={onKeyDown} className="hidden min-[1360px]:flex items-center" aria-label="Menus">
      {menus.map(m => (
        <div key={m.id} className="relative">
          <button
            type="button" data-menu={m.id} aria-haspopup="menu" aria-expanded={open === m.id}
            onClick={() => setOpen(o => (o === m.id ? null : m.id))}
            onPointerEnter={() => { if (open && open !== m.id) setOpen(m.id); }}
            className={cn('px-2 max-[1560px]:px-1.5 h-7 rounded-md text-[13px] text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800', open === m.id && 'bg-gray-100 dark:bg-gray-800 text-gray-900 dark:text-white')}
          >{t(m.label)}</button>
          {open === m.id && (
            <div className="absolute left-0 top-full mt-1 z-50 w-72 max-h-[calc(100vh-3.5rem)] overflow-y-auto custom-scrollbar rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-xl">
              <CommandList items={menuItems[m.id]} ctx={ctx} onRun={onRun} onDone={() => { backToButton(ref.current); setOpen(null); }} />
            </div>
          )}
        </div>
      ))}
    </nav>
  );
};
export const MenuBar = memo(MenuBarPlain); // drawn again only when the commands change

const acrossKeys = (e) => { // choices side by side: Left and Right as well
  const key = { ArrowLeft: 'ArrowUp', ArrowRight: 'ArrowDown' }[e.key];
  if (key) menuKeys({ key, currentTarget: e.currentTarget, preventDefault: () => e.preventDefault(), stopPropagation: () => e.stopPropagation() }); else menuKeys(e);
};
/**
 * A small pop-over attached to a button. `button` is given { open, toggle, aria }: `aria` goes on the button that opens it.
 * `menu` is the name of a list of choices (children with a menuitem role): the keyboard moves through it.
 * `free`: the button stands in a row that shows nothing outside itself (the tools of the toolbar), so the card is placed
 * in the window instead of in the row, where it would be cut off and nobody would see it.
 */
export const Popover = ({ button, children, align = 'left', className, menu = null, across = false, free = false }) => {
  const [open, setOpen] = useState(false);
  const ref = useRef(null); const card = useRef(null);
  // a menu that would leave the window is moved back into it, and opens upwards when there is more room there
  useLayoutEffect(() => {
    if (!open || !free) return undefined;
    const place = () => {
      const el = card.current; const home = ref.current?.getBoundingClientRect(); if (!el || !home) return;
      const at = placeCard(home, el.offsetWidth, align, window.innerWidth, window.innerHeight);
      Object.assign(el.style, { left: `${at.left}px`, top: `${at.top}px`, maxHeight: `${at.maxHeight}px`, overflowY: 'auto' });
    };
    place(); window.addEventListener('resize', place); return () => window.removeEventListener('resize', place);
  }, [open, free, align]);
  useLayoutEffect(() => {
    const el = card.current; if (!open || !el || free) return;
    ['translate', 'max-height', 'top', 'bottom', 'margin-bottom'].forEach(k => el.style.removeProperty(k));
    const b = el.getBoundingClientRect(); const over = b.right > window.innerWidth - 8 ? window.innerWidth - 8 - b.right : b.left < 8 ? 8 - b.left : 0;
    if (over) el.style.translate = `${over}px 0`;
    // what is around it can end before the window does (the main menu stands under the Studio on a phone)
    let floor = window.innerHeight; let roof = 0;
    for (let n = ref.current.parentElement; n && n !== document.body; n = n.parentElement) if (getComputedStyle(n).overflowY !== 'visible') { const q = n.getBoundingClientRect(); floor = Math.min(floor, q.bottom); roof = Math.max(roof, q.top); }
    if (b.bottom > floor - 8) {
      const home = ref.current.getBoundingClientRect(); const below = floor - 8 - b.top; const above = home.top - 12 - roof; const up = above > below; const room = up ? above : below;
      if (up) { el.style.top = 'auto'; el.style.bottom = '100%'; el.style.marginBottom = '4px'; }
      if (b.height > room) { el.style.maxHeight = `${Math.max(96, room)}px`; el.style.overflowY = 'auto'; }
    }
  }, [open, free]);
  useDismiss(open, () => setOpen(false), ref);
  useMenuFocus(card, open && !!menu);
  const close = () => { backToButton(document.activeElement?.closest('[data-pop]')); setOpen(false); };
  return (
    <div ref={ref} data-pop className="relative">
      {button({ open, toggle: () => setOpen(o => !o), aria: { 'aria-haspopup': 'menu', 'aria-expanded': open } })}
      {open && (
        <div ref={card} {...(menu && { role: 'menu', 'aria-label': menu, onKeyDown: across ? acrossKeys : menuKeys })} className={cn(free ? 'fixed' : 'absolute top-full mt-1', 'z-50 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-xl', !free && (align === 'right' ? 'right-0' : 'left-0'), className)}>
          {typeof children === 'function' ? children({ close }) : children}
        </div>
      )}
    </div>
  );
};
