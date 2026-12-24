// A searchable list of every Unicode block, to pick one or several (Add glyphs, New font). Each row
// shows the block's range, a few of its characters and how many of them the font has.

import React, { useMemo, useState } from 'react';
import { Search, Check } from 'lucide-react';
import { cn } from '../utils/utils';
import { UNICODE_BLOCKS, assignedIn, blockCoverage, blockOf, blockRangeLabel, scriptOfBlock } from '../fontlab/engine/unicodeBlocks';
import { scriptName } from '../fontlab/engine/scripts';
import { fieldCls } from './styles';
import { useT } from '../fontlab/i18n';

const sampleOf = (b) => {
  const out = [];
  for (const cp of assignedIn(b)) {
    const ch = String.fromCodePoint(cp);
    if (/[\p{L}\p{N}\p{S}]/u.test(ch)) out.push(ch);
    if (out.length >= 4) break;
  }
  return out.join(' ');
};

const BlockPicker = ({ project = null, selected = [], onToggle, className, listClassName = 'max-h-64' }) => {
  const t = useT();
  const [q, setQ] = useState('');
  // every block with characters, with what the font has of it
  const rows = useMemo(() => {
    const have = new Map((project ? blockCoverage(project) : []).map(r => [r.block.name, r.have]));
    return UNICODE_BLOCKS.map(b => ({ block: b, total: assignedIn(b).length, have: have.get(b.name) || 0 })).filter(r => r.total > 0);
  }, [project]);
  const shown = useMemo(() => {
    const k = q.trim().toLowerCase();
    if (!k) return rows;
    // a code point (U+0980, 0x980, 980) or a typed character finds its block
    const typed = q.trim().normalize('NFC');
    const hexM = /^(?:u\+|0x)?([0-9a-f]{2,6})$/i.exec(k);
    const cpBlock = hexM ? blockOf(parseInt(hexM[1], 16)) : /^\P{M}?\p{M}*$/u.test(typed) && typed.codePointAt(0) > 0x7F ? blockOf(typed.codePointAt(0)) : null;
    return rows.filter(r => r.block === cpBlock || r.block.name.toLowerCase().includes(k) || scriptName(scriptOfBlock(r.block)).toLowerCase().includes(k));
  }, [rows, q]);
  const on = new Set(selected);
  return (
    <div className={className}>
      <div className="relative">
        <Search size={13} className="absolute left-2 top-1/2 -translate-y-1/2 text-gray-500 dark:text-gray-400" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('Find a block: Bengali, Arabic, CJK, Mongolian, U+0980, ক…')} aria-label={t('Find a Unicode block')} className={cn(fieldCls, 'pl-7')} />
      </div>
      <ul className={cn('mt-1.5 overflow-y-auto custom-scrollbar rounded-lg border border-gray-200 dark:border-gray-800 divide-y divide-gray-100 dark:divide-gray-800', listClassName)} aria-label={t('Unicode blocks')}>
        {shown.map(({ block: b, total, have }) => {
          const picked = on.has(b.name);
          const done = have >= total;
          return (
            <li key={b.name}>
              <button type="button" onClick={() => onToggle(b.name)} aria-pressed={picked}
                className={cn('w-full flex items-center gap-2 px-2.5 py-1.5 text-left text-xs', picked ? 'bg-brand-50 dark:bg-brand-950/50' : 'hover:bg-gray-50 dark:hover:bg-gray-800/60')}>
                <span className={cn('w-3.5 h-3.5 shrink-0 rounded border flex items-center justify-center', picked ? 'bg-brand-600 border-brand-600 text-white' : 'border-gray-300 dark:border-gray-600')}>{picked && <Check size={10} />}</span>
                <span className="flex-1 min-w-0">
                  <span className="block truncate text-gray-800 dark:text-gray-100">{b.name}</span>
                  <span className="block truncate text-[10px] text-gray-500 dark:text-gray-400 tabular-nums">{blockRangeLabel(b)}</span>
                </span>
                <span className="hidden sm:block w-20 truncate text-right text-sm text-gray-500 dark:text-gray-400">{sampleOf(b)}</span>
                <span className={cn('w-24 shrink-0 text-right text-[11px] tabular-nums', done ? 'text-emerald-700 dark:text-emerald-400' : 'text-gray-500 dark:text-gray-400')}>
                  {project ? `${have.toLocaleString()} / ${total.toLocaleString()}` : total.toLocaleString()}
                </span>
              </button>
            </li>
          );
        })}
        {!shown.length && <li className="px-3 py-3 text-xs text-gray-500 dark:text-gray-400">{t('No block matches.')}</li>}
      </ul>
    </div>
  );
};

export default BlockPicker;
