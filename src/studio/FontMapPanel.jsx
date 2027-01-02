// The Font Map at the left of the drawing window (FontLab's Font Map panel): every glyph in a
// narrow grid, so going to the next letter is one click. Pictures dropped on a cell are traced
// into that glyph.

import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Search, X, ImagePlus, Plus } from 'lucide-react';
import { cn } from '../utils/utils';
import { verticalFrame, charOf, hex } from '../fontlab/labUtils';
import { matches } from '../editor/glyphSearch';
import { useT } from '../fontlab/i18n';
import { scriptOf } from './glyphSets';
import { afterPaint } from './useWorked';
import { needsDrawing } from '../fontlab/engine/drawn';
import { countDrawn, drawnState, drawnText } from '../fontlab/engine/counts';
import { GlyphThumb } from './FontTab';
import { fieldCls } from './styles';
import Stand from './Stand';
import { controlLetters } from '../fontlab/engine/scriptProfiles';
import { mainScriptOf } from '../fontlab/engine/scripts';

/** What can be typed in the search, as a letter of this font: { a, u }. */
const askFor = (p) => { const a = controlLetters(mainScriptOf(p)).find(c => p.glyphs.some(g => g.unicodes?.includes(c.codePointAt(0)))) || 'a'; return { a, u: `U+${a.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}` }; };
import { IconBtn } from './ui';
import { menuKeys, useMenuFocus, useNarrow } from './useDismiss';

const ROW = 66;
const isEmpty = (g) => !g.contours?.length && !g.components?.length;

