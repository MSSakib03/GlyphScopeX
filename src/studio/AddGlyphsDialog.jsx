// Add glyphs: type characters, code points or ranges, or glyph names; or pick a whole set; or pick
// whole Unicode blocks (every character of the block the font lacks).

import React, { useMemo, useState } from 'react';
import { X, AlertTriangle } from 'lucide-react';
import { Button, DialogPanel } from '../components/UIComponents';
import { cn, plural, tabKeys } from '../utils/utils';
import { useEscape } from './toolHelpers';
import { glyphListForCps, TARGET_SETS, LANGUAGES, targetSet } from './glyphSets';
import { GLYPH_NAME_RULE } from '../fontlab/engine/kerning';
import { SCRIPTS, scriptAnswers } from '../fontlab/engine/scripts';
import { blockByName, coverageOfBlock } from '../fontlab/engine/unicodeBlocks';
import { NO_CODE, typedGlyphs } from './noCode';
import BlockPicker from './BlockPicker';
import { dialogBody, dialogFit, fieldCls, labelCls } from './styles';
import { useT } from '../fontlab/i18n';

// Above this many new glyphs (a CJK block, say) the dialog asks again before adding
const BIG = 3000;

const AddGlyphsDialog = ({ project, onAdd, onClose }) => {
  const t = useT();
  useEscape(onClose);
  const [mode, setMode] = useState('text'); // text | blocks
  const [text, setText] = useState('');
  const [blocks, setBlocks] = useState([]);
  const [sure, setSure] = useState(false);
  const { list: textList, noCode, fresh } = useMemo(() => typedGlyphs(text, project), [text, project]);
  const blockList = useMemo(() => glyphListForCps(blocks.flatMap(name => coverageOfBlock(project, blockByName(name)).missing), project), [blocks, project]);
  // letters with marks that have no code, each a glyph of its own with a rule: those not there yet
  const list = mode === 'blocks' ? blockList : textList; const own = mode === 'text' ? fresh : []; const count = list.length + own.length;
  const big = list.length > BIG;
  const toggleBlock = (name) => { setSure(false); setBlocks(b => (b.includes(name) ? b.filter(x => x !== name) : [...b, name])); };
  // spaces and the comma part the words of the list, so they go in by their code points
  const addSet = (s) => {
    const chars = s.cps.map(cp => String.fromCodePoint(cp)); const parts = (ch) => /[\s,]/.test(ch);
    const codes = chars.filter(parts).map(ch => `U+${ch.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}`);
    setText(x => [x.trim(), chars.filter(ch => !parts(ch)).join(''), ...codes].filter(Boolean).join(' '));
  };
  const [q, setQ] = useState('');
  const hits = useMemo(() => {
    const k = q.trim().toLowerCase();
    if (!k) return [];
    const langs = LANGUAGES.filter(l => l.name.toLowerCase().includes(k) || l.code === k).slice(0, 6).map(l => ({ id: `lang:${l.code}`, label: l.name }));
    const scripts = SCRIPTS.filter(sc => scriptAnswers(sc.id, k) || sc.id.toLowerCase() === k).slice(0, 4).map(sc => ({ id: `script:${sc.id}`, label: `${t('All of')} ${sc.name}` }));
    return [...langs, ...scripts];
  }, [q, t]);
  const add = () => {
    if (!count) return;
    if (big && !sure) { setSure(true); return; }
    onAdd(list, own.length ? noCode : []); onClose();
  };
  const tabCls = (on) => cn('px-3 py-1 rounded-md text-xs font-medium', on ? 'bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-sm' : 'text-gray-600 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200');
  return (
    <div className="fixed inset-0 z-[70] bg-gray-950/40 flex items-start justify-center pt-[8vh] px-3" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <DialogPanel role="dialog" aria-modal="true" aria-label={t('Add glyphs')} className={cn(dialogFit, 'w-full max-w-xl rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 shadow-2xl')}>
        <div className="shrink-0 flex items-center gap-3 px-4 min-h-[2.75rem] py-1 border-b border-gray-100 dark:border-gray-800">
          <h2 className="text-sm font-semibold text-gray-900 dark:text-white">{t('Add glyphs')}</h2>
          <div className="flex gap-0.5 p-0.5 rounded-lg bg-gray-100 dark:bg-gray-800" role="tablist" aria-label={t('How to add')} onKeyDown={tabKeys}>
            <button type="button" role="tab" aria-selected={mode === 'text'} onClick={() => setMode('text')} className={tabCls(mode === 'text')}>{t('Characters and names')}</button>
            <button type="button" role="tab" aria-selected={mode === 'blocks'} onClick={() => setMode('blocks')} className={tabCls(mode === 'blocks')}>{t('Unicode blocks')}</button>
          </div>
          <div className="flex-1" />
          <button type="button" onClick={onClose} aria-label={t('Close')} className="p-1 rounded text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"><X size={16} /></button>
        </div>
        <div className={dialogBody}>
        {mode === 'text' ? (
          <div className="p-4 space-y-3">
            <label className="block">
              <span className={labelCls}>{t('Characters, code points (U+0995, U+0995-U+09A0) or names (a.ss01 f_i)')}</span>
              <textarea autoFocus rows={3} value={text} onChange={(e) => { setSure(false); setText(e.target.value); }} placeholder="abc কখগ بتث U+0915-U+0939 a.sc beh-ar.init" className={cn(fieldCls, 'mt-1 text-sm')} onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && count) add(); }} />
            </label>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('Letters of a language or script: Hindi, Arabic, Thai, Cyrillic…')} aria-label={t('Find a language or script')} className={cn(fieldCls, 'text-xs')} />
            {hits.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {hits.map(h => <button key={h.id} type="button" onClick={() => { const s = targetSet(h.id); if (s) addSet(s); setQ(''); }} className="px-2 py-1 rounded-full border border-brand-300 dark:border-brand-700 text-[11px] text-brand-700 dark:text-brand-300 hover:bg-brand-50 dark:hover:bg-gray-800">+ {h.label}</button>)}
              </div>
            )}
            <div className="flex flex-wrap gap-1.5">
              {TARGET_SETS.map(s => <button key={s.id} type="button" onClick={() => addSet(s)} className="px-2 py-1 rounded-full border border-gray-300 dark:border-gray-700 text-[11px] text-gray-600 dark:text-gray-300 hover:border-brand-400">+ {s.label}</button>)}
            </div>
            <p className="text-xs text-gray-500 dark:text-gray-400 min-h-[1rem]">{list.length ? `${plural(list.length, 'new glyph')}: ${list.slice(0, 16).map(x => x.name).join(', ')}${list.length > 16 ? '…' : ''}` : text.trim() && !textList.refused.length && !own.length ? t('All of these are in the font already.') : ''}</p>
            {own.length > 0 && <p role="status" data-no-code className="text-xs text-gray-600 dark:text-gray-300"><bdi className="text-sm text-gray-900 dark:text-white">{own.slice(0, 20).join(' ')}{own.length > 20 ? ' …' : ''}</bdi> {t(NO_CODE[own.length === 1 ? 0 : 1])}</p>}
            {textList.refused.length > 0 && <p className="text-xs text-amber-700 dark:text-amber-300 break-words">{t('Left out: {n}.', { n: textList.refused.slice(0, 8).join(', ') })} {t(GLYPH_NAME_RULE)}</p>}
          </div>
        ) : (
          <div className="p-4 space-y-3">
            <p className="text-xs text-gray-500 dark:text-gray-400">{t('Pick one or more blocks: every character of them the font lacks is added as an empty glyph, ready to draw. The numbers show how many the font has of each.')}</p>
            <BlockPicker project={project} selected={blocks} onToggle={toggleBlock} listClassName="max-h-[40vh]" />
            <p className="text-xs text-gray-600 dark:text-gray-300 min-h-[1rem]">
              {blocks.length ? (list.length ? t(blocks.length === 1 ? 'New glyphs from this block: {n}' : 'New glyphs from {b} blocks: {n}', { n: list.length.toLocaleString(), b: blocks.length }) : t('The font has every character of these blocks already.')) : t('No block chosen yet.')}
            </p>
          </div>
        )}
        {(big || list.cut) && (
          <div className="px-4 pb-4 space-y-3">
            {list.cut && <p className="text-xs text-amber-700 dark:text-amber-300">{t(mode === 'text' ? 'A font holds 65,535 glyphs at most, so the range was cut.' : 'A font holds 65,535 glyphs at most, so not all of these characters are added.')}</p>}
            {big && (
              <p className={cn('flex items-start gap-2 p-2.5 rounded-lg text-xs', sure ? 'bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-100' : 'bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-200')}>
                <AlertTriangle size={14} className="shrink-0 mt-0.5" />
                <span>{t('That is a lot of glyphs: the font gets bigger and slower to work with. Fonts for Chinese, Japanese or Korean often start from the everyday characters of a language instead.')}{sure ? ` ${t('Click Add again to add them all.')}` : ''}</span>
              </p>
            )}
          </div>
        )}
        </div>
        <div className="shrink-0 flex justify-end gap-2 px-4 py-3 border-t border-gray-100 dark:border-gray-800">
          <Button variant="secondary" onClick={onClose}>{t('Cancel')}</Button>
          <Button onClick={add} disabled={!count}>{count === 1 ? t('Add 1 glyph') : count ? t('Add {n} glyphs', { n: count.toLocaleString() }) : t('Add')}</Button>
        </div>
      </DialogPanel>
    </div>
  );
};

export default AddGlyphsDialog;
