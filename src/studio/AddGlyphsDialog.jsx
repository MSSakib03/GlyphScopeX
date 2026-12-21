// Add glyphs: type characters, code points or ranges, or glyph names; or pick a whole set.

import React, { useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { Button } from '../components/UIComponents';
import { cn, plural } from '../utils/utils';
import { parseGlyphList, TARGET_SETS } from './glyphSets';
import { fieldCls, labelCls } from './styles';

const AddGlyphsDialog = ({ project, onAdd, onClose }) => {
  const [text, setText] = useState('');
  const list = useMemo(() => parseGlyphList(text, project), [text, project]);
  const addSet = (t) => setText(s => `${s} ${t.cps.map(cp => String.fromCodePoint(cp)).filter(ch => ch.trim()).join('')}`.trim());
  return (
    <div className="fixed inset-0 z-[70] bg-gray-950/40 flex items-start justify-center pt-[10vh] px-3" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-label="Add glyphs" className="w-full max-w-lg rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 shadow-2xl">
        <div className="flex items-center px-4 h-11 border-b border-gray-100 dark:border-gray-800">
          <h2 className="flex-1 text-sm font-semibold text-gray-900 dark:text-white">Add glyphs</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="p-1 rounded text-gray-400 hover:text-gray-700"><X size={16} /></button>
        </div>
        <div className="p-4 space-y-3">
          <label className="block">
            <span className={labelCls}>Characters, code points (U+0995, U+0995-U+09A0) or names (a.ss01 f_i)</span>
            <textarea autoFocus rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder="কখগ abc U+09E6-U+09EF a.sc" className={cn(fieldCls, 'mt-1 text-sm')} onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && list.length) { onAdd(list); onClose(); } }} />
          </label>
          <div className="flex flex-wrap gap-1.5">
            {TARGET_SETS.map(t => <button key={t.id} type="button" onClick={() => addSet(t)} className="px-2 py-1 rounded-full border border-gray-300 dark:border-gray-700 text-[11px] text-gray-600 dark:text-gray-300 hover:border-brand-400">+ {t.label}</button>)}
          </div>
          <p className="text-xs text-gray-500 min-h-[1rem]">{list.length ? `${plural(list.length, 'new glyph')}: ${list.slice(0, 16).map(x => x.name).join(', ')}${list.length > 16 ? '…' : ''}` : text.trim() ? 'All of these are in the font already.' : ''}</p>
        </div>
        <div className="flex justify-end gap-2 px-4 py-3 border-t border-gray-100 dark:border-gray-800">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={() => { onAdd(list); onClose(); }} disabled={!list.length}>Add {list.length ? plural(list.length, 'glyph') : ''}</Button>
        </div>
      </div>
    </div>
  );
};

export default AddGlyphsDialog;