/** `onPick`: a click shows the letter; `onOpen`: a double click, Ctrl-click, middle click or the menu gives it a tab of its own. */
const FontMapPanel = ({ onEmpty = null, onCopySvg = null, onSaveSvg = null, project, order, current, onPick, onOpen, onFiles, onAdd }) => {
  const t = useT(); const COLS = useNarrow(1440) ? 3 : 4; // (a laptop: a column less, and the canvas has its room)
  const [q, setQ] = useState('');
  const [show, setShow] = useState('all'); // all | empty | drawn | made | conjunct | script name
  const [over, setOver] = useState(null); const [menu, setMenu] = useState(null); // the menu of a cell: { gid, x, y, from: the cell }
  useEffect(() => { if (!menu) return undefined; const away = () => setMenu(null); const esc = (e) => { if (e.key === 'Escape') { e.stopPropagation(); setMenu(null); menu.from.focus({ preventScroll: true }); } }; window.addEventListener('pointerdown', away); window.addEventListener('keydown', esc, true); return () => { window.removeEventListener('pointerdown', away); window.removeEventListener('keydown', esc, true); }; }, [menu]);
  const menuRef = useRef(null); useMenuFocus(menuRef, menu);
  const frame = useMemo(() => verticalFrame(project), [project]);
  const scripts = useMemo(() => [...new Set(project.glyphs.filter(g => !g.removed && g.unicodes.length).map(scriptOf))].filter(s => !['Common', 'No character', 'Shared marks'].includes(s)), [project]);
  const items = useMemo(() => order.filter((gid) => {
    const g = project.glyphs[gid];
    if (!g || g.removed) return false;
    if (show === 'empty' && !needsDrawing(g, project)) return false;
    if (show === 'drawn' && drawnState(project, gid) !== 'hand') return false;
    if (show === 'made' && drawnState(project, gid) !== 'made') return false;
    if (show === 'conjunct' && !g.meta?.conjunct) return false;
    if (show.startsWith('s:') && scriptOf(g) !== show.slice(2)) return false;
    return !q.trim() || matches(project, gid, q);
  }), [project, order, q, show]);

  const ref = useRef(null);
  const [box, setBox] = useState({ h: 600, top: 0 });
  useEffect(() => {
    const el = ref.current;
    const ro = new ResizeObserver(() => setBox(b => ({ ...b, h: el.clientHeight })));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // keep the current glyph in sight as it changes elsewhere
  useEffect(() => {
    const at = items.indexOf(current); if (at < 0) return undefined;
    const top = Math.floor(at / COLS) * ROW; let off = false;
    // (once the new letter is on screen: asked before that, the page would be laid out twice)
    afterPaint().then(() => { const el = ref.current; if (off || !el) return; if (top < el.scrollTop) el.scrollTop = top; else if (top + ROW > el.scrollTop + el.clientHeight) el.scrollTop = top + ROW - el.clientHeight; });
    return () => { off = true; };
  }, [current]); // eslint-disable-line react-hooks/exhaustive-deps
  const rows = Math.ceil(items.length / COLS);
  const first = Math.max(0, Math.floor(box.top / ROW) - 2); const last = Math.min(rows, Math.ceil((box.top + box.h) / ROW) + 2);
  const tally = useMemo(() => countDrawn(project), [project]); const left = tally.empty;

  return (
    <aside className="will-change-[opacity] hidden md:flex w-[180px] min-[1440px]:w-[236px] shrink-0 flex-col border-r border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900" aria-label={t('Font map')}>
      <div className="flex items-center h-8 pl-3 pr-1 text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
        <span className="flex-1 truncate">{t('Font map')}</span>
        {left > 0 && <span className="normal-case font-normal tracking-normal text-gray-500 dark:text-gray-400 mr-1" title={`${drawnText(tally)} · ${t('Letters not drawn yet')}: ${left.toLocaleString()}`}>{t('{n} to draw', { n: left.toLocaleString() })}</span>}
        <IconBtn icon={Plus} label="Add glyphs" onClick={onAdd} className="w-7 h-7" size={14} />
      </div>
      <div className="px-2 pb-2 space-y-1.5">
        <div className="relative">
          <Search size={13} className="absolute left-2 top-1/2 -translate-y-1/2 text-gray-500 dark:text-gray-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('Search: {a}, {u}', askFor(project))} aria-label={t('Search glyphs')} className={cn(fieldCls, 'pl-7 pr-6 py-1')} />
          {q && <button type="button" onClick={() => setQ('')} aria-label={t('Clear the search')} className="absolute right-1.5 top-1/2 -translate-y-1/2 text-gray-500 dark:text-gray-400"><X size={12} /></button>}
        </div>
        <select value={show} onChange={(e) => setShow(e.target.value)} aria-label={t('Show')} className={cn(fieldCls, 'py-1')}>
          <option value="all">{t('All glyphs')}</option><option value="empty">{t('Not drawn yet')}</option><option value="drawn">{t('Drawn by hand')}</option><option value="made">{t('Made for you')}</option><option value="conjunct">{t('Conjuncts')}</option>
          {scripts.length > 1 && scripts.map(s => <option key={s} value={`s:${s}`}>{t(s)}</option>)}
        </select>
      </div>
      <div ref={ref} onScroll={(e) => { const { scrollTop } = e.currentTarget; setBox(b => ({ ...b, top: scrollTop })); }} className="flex-1 min-h-0 overflow-y-auto custom-scrollbar">
        {!items.length && <p className="p-4 text-xs text-gray-500 dark:text-gray-400">{t('No glyph matches.')}</p>}
        <div className="relative" style={{ height: rows * ROW }}>
          {items.slice(first * COLS, last * COLS).map((gid, k) => {
            const at = first * COLS + k; const g = project.glyphs[gid]; const on = gid === current;
            const ch = charOf(g);
            return (
              <button key={gid} type="button" aria-current={on || undefined} onClick={(e) => (e.ctrlKey || e.metaKey ? onOpen?.(gid) : onPick(gid))} onDoubleClick={() => onOpen?.(gid)} onAuxClick={(e) => { if (e.button === 1) { e.preventDefault(); onOpen?.(gid); } }} onMouseDown={(e) => { if (e.button === 1) e.preventDefault(); }}
                onContextMenu={(e) => { e.preventDefault(); setMenu({ gid, x: e.clientX, y: e.clientY, from: e.currentTarget }); }} title={`${g.name}${g.unicodes[0] !== undefined ? ` · ${hex(g.unicodes[0])}` : ''}`}
                onDragOver={(e) => { if ([...(e.dataTransfer?.items || [])].some(i => i.kind === 'file')) { e.preventDefault(); e.stopPropagation(); setOver(gid); } }}
                onDragLeave={() => setOver(null)}
                onDrop={(e) => { const files = [...(e.dataTransfer?.files || [])].filter(f => /^image\//.test(f.type)); setOver(null); if (files.length) { e.preventDefault(); e.stopPropagation(); onFiles(files, gid); } }}
                style={{ position: 'absolute', left: `${((at % COLS) * 100) / COLS}%`, top: Math.floor(at / COLS) * ROW, width: `${100 / COLS}%`, height: ROW, ...(g.meta?.flag && !on ? { boxShadow: `inset 0 3px 0 ${g.meta.flag}` } : {}) }}
                className={cn('flex flex-col border-r border-b border-gray-200 dark:border-gray-800', on ? 'bg-brand-600 text-onpress dark:bg-brand-600' : 'bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 hover:bg-brand-50 dark:hover:bg-gray-800', over === gid && 'ring-2 ring-inset ring-brand-500')}>
                <span className="flex-1 min-h-0 w-full flex items-center justify-center p-1">
                  {over === gid ? <ImagePlus size={18} /> : isEmpty(g) ? <span className={cn('text-xl leading-none', on ? 'text-white/70' : 'text-gray-400 dark:text-gray-500')}><Stand>{ch || (g.meta?.conjunct?.text ?? '')}</Stand></span> : <GlyphThumb project={project} gid={gid} frame={frame} className="w-full h-full" />}
                </span>
                <span className={cn('w-full px-0.5 text-[11px] leading-[14px] truncate text-center', on ? 'text-white' : 'text-gray-500 dark:text-gray-400')}><Stand className="leading-none">{g.meta?.conjunct?.text || ch || g.name}</Stand></span>
              </button>
            );
          })}
        </div>
      </div>
      {menu && <div ref={menuRef} role="menu" onKeyDown={menuKeys} aria-label={t('This glyph')} onPointerDown={(e) => e.stopPropagation()} style={{ left: menu.x, top: Math.min(menu.y, window.innerHeight - 178) }} className="fixed z-[70] w-52 py-1 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-xl">
        {[['Open', () => onPick(menu.gid)], ['Open in a new tab', () => onOpen?.(menu.gid)], ...(!isEmpty(project.glyphs[menu.gid] || {}) ? [...(onCopySvg ? [['Copy as SVG', () => onCopySvg(menu.gid)]] : []), ...(onSaveSvg ? [['Download as SVG', () => onSaveSvg(menu.gid)]] : []), ...(onEmpty ? [['Empty this glyph', () => onEmpty(menu.gid)]] : [])] : [])].map(([name, go]) => <button key={name} type="button" role="menuitem" onClick={() => { setMenu(null); go(); }} className="block w-full px-3 py-1.5 text-left text-sm text-gray-700 dark:text-gray-200 hover:bg-brand-50 dark:hover:bg-gray-800">{t(name)}</button>)}
      </div>}
    </aside>
  );
};

export default memo(FontMapPanel); // drawn again only when what it is given changes
