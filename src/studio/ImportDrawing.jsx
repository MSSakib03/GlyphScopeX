// A drawing from another program (H4-027): an SVG or a PDF of shapes chosen, dropped or pasted, laid between the lines it
// reaches, and put into the letter. A dialog of its own, so that File, Glyph and the Parts library open the same one.

import React, { useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { FileUp, X } from 'lucide-react';
import { Button, DialogPanel } from '../components/UIComponents';
import { cn, plural } from '../utils/utils';
import { useT } from '../fontlab/i18n';
import { svgToContours } from '../fontlab/engine/svgImport';
import { contoursToPath, exactBounds } from '../fontlab/engine/outline';
import { loadPathOps } from '../fontlab/engine/pathops';
import { readPdf } from '../fontlab/engine/pdfRead';
import { PDF_ACCEPT, isPdf, pdfTrouble } from './pdfFile';
import { appendContours, fitSvgToFont, fitSvgToSpan, spansFor, useEscape } from './toolHelpers';
import { dialogBody, dialogFit, fieldCls } from './styles';
import { wordOf } from './glyphWords';

const tall = 'max-md:min-h-10 [@media(pointer:coarse)]:min-h-10';
const ImportDrawing = ({ project, apply, gid, onClose }) => {
  const t = useT(); useEscape(onClose); const g = project.glyphs[gid]; const file = useRef(null); const [text, setText] = useState(''); const [ask, setAsk] = useState(null); const [span, setSpan] = useState(0); const [over, setOver] = useState(false);
  const addSvg = async (svg) => {
    await loadPathOps().catch(() => {}); let found = []; let strokes = 0; let background = false; try { ({ contours: found, strokes = 0, background = false } = svgToContours(svg)); } catch { found = []; }
    if (!fitSvgToFont(project, found).length) { toast.error(strokes > 0 ? t('This drawing has only strokes. Turn them into outlines in your drawing program first.') : t('No filled shapes were found in that SVG.')); return; }
    setSpan(0); setAsk({ found, background, strokes });
  };
  const read = async (f) => {
    if (!f) return; try {
      if (!isPdf(f)) { await addSvg(await f.text()); return; }
      const pages = await readPdf(new Uint8Array(await f.arrayBuffer())); const drawn = pages.map((p, i) => ({ ...p, no: i + 1 })).filter(p => p.contours.length);
      if (!drawn.length) { toast.error(pages.some(p => p.pictures.length) ? t('This PDF holds a scan, not shapes. Open it with “Place a picture to trace” or “Trace a sheet of letters”.') : t(pdfTrouble(pages)), { duration: 7000 }); return; }
      setSpan(0); setAsk({ found: drawn[0].contours, background: false, pages: drawn.length > 1 ? drawn : null, page: 0 });
    } catch (err) { toast.error(err?.message || t('That file could not be read.')); }
  };
  // which lines the drawing spans is asked: a drawing program knows nothing of a baseline. The likely one for this letter comes first
  const spans = useMemo(() => [...spansFor(project, g.unicodes[0]), { id: 'as', name: 'As it came' }], [project, g]); const chosen = spans[span] || spans[0];
  const fitted = useMemo(() => (!ask ? [] : chosen.id === 'as' ? fitSvgToFont(project, ask.found) : fitSvgToSpan(project, ask.found, chosen)), [ask, chosen, project]);
  const bring = () => { if (apply(p => appendContours(p, gid, fitted), 'Imported a drawing')) toast.success(`${plural(fitted.length, 'contour')} added to ${wordOf(project, gid)}.${ask.background ? ' The background was left out.' : ''}${ask.strokes ? ' Its lines were left out: turn strokes into outlines in your drawing program first.' : ''}`); onClose(); };
  return (
    <div className="fixed inset-0 z-[70] bg-gray-950/40 flex items-start justify-center pt-[8vh] max-sm:pt-0 max-sm:items-end px-3 max-sm:px-0" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <DialogPanel role="dialog" aria-modal="true" aria-label={t('Import SVG or PDF')} data-import-drawing className={cn(dialogFit, 'w-full max-w-md rounded-xl max-sm:rounded-b-none bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 shadow-2xl')}>
        <div className="shrink-0 flex items-center gap-3 px-4 min-h-12 border-b border-gray-100 dark:border-gray-800"><h2 className="flex-1 text-sm font-semibold text-gray-900 dark:text-white">{t('A drawing from another program, into {n}', { n: wordOf(project, gid) })}</h2>
          <button type="button" onClick={onClose} aria-label={t('Close')} className="w-10 h-10 -mr-2 flex items-center justify-center rounded-full text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800"><X size={18} /></button></div>
        <div className={cn(dialogBody, 'p-4 space-y-3')}>
          {!ask ? <>
            <button type="button" onClick={() => file.current?.click()} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); e.stopPropagation(); setOver(false); read(e.dataTransfer.files?.[0]); }} className={cn('w-full py-8 px-4 rounded-lg border border-dashed flex flex-col items-center gap-2 text-sm', over ? 'border-brand-500 bg-brand-50 dark:bg-brand-900/30' : 'border-gray-300 dark:border-gray-600 hover:border-brand-400', 'text-gray-700 dark:text-gray-200')}><FileUp size={20} aria-hidden="true" />{t('Choose an SVG or a PDF, or drop it here')}</button>
            <label className="block text-xs text-gray-600 dark:text-gray-300">{t('Or paste SVG code')}<textarea value={text} onChange={e => setText(e.target.value)} rows={3} placeholder="<svg …><path d=&quot;…&quot;/></svg>" aria-label={t('SVG code')} spellCheck={false} className={cn(fieldCls, 'mt-1 font-mono')} /></label>
            {text.trim() && <div className="flex justify-end"><Button size="sm" onClick={() => addSvg(text)} className={tall}>{t('Read it')}</Button></div>}
            <input ref={file} type="file" accept={`.svg,image/svg+xml,${PDF_ACCEPT}`} className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; read(f); }} />
          </> : <div role="group" aria-label={t('Which lines the drawing spans')} data-svg-span className="space-y-3">
            {ask.pages && <label className="flex items-center gap-2 text-xs text-gray-800 dark:text-gray-100">{t('Page')}<select value={ask.page} onChange={(e) => { const page = Number(e.target.value); setAsk({ ...ask, page, found: ask.pages[page].contours }); }} className={cn(fieldCls, '!w-20', tall)}>{ask.pages.map((p, i) => <option key={p.no} value={i}>{p.no}</option>)}</select></label>}
            <p className="text-xs font-medium text-gray-800 dark:text-gray-100">{t('From which line to which does it reach?')}</p>
            <svg viewBox={`0 ${-project.hhea.ascender * 1.05} ${Math.max(project.upm * 0.9, (exactBounds(fitted)?.xMax || 0) + project.upm * 0.06)} ${(project.hhea.ascender - project.hhea.descender) * 1.1}`} className="w-full h-40 bg-gray-50 dark:bg-gray-950 rounded" role="img" aria-label={t('How it will stand')}>{[0, ...(chosen.top ? [chosen.top, chosen.bottom] : [])].map((y, i) => <line key={i} x1={-9999} x2={9999} y1={-y} y2={-y} strokeWidth={project.upm / 160} className={y ? 'stroke-brand-400' : 'stroke-gray-400'} />)}<path d={contoursToPath(fitted, 1)} transform="scale(1 -1)" className="fill-gray-900 dark:fill-gray-100" /></svg>
            <div className="flex flex-col gap-1" role="radiogroup" aria-label={t('Lines')}>{spans.map((s, i) => <label key={s.id} className="flex items-center gap-2 text-xs text-gray-800 dark:text-gray-100 [@media(pointer:coarse)]:min-h-10"><input type="radio" name="svg-span" checked={s === chosen} onChange={() => setSpan(i)} className="accent-brand-600" />{t(s.name)}{i === 0 && <span className="text-[11px] text-gray-500 dark:text-gray-400">{t('likely')}</span>}</label>)}</div>
            <div className="flex justify-end gap-2"><Button size="sm" variant="ghost" onClick={() => setAsk(null)} className={tall}>{t('Another file')}</Button><Button size="sm" onClick={bring} className={tall}>{t('Add it like this')}</Button></div>
          </div>}
        </div>
      </DialogPanel>
    </div>
  );
};

export default ImportDrawing;
