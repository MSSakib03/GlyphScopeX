// Ctrl+K: one box for every command, glyph and Studio page. "What does it do?" turns it into the help to search:
// the same commands with what they are for, and the help of every tool and page.

import { useT } from '../fontlab/i18n';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Search, CornerDownLeft, CircleHelp } from 'lucide-react';
import { cn } from '../utils/utils';
import { DialogPanel } from '../components/UIComponents';
import { fingerOnly, helpRows } from './traceFlow';
import { canRun, keyText, searchCommands, showKeys } from './commands';
import { helpEntries, searchHelp, takeExplain } from './helpList';
import { matches, oneCode } from '../editor/glyphSearch';
import { charOf, hex } from '../fontlab/labUtils';

// A word like "extremes" means a command, not its letters: glyphs match by one character, a
// code point, a /name, text in a non-Latin script, or a name containing the word
const glyphWanted = (g, q) => [...q].length === 1 || /^(u\+|\/)/i.test(q) || /[^\u0020-\u024F\s]/.test(q) || g.name.toLowerCase().includes(q.toLowerCase().replace(/^\//, ''));

const CommandPalette = ({ commands, ctx, project, onRun = (c) => c.run(ctx), onGlyph, onClose }) => {
  const t = useT();
  // where the keyboard was: a dialog opened from here gives the focus back to it
  const [opener] = useState(() => (typeof document === 'undefined' ? null : document.activeElement));
  const [q, setQ] = useState('');
  const [at, setAt] = useState(0);
  const [explain, setExplain] = useState(takeExplain); // the help to search, instead of commands to run
  const inputRef = useRef(null);
  const listRef = useRef(null);
  const explainRef = useRef(null);
  useEffect(() => { inputRef.current?.focus(); }, []);
  // Esc closes it wherever the focus is
  useEffect(() => { const key = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(); } }; window.addEventListener('keydown', key, true); return () => window.removeEventListener('keydown', key, true); }, [onClose]);

  const results = useMemo(() => {
    if (explain) return searchHelp(helpEntries(commands).map(e => ({ ...e, title: t(e.title), text: t(e.text) })), q).slice(0, 60).map(e => ({ kind: 'help', e, ok: e.c ? canRun(e.c, ctx) : null }));
    const cmds = searchCommands(commands.map(c => (c.label ? { ...c, names: [...(c.names || []), t(c.label)] } : c)), q).slice(0, 40).map(c => ({ kind: 'cmd', c, ok: canRun(c, ctx) }));
    const glyphs = [];
    if (project && q.trim()) {
      for (let i = 0; i < project.glyphs.length && glyphs.length < 30; i++) {
        if (!project.glyphs[i].removed && glyphWanted(project.glyphs[i], q.trim()) && matches(project, i, q.trim())) glyphs.push({ kind: 'glyph', gid: i });
      }
    }
    // a lone character or glyph name: glyphs first
    const glyphFirst = q.trim() && ([...q.trim()].length === 1 || (project && oneCode(project, q) !== null) || /^[/\\]|^u\+/i.test(q.trim()));
    return glyphFirst ? [...glyphs, ...cmds] : [...cmds, ...glyphs];
  }, [commands, ctx, project, q, t, explain]);
  useEffect(() => { listRef.current?.querySelector(`[data-i="${at}"]`)?.scrollIntoView({ block: 'nearest' }); }, [at]);

  const choose = (r) => {
    if (!r) return;
    if (r.kind === 'glyph') { onClose(); onGlyph(r.gid); return; }
    if (r.kind === 'help') { if (!r.e.c || r.ok !== true) return; if (opener?.isConnected && opener !== document.body) opener.focus({ preventScroll: true }); onClose(); onRun(r.e.c); return; }
    if (r.ok !== true) return;
    if (opener?.isConnected && opener !== document.body) opener.focus({ preventScroll: true });
    onClose();
    onRun(r.c);
  };

  return (
    <div className="fixed inset-0 z-[80] bg-gray-950/30 backdrop-blur-[1px] flex items-start justify-center pt-[12vh] px-3" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <DialogPanel role="dialog" aria-modal="true" aria-label="Commands and glyphs" onKeyDown={(e) => { if (e.key === 'Tab' && !e.defaultPrevented) { e.preventDefault(); (document.activeElement === inputRef.current ? explainRef.current : inputRef.current)?.focus(); } } /* the arrows go through the list: the box and the switch beside it are the two stops of Tab */} className="touch-40 w-full max-w-xl rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-2xl overflow-hidden">
        <div className="flex items-center gap-2 px-3 border-b border-gray-200 dark:border-gray-800">
          <Search size={16} className="text-gray-500 dark:text-gray-400" />
          <input
            ref={inputRef} role="combobox" aria-expanded="true" aria-autocomplete="list" aria-controls="palette-list" aria-activedescendant={results.length ? `palette-${at}` : undefined} aria-label={explain ? t('Search the help') : t('Find a command or glyph')} value={q} onChange={(e) => { const v = e.target.value; if (!explain && v.startsWith('?')) { setExplain(true); setQ(v.slice(1).trimStart()); } else setQ(v); setAt(0); }} placeholder={explain ? t('What do you want to do? Try: space, undo, bold…') : t('Type a command, a character or a glyph name…')}
            className="flex-1 h-11 bg-transparent text-sm text-gray-900 dark:text-white placeholder:text-gray-400 focus:outline-none"
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') { e.preventDefault(); setAt(a => Math.min(results.length - 1, a + 1)); }
              else if (e.key === 'ArrowUp') { e.preventDefault(); setAt(a => Math.max(0, a - 1)); }
              else if (e.key === 'Enter') { e.preventDefault(); choose(results[at]); }
            }}
          />
          <button ref={explainRef} type="button" aria-pressed={explain} onClick={() => { setExplain(x => !x); setAt(0); inputRef.current?.focus(); }} title={t('Read what each command, tool and page is for (or type ? first)')}
            className={cn('shrink-0 inline-flex items-center gap-1.5 h-8 [@media(pointer:coarse)]:h-10 px-2 rounded-md text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500', explain ? 'bg-brand-600 text-white' : 'text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800')}><CircleHelp size={14} aria-hidden="true" />{t('What does it do?')}</button>
        </div>
        <div ref={listRef} id="palette-list" role="listbox" aria-label="Results" className="max-h-[55vh] overflow-y-auto custom-scrollbar py-1">
          {!results.length && <p className="px-4 py-6 text-center text-sm text-gray-500 dark:text-gray-400">Nothing matches.</p>}
          {results.map((r, i) => {
            if (r.kind === 'help') {
              const { e, ok } = r; const open = i === at;
              return (
                <button key={e.id} id={`palette-${i}`} role="option" aria-selected={open} tabIndex={-1} data-i={i} data-help={e.kind} type="button" onClick={() => (open ? choose(r) : setAt(i))} onPointerMove={(ev) => { if (ev.pointerType === 'mouse') setAt(i); }}
                  className={cn('w-full flex items-start gap-3 px-3 py-2 text-left text-sm', open ? 'bg-brand-50 dark:bg-gray-800' : '')}>
                  <span className="w-[5.5rem] shrink-0 pt-0.5 text-[11px] text-gray-600 dark:text-gray-400">{t(e.where)}</span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-gray-900 dark:text-white">{e.title}</span>
                    {e.text && <span className={cn('block text-xs leading-snug text-gray-600 dark:text-gray-300', !open && 'truncate')}>{keyText(e.text)}</span>}
                    {open && e.how.length > 0 && <span className="block mt-1 space-y-0.5">{helpRows(e.how).map(([act, does]) => <span key={act} className="block text-xs leading-snug text-gray-600 dark:text-gray-300"><span className="font-medium text-gray-900 dark:text-white">{keyText(t(act))}</span>: {keyText(t(does))}</span>)}</span>}
                    {open && e.c && <span className="block mt-1 text-[11px] text-gray-600 dark:text-gray-400">{ok === true ? fingerOnly() ? t('Tap it again to do it.') : t('Enter does it now.') : typeof ok === 'string' ? ok : t('Not to be used just now.')}</span>}
                  </span>
                  {e.keys && <span className="for-keys shrink-0 pt-0.5 text-[11px] text-gray-600 dark:text-gray-400">{showKeys(e.keys)}</span>}
                </button>
              );
            }
            if (r.kind === 'glyph') {
              const g = project.glyphs[r.gid];
              return (
                <button key={`g${r.gid}`} id={`palette-${i}`} role="option" aria-selected={i === at} tabIndex={-1} data-i={i} type="button" onClick={() => choose(r)} onPointerMove={() => setAt(i)}
                  className={cn('w-full flex items-center gap-3 px-3 py-1.5 text-left text-sm', i === at ? 'bg-brand-50 dark:bg-gray-800' : '')}>
                  <span className="w-7 text-center text-lg leading-none text-gray-800 dark:text-gray-100">{charOf(g) || '·'}</span>
                  <span className="flex-1 truncate text-gray-700 dark:text-gray-200">{g.name}</span>
                  <span className="text-[11px] text-gray-600 dark:text-gray-400 tabular-nums">{g.unicodes[0] !== undefined ? hex(g.unicodes[0]) : 'glyph'}</span>
                </button>
              );
            }
            const { c, ok } = r;
            return (
              <button key={c.id || `c${i}`} id={`palette-${i}`} role="option" aria-selected={i === at} tabIndex={-1} data-i={i} type="button" onClick={() => choose(r)} onPointerMove={() => setAt(i)} disabled={ok !== true}
                title={typeof ok === 'string' ? ok : c.hint}
                className={cn('w-full flex items-center gap-3 px-3 py-1.5 text-left text-sm disabled:opacity-45', i === at ? 'bg-brand-50 dark:bg-gray-800' : '')}>
                <span className="w-16 shrink-0 text-[11px] text-gray-600 dark:text-gray-400 truncate">{t(c.menuLabel || '')}</span>
                <span className="flex-1 min-w-0">
                  <span className="block truncate text-gray-800 dark:text-gray-100">{t(c.label)}</span>
                  {typeof ok === 'string' && i === at && <span className="block text-[11px] text-amber-700 dark:text-amber-400 truncate">{ok}</span>}
                </span>
                {c.keys && <span className="for-keys text-[11px] text-gray-600 dark:text-gray-400">{showKeys([].concat(c.keys)[0])}</span>}
                {i === at && ok === true && <CornerDownLeft size={13} className="text-gray-600 dark:text-gray-400" />}
              </button>
            );
          })}
        </div>
      </DialogPanel>
    </div>
  );
};

export default CommandPalette;
