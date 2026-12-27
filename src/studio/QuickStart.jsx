// A new font in one screen: its name, what it writes, and how to begin. Everything else is
// worked out; "More settings" leads to the full steps with the same choices filled in.

import React from 'react';
import { ChevronLeft, PenTool, Images, LayoutGrid, Copy, FileUp, SlidersHorizontal, Check } from 'lucide-react';
import { Button, OpenFontsButton } from '../components/UIComponents';
import { cn, plural } from '../utils/utils';
import { useT } from '../fontlab/i18n';
import { fieldCls, labelCls } from './styles';

const QUICK_SETS = [
  { id: 'bn', picks: ['lang:bn'], label: 'Bangla', sample: 'অ ক খ' },
  { id: 'en', picks: ['lang:en'], label: 'English', sample: 'A B a' },
  { id: 'both', picks: ['lang:bn', 'lang:en'], label: 'Bangla and English', sample: 'ক A' },
  { id: 'hi', picks: ['lang:hi'], label: 'Hindi', sample: 'अ क ख' },
  { id: 'ar', picks: ['lang:ar'], label: 'Arabic', sample: 'ا ب ج' },
];
const same = (a, b) => a.length === b.length && a.every(x => b.includes(x));

const QuickStart = ({ family, setFamily, picks, onPicks, begin, setBegin, start, setStart, fontList, onOpenFonts, baseId, setBaseId, svgCount, onSvgs, busy, count, lacks = null, onCreate, onMore, onBack }) => {
  const t = useT();
  const way = begin === 'empty' ? start || 'draw' : begin;
  const ways = [
    ['draw', PenTool, 'Draw on screen', 'Pen, brush, pencil and shapes'],
    ['pictures', Images, 'Photos of letters', 'One letter in each picture'],
    ['sheet', LayoutGrid, 'A page from a notebook', 'All the letters on one sheet'],
    ['svg', FileUp, 'SVG drawings', 'Files named after their letter'],
    ['copy', Copy, 'Start from a font', 'Its letters and widths, without kerning or rules'],
  ];
  const choose = (id) => {
    if (id === 'svg' || id === 'copy') { setBegin(id); setStart(null); } else { setBegin('empty'); setStart(id === 'draw' ? null : id); }
  };
  const custom = !QUICK_SETS.some(s => same(s.picks, picks));
  return (
    <div data-wizard className="max-w-2xl mx-auto animate-fade-in space-y-7 py-2">
      <div className="flex items-center gap-2">
        <button type="button" onClick={onBack} aria-label={t('Back to the Studio')} className="p-1.5 rounded-md text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800"><ChevronLeft size={18} /></button>
        <h1 className="text-xl font-semibold text-gray-900 dark:text-white">{t('New font')}</h1>
      </div>
      <label className="block"><span className={labelCls}>{t('Name of the font')}</span>
        <input autoFocus value={family} onChange={(e) => setFamily(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing && !busy && count && !lacks) onCreate(); }} placeholder={t('My Font')} className={cn(fieldCls, 'mt-1 text-lg px-3 py-2.5')} />
      </label>
      <section>
        <span className={labelCls}>{t('What it writes')}</span>
        <div className="mt-1.5 grid grid-cols-2 sm:grid-cols-5 gap-2">
          {QUICK_SETS.map((s) => {
            const on = same(s.picks, picks);
            return (
              <button key={s.id} type="button" onClick={() => onPicks(s.picks)} aria-pressed={on} className={cn('relative rounded-xl border-2 px-2 py-3 text-center', on ? 'border-brand-500 bg-brand-50/70 dark:bg-brand-950/50' : 'border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 hover:border-brand-300')}>
                {on && <Check size={13} className="absolute top-1.5 right-1.5 text-brand-600" />}
                <span className="block text-xl text-gray-900 dark:text-white">{s.sample}</span><span className="block mt-1 text-[11px] text-gray-500 dark:text-gray-400">{t(s.label)}</span>
              </button>
            );
          })}
        </div>
        <button type="button" onClick={onMore} className="mt-2 text-xs text-brand-700 dark:text-brand-300 hover:underline">{custom ? picks.length === 1 ? t('1 language or set chosen') : t('{n} languages or sets chosen', { n: picks.length }) : t('Another language (296 to choose from)')}</button>
      </section>
      <section>
        <span className={labelCls}>{t('How to begin')}</span>
        <div className="mt-1.5 grid sm:grid-cols-2 gap-2">
          {ways.map((row) => {
            const [id, , title, hint] = row; const GlyphIcon = row[1]; const on = way === id;
            return (
              <button key={id} type="button" onClick={() => choose(id)} disabled={id === 'copy' && !fontList.length && !onOpenFonts} aria-pressed={on} className={cn('flex items-center gap-3 rounded-xl border-2 p-3 text-left disabled:opacity-40', on ? 'border-brand-500 bg-brand-50/70 dark:bg-brand-950/50' : 'border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 hover:border-brand-300')}>
                <span className={cn('w-10 h-10 shrink-0 rounded-lg flex items-center justify-center', on ? 'bg-brand-600 text-white' : 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400')}><GlyphIcon size={19} /></span>
                <span><span className="block text-sm font-medium text-gray-900 dark:text-white">{t(title)}</span><span className="block text-xs text-gray-500 dark:text-gray-400">{t(hint)}{id === 'copy' && !fontList.length && !onOpenFonts && `. ${t('Open a font first.')}`}</span></span>
              </button>
            );
          })}
        </div>
        {begin === 'copy' && onOpenFonts && !fontList.length && <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-gray-500 dark:text-gray-400">{t('No font is open yet.')} <OpenFontsButton onFiles={onOpenFonts} label={t('Open fonts')} /></div>}
        {begin === 'copy' && fontList.length > 0 && <select value={baseId} onChange={(e) => setBaseId(e.target.value)} aria-label={t('Font to copy from')} className={cn(fieldCls, 'mt-2 text-sm')}><option value="">{t('Pick an open font…')}</option>{fontList.map(f => <option key={f.id} value={String(f.id)}>{f.name}</option>)}</select>}
        {begin === 'copy' && <p className="mt-1.5 text-xs text-gray-500 dark:text-gray-400">{t('To keep everything the font has, open it itself from the Studio’s first page instead.')}</p>}
        {begin === 'svg' && <label className="relative mt-2 inline-flex items-center gap-2 rounded has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-500 text-sm text-brand-700 dark:text-brand-300 cursor-pointer"><FileUp size={15} /> {svgCount ? t('{n} chosen', { n: plural(svgCount, 'SVG file') }) : t('Choose SVG files…')}<input type="file" multiple accept=".svg" className="sr-only" onChange={(e) => { const files = [...(e.target.files || [])]; e.target.value = ''; onSvgs(files); }} /></label>}
      </section>
      <div className="flex items-center gap-3 pt-1">
        <button type="button" onClick={onMore} className="flex items-center gap-1.5 text-sm text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white"><SlidersHorizontal size={15} /> {t('More settings')}</button>
        <span className="flex-1 text-right text-xs text-gray-500 dark:text-gray-400">{lacks ? t(lacks) : ''}</span>
        <Button onClick={onCreate} disabled={busy || !count || !!lacks}>{t(busy ? 'Making the font…' : 'Create the font')}</Button>
      </div>
    </div>
  );
};

export default QuickStart;
