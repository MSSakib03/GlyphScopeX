import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Search, CornerDownLeft, Type } from 'lucide-react';
import { cn } from '../utils/utils';
import { matchScore } from './editorUtils';

/**
 * Ctrl+K: find any command or glyph by typing (FontLab's Commands palette, with glyphs added).
 *
 * command: { id, label, group, keys?, keywords?, run(), disabled?: string (why it can't run now) }
 * glyph:   found by its character, name or U+ code; picking it opens it.
 */
const CommandPalette = ({ open, onClose, commands, glyphs = [], onGlyph, placeholder = 'Type a command or a glyph (ক, A, U+0995, f_i)…' }) => {
  const [q, setQ] = useState('');
  const [at, setAt] = useState(0);
  const inputRef = useRef(null);
  const listRef = useRef(null);
  // a fresh search each time it opens
  const [wasOpen, setWasOpen] = useState(open);
  if (wasOpen !== open) { setWasOpen(open); if (open) { setQ(''); setAt(0); } }
  useEffect(() => { if (open) setTimeout(() => inputRef.current?.focus(), 0); }, [open]);

  const results = useMemo(() => {
    const s = q.trim();
    const cmds = commands
      .map(c => ({ c, score: matchScore(`${c.label} ${c.group || ''} ${c.keywords || ''}`, s) }))
      .filter(x => x.score > 0)
      .sort((a, b) => (b.score - a.score) || (a.c.disabled ? 1 : 0) - (b.c.disabled ? 1 : 0))
      .slice(0, s ? 30 : 60)
      .map(x => ({ kind: 'command', ...x.c }));
    let found = [];
    if (s && onGlyph) {
      const u = /^(?:u\+|0x|uni)?([0-9a-f]{4,6})$/i.exec(s);
      const cps = [...s];
      found = glyphs.map((g, i) => ({ g, i })).filter(({ g }) => !g.removed && (
        (u && g.unicodes.includes(parseInt(u[1], 16)))
        || (cps.length === 1 && g.unicodes.includes(s.codePointAt(0)))
        || g.name.toLowerCase() === s.toLowerCase()
        || (s.length > 1 && g.name.toLowerCase().startsWith(s.toLowerCase()))
      )).slice(0, 8).map(({ g, i }) => ({ kind: 'glyph', id: `g${i}`, gid: i, label: g.name, char: g.unicodes[0] !== undefined ? String.fromCodePoint(g.unicodes[0]) : '' }));
    }
    return [...found, ...cmds];
  }, [q, commands, glyphs, onGlyph]);

  useEffect(() => { listRef.current?.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'nearest' }); }, [at]);

  const run = (r) => {
    if (!r) return;
    if (r.kind === 'glyph') { onClose(); onGlyph(r.gid); return; }
    if (r.disabled) return;
    onClose();
    setTimeout(() => r.run(), 0);
  };

  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-start justify-center pt-[12vh] px-3 bg-gray-950/40 backdrop-blur-[1px]" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-label="Find a command or glyph" className="w-full max-w-xl rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-2xl overflow-hidden animate-fade-in">
        <div className="flex items-center gap-2 px-3 border-b border-gray-100 dark:border-gray-800">
          <Search size={16} className="text-gray-400 shrink-0" />
          <input
            ref={inputRef} value={q} onChange={(e) => { setQ(e.target.value); setAt(0); }} placeholder={placeholder}
            role="combobox" aria-expanded="true" aria-controls="cmdk-list" aria-activedescendant={results[at] ? `cmdk-${results[at].id}` : undefined}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') { e.preventDefault(); setAt(a => Math.min(results.length - 1, a + 1)); }
              else if (e.key === 'ArrowUp') { e.preventDefault(); setAt(a => Math.max(0, a - 1)); }
              else if (e.key === 'Enter') { e.preventDefault(); run(results[at]); }
              else if (e.key === 'Escape') { e.preventDefault(); onClose(); }
            }}
            className="flex-1 min-w-0 py-3 bg-transparent text-sm text-gray-900 dark:text-gray-100 placeholder:text-gray-400 focus:outline-none"
          />
          <kbd className="hidden sm:inline text-[10px] text-gray-400 border border-gray-200 dark:border-gray-700 rounded px-1.5 py-0.5">Esc</kbd>
        </div>
        <ul id="cmdk-list" ref={listRef} role="listbox" className="max-h-[55vh] overflow-y-auto py-1 custom-scrollbar">
          {!results.length && <li className="px-4 py-6 text-center text-xs text-gray-500 dark:text-gray-400">Nothing matches “{q}”.</li>}
          {results.map((r, i) => (
            <li
              key={r.id} id={`cmdk-${r.id}`} role="option" aria-selected={i === at} aria-disabled={!!r.disabled} data-active={i === at}
              onMouseEnter={() => setAt(i)} onClick={() => run(r)}
              className={cn('mx-1 px-3 py-2 rounded-lg flex items-center gap-3 cursor-pointer text-sm', i === at ? 'bg-brand-50 dark:bg-brand-900/30' : '', r.disabled && 'opacity-60 cursor-default')}
            >
              {r.kind === 'glyph' ? (
                <span className="w-7 h-7 shrink-0 rounded-md bg-gray-100 dark:bg-gray-800 flex items-center justify-center text-base text-gray-800 dark:text-gray-100">{r.char || <Type size={13} />}</span>
              ) : r.icon ? <r.icon size={15} className="shrink-0 text-gray-400" /> : <span className="w-[15px] shrink-0" />}
              <span className="flex-1 min-w-0">
                <span className="block truncate text-gray-800 dark:text-gray-100">{r.kind === 'glyph' ? <>Open glyph <b>{r.label}</b></> : r.label}</span>
                {r.disabled ? <span className="block truncate text-[11px] text-gray-500 dark:text-gray-400">{r.disabled}</span> : r.group && <span className="block truncate text-[11px] text-gray-400">{r.group}</span>}
              </span>
              {r.keys && <kbd className="shrink-0 text-[10px] text-gray-500 dark:text-gray-400 border border-gray-200 dark:border-gray-700 rounded px-1.5 py-0.5">{r.keys}</kbd>}
              {i === at && !r.disabled && <CornerDownLeft size={13} className="shrink-0 text-gray-400" />}
            </li>
          ))}
        </ul>
      </div>
    </div>,
    document.body,
  );
};

export default CommandPalette;
