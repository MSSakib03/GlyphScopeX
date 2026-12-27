// Parts (FontLab Elements panel): shapes saved in this browser under a name, to drop into any
// glyph of any font; and SVG drawings brought in from a file or pasted.

import React, { useMemo, useRef, useState } from 'react';
import { Plus, Trash2, FileUp, ClipboardPaste, RotateCw, FlipHorizontal2, FlipVertical2, Link2, PenTool, Unlink } from 'lucide-react';
import toast from 'react-hot-toast';
import { Button } from '../components/UIComponents';
import { cn, plural } from '../utils/utils';
import { useT } from '../fontlab/i18n';
import { freePartName, listParts, partsFull, saveCurrentPart, removePart, restorePart, placePart } from '../fontlab/engine/partsLibrary';
import { svgToContours } from '../fontlab/engine/svgImport';
import { resolveContours } from '../fontlab/engine/project';
import { pickedContours, appendContours, partOrigin, fitSvgToFont, fitSvgToSpan, spansFor } from './toolHelpers';
import { contoursToPath, exactBounds } from '../fontlab/engine/outline';
import { ask as askFirst } from './ask';
import GlyphThumb from './GlyphThumb';
import { readPdf } from '../fontlab/engine/pdfRead';
import { PDF_ACCEPT, isPdf, pdfTrouble } from './pdfFile';
import { fieldCls, labelCls } from './styles';
import { IconBtn } from './ui';
import { readyParts, turnPart } from './readyParts';
import { makePart, letGoPart, sharedParts, usePartIn as putPartIn } from '../fontlab/engine/sharedParts';
import { contoursOfSelection } from '../fontlab/editorOps';
import { sheetLetters } from './toolHelpers';
import { wordOf } from './glyphWords';

const PartsPanel = ({ project, apply, current, pointSel, onOpenGlyph = null }) => {
  const t = useT();
  const [parts, setParts] = useState(listParts);
  const [name, setName] = useState('');
  const [pasting, setPasting] = useState(false);
  const [svgText, setSvgText] = useState('');
  const fileRef = useRef(null);

  const g = current !== null && current !== undefined ? project.glyphs[current] : null;
  const hasPoints = !!pointSel?.size;
  // the selected contours, or the whole glyph (components resolved) when no point is picked
  const toSave = useMemo(() => {
    if (!g) return [];
    if (hasPoints) return pickedContours(g.contours, pointSel);
    return resolveContours(project, current).map(c => c.map(pt => ({ ...pt })));
  }, [g, hasPoints, pointSel, project, current]);

  const save = () => {
    if (!name.trim() || !toSave.length) return;
    const before = listParts(); const n = freePartName(name.trim(), before);
    if (partsFull(before)) { toast.error(t('There are {n} parts, as many as fit. Delete one first.', { n: before.length })); return; }
    const after = saveCurrentPart(n, toSave, project.upm); setParts(after);
    if (!after.some(p => p.name === n)) { toast.error(t('The part could not be saved: this browser has no room left or does not allow it.')); return; }
    setName('');
    toast.success(t('Saved “{n}” as a part.', { n }));
  };
  const remove = (part) => {
    const at = listParts().findIndex(p => p.name === part.name); const left = removePart(part.name); setParts(left);
    if (left.some(p => p.name === part.name)) { toast.error(t('The part could not be deleted.')); return; }
    toast(x => <span className="flex items-center gap-3">{t('Deleted “{n}”.', { n: part.name })}<button type="button" className="font-medium text-brand-700 hover:underline" onClick={() => { setParts(restorePart(part, Math.max(0, at))); toast.dismiss(x.id); }}>{t('Undo')}</button></span>, { duration: 8000 });
  };
  const [way, setWay] = useState({ turn: 0, flipX: false, flipY: false }); const asSet = !way.turn && !way.flipX && !way.flipY; // how the next part is laid: turned and flipped by the three buttons
  const place = (part) => {
    if (!g) { toast(t('Open a glyph to place a part in it.')); return; }
    const { dx, dy } = partOrigin(project, current);
    const cs = turnPart(placePart(part, project.upm, dx, dy), way);
    apply((p) => appendContours(p, current, cs), `Placed ${part.name}`);
  };
  const ready = useMemo(() => readyParts(project), [project]);
  const tile = (part, onPlace) => (
    <button type="button" onClick={onPlace} disabled={!g} title={g ? t('Place “{n}” in {g}', { n: part.name, g: g.name }) : t('Open a glyph to place a part in it.')} className="w-full rounded-md border border-gray-200 dark:border-gray-700 hover:border-brand-400 disabled:opacity-50 p-1 text-left">
      <GlyphThumb contours={turnPart(part.contours, way)} guides={false} className="w-full h-12" label={part.name} /><span className="block truncate text-[11px] text-gray-600 dark:text-gray-300 text-center">{part.name}</span>
    </button>
  );
  // parts shared by letters of this font: they follow the part when it is redrawn
  const shared = useMemo(() => sharedParts(project), [project]); const [into, setInto] = useState({}); const [sharedName, setSharedName] = useState('');
  const picked = hasPoints && g?.contours?.length ? contoursOfSelection(g.contours, pointSel) : [];
  const share = () => { let made = null; apply((p) => { const res = makePart(p, current, picked, sharedName); made = res.name; return res.project; }, `Made a part of ${wordOf(project, current)}`); setSharedName(''); setTimeout(() => { if (made) toast.success(t('“{n}” is a part now. Type the letters it goes into below; they follow when it is redrawn.', { n: made.replace(/^part\./, '') }), { id: 'part' }); }, 0); };
  const spread = (part) => {
    const { letters } = sheetLetters(project, into[part.name] || ''); const gids = [...new Set(letters)].map(c => project.glyphs.findIndex(x => !x.removed && x.unicodes.includes(c.codePointAt(0)))).filter(i => i > 0); if (!gids.length) { toast(t('Type letters the font has.'), { id: 'part' }); return; }
    let res = null; const like = part.used.includes(current) ? current : part.used[0] ?? null; apply((p) => { res = putPartIn(p, part.name, gids, like); return res.project; }, `Used ${part.label} in ${plural(gids.length, 'letter')}`); setInto(s => ({ ...s, [part.name]: '' }));
    setTimeout(() => { if (res) toast[res.changed.length ? 'success' : 'error'](res.changed.length ? `${part.label} stands in ${res.changed.map(i => wordOf(project, i)).join(' ')} now.${res.changed.length < gids.length ? ' The others have it already, or are built of other letters.' : ''}` : t('They have it already, or are built of other letters.'), { id: 'part' }); }, 0);
  };
  const addSvg = (text) => {
    if (!g) { toast(t('Open a glyph to place a part in it.')); return false; }
    let found; let strokes = 0; let background = false;
    try { ({ contours: found, strokes = 0, background = false } = svgToContours(text)); } catch { found = []; }
    if (!fitSvgToFont(project, found).length) { toast.error(strokes > 0 ? t('This drawing has only strokes. Turn them into outlines in your drawing program first.') : t('No filled shapes were found in that SVG.')); return false; }
    setAsk({ found, background, gid: current }); return true;
  };
  // which lines the drawing spans is asked: a drawing program knows nothing of a baseline. The likely one for this letter comes first
  const [ask, setAsk] = useState(null); const [span, setSpan] = useState(0); const asking = ask && ask.gid === current && g ? ask : null;
  const spans = useMemo(() => (asking ? [...spansFor(project, g.unicodes[0]), { id: 'as', name: 'As it came' }] : []), [asking, project, g]); const chosen = spans[span] || spans[0];
  const fitted = useMemo(() => (!asking ? [] : chosen.id === 'as' ? fitSvgToFont(project, asking.found) : fitSvgToSpan(project, asking.found, chosen)), [asking, chosen, project]);
  const bring = () => { apply((p) => appendContours(p, current, fitted), 'Imported SVG'); toast.success(`${plural(fitted.length, 'contour')} added.${asking.background ? ' The background was left out.' : ''}`); setAsk(null); setSpan(0); };
  const readFile = async (file) => {
    if (!file) return; if (!isPdf(file)) { addSvg(await file.text()); return; } if (!g) { toast(t('Open a glyph to place a part in it.')); return; }
    try {
      const pages = await readPdf(new Uint8Array(await file.arrayBuffer())); const drawn = pages.map((p, i) => ({ ...p, no: i + 1 })).filter(p => p.contours.length);
      if (!drawn.length) { toast.error(pages.some(p => p.pictures.length) ? t('This PDF holds a scan, not shapes. Open it with “Place a picture to trace” or “Trace a sheet of letters”.') : t(pdfTrouble(pages)), { duration: 7000 }); return; }
      setSpan(0); setAsk({ found: drawn[0].contours, background: false, gid: current, pages: drawn.length > 1 ? drawn : null, page: 0 });
    } catch (err) { toast.error(err?.message || t('That PDF could not be read.')); }
  };

  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <span className={labelCls}>{hasPoints ? t('Save the selected contours as a part') : t('Save this glyph as a part')}</span>
        <div className="flex gap-1.5">
          <input value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') save(); }} placeholder={t('Name, such as dot or stem')} aria-label={t('Part name')} className={cn(fieldCls, 'flex-1 min-w-0')} disabled={!g} />
          <Button size="xs" onClick={save} disabled={!name.trim() || !toSave.length} title={!g ? t('Open a glyph first') : !toSave.length ? t('Nothing is drawn here') : undefined}><Plus size={12} /> {t('Save')}</Button>
        </div>
      </div>

      <div className="flex items-center gap-1" role="group" aria-label={t('How the next part is laid')}>
        <span className={cn(labelCls, 'flex-1')}>{asSet ? t('Placed as it is') : t('Placed {w}', { w: [way.turn && `turned ${way.turn * 90}°`, way.flipX && 'flipped across', way.flipY && 'flipped over'].filter(Boolean).join(', ') })}</span>
        <IconBtn icon={RotateCw} label="Turn a quarter" active={!!way.turn} onClick={() => setWay(w => ({ ...w, turn: (w.turn + 1) % 4 }))} className="[@media(pointer:coarse)]:w-10 [@media(pointer:coarse)]:h-10" size={15} /><IconBtn icon={FlipHorizontal2} label="Flip across" active={way.flipX} onClick={() => setWay(w => ({ ...w, flipX: !w.flipX }))} className="[@media(pointer:coarse)]:w-10 [@media(pointer:coarse)]:h-10" size={15} /><IconBtn icon={FlipVertical2} label="Flip over" active={way.flipY} onClick={() => setWay(w => ({ ...w, flipY: !w.flipY }))} className="[@media(pointer:coarse)]:w-10 [@media(pointer:coarse)]:h-10" size={15} />
      </div>
      <div><span className={labelCls}>{t('Ready, as thick as your letters')}</span><div className="mt-1 grid grid-cols-3 gap-1.5" data-ready-parts>{ready.map(part => <React.Fragment key={part.id}>{tile(part, () => { const { dx } = partOrigin(project, current); const cs = turnPart(part.contours, way).map(c => c.map(q => ({ ...q, x: q.x + dx }))); apply(p => appendContours(p, current, cs), `Placed ${part.name.toLowerCase()}`); })}</React.Fragment>)}</div></div>
      <span className={labelCls}>{t('Your own')}</span>
      {parts.length ? (
        <div className="grid grid-cols-3 gap-1.5">
          {parts.map(part => (
            <div key={part.name} className="group relative">
              {tile(part, () => place(part))}
              <button type="button" onClick={() => remove(part)} aria-label={t('Delete {n}', { n: part.name })}
                className="absolute top-0.5 right-0.5 p-0.5 rounded bg-white/90 dark:bg-gray-900/90 text-gray-500 dark:text-gray-400 hover:text-red-500 opacity-0 group-hover:opacity-100 focus:opacity-100 [@media(hover:none)]:opacity-100"><Trash2 size={11} /></button>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-[11px] text-gray-500 dark:text-gray-400">{t('No parts yet. Saved parts stay in this browser and work in every font.')}</p>
      )}

      <div className="pt-2 border-t border-gray-100 dark:border-gray-800 space-y-1.5" data-shared-parts>
        <span className={labelCls}><Link2 size={11} className="inline mr-1" />{t('Shared by letters of this font')}</span>
        <div className="flex gap-1.5"><input value={sharedName} onChange={e => setSharedName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && picked.length) share(); }} placeholder={picked.length ? t('Name, such as arch') : t('Select points of a shape first')} disabled={!picked.length} aria-label={t('Name of the shared part')} className={cn(fieldCls, 'flex-1 min-w-0')} /><Button size="xs" onClick={share} disabled={!picked.length} title={t('The selected contours become a part that other letters can have too')}>{t('Share')}</Button></div>
        {!shared.length && <p className="text-[11px] text-gray-500 dark:text-gray-400">{t('Select an arch or a stem, share it, and use it in other letters: redraw it once and they all change.')}</p>}
        {shared.map(part => { const mine = part.used.includes(current); return (
          <div key={part.name} className={cn('rounded-md border p-1.5 space-y-1', mine ? 'border-brand-300 dark:border-brand-800' : 'border-gray-200 dark:border-gray-700')}>
            <div className="flex items-center gap-1.5"><GlyphThumb contours={project.glyphs[part.gid].contours} guides={false} className="w-10 h-9 shrink-0" label={part.label} /><span className="flex-1 min-w-0 text-[11px] text-gray-700 dark:text-gray-200"><span className="block font-medium truncate">{part.label}</span><span className="block truncate text-gray-500 dark:text-gray-400">{part.used.length ? `in ${part.used.slice(0, 12).map(i => wordOf(project, i)).join(' ')}` : 'in no letter now'}</span></span>
              {onOpenGlyph && <IconBtn icon={PenTool} label={`Redraw it for all ${part.used.length || ''}`.trim()} onClick={async () => { if (part.used.length < 2 || await askFirst({ title: t('Redraw {n} for all its letters?', { n: part.label }), text: `${plural(part.used.length, 'letter')} follow it and change with it: ${part.used.slice(0, 24).map(i => wordOf(project, i)).join(' ')}${part.used.length > 24 ? ' …' : ''}${mine ? `. To change only ${wordOf(project, current)}, press the broken link beside the pen instead.` : '.'}`, yes: t('Redraw it') })) onOpenGlyph(part.gid); }} className="[@media(pointer:coarse)]:w-10 [@media(pointer:coarse)]:h-10" size={14} />}{mine && <IconBtn icon={Unlink} label="Only here from now on: this letter keeps the shape and follows no more" onClick={() => apply(p => letGoPart(p, current, part.name), `${wordOf(project, current)} no longer follows ${part.label}`)} className="[@media(pointer:coarse)]:w-10 [@media(pointer:coarse)]:h-10" size={14} />}</div>
            <div className="flex gap-1.5"><input value={into[part.name] || ''} onChange={e => setInto(s => ({ ...s, [part.name]: e.target.value }))} onKeyDown={(e) => { if (e.key === 'Enter') spread(part); }} placeholder={t('Use it in: h m r')} aria-label={t('Letters to use {n} in', { n: part.label })} className={cn(fieldCls, 'flex-1 min-w-0')} /><Button size="xs" variant="secondary" onClick={() => spread(part)} disabled={!(into[part.name] || '').trim()}>{t('Use')}</Button></div>
          </div>
        ); })}
      </div>

      <div className="pt-2 border-t border-gray-100 dark:border-gray-800 space-y-1.5">
        <span className={labelCls}>{t('A drawing from another program')}</span>
        <div className="flex gap-1.5">
          <Button size="xs" variant="secondary" onClick={() => fileRef.current?.click()} disabled={!g}><FileUp size={12} /> {t('Import SVG or PDF')}</Button>
          <Button size="xs" variant={pasting ? 'secondary' : 'ghost'} onClick={() => setPasting(v => !v)} disabled={!g} aria-pressed={pasting}><ClipboardPaste size={12} /> {t('Paste SVG')}</Button>
          <input ref={fileRef} type="file" accept={`.svg,image/svg+xml,${PDF_ACCEPT}`} className="hidden" onChange={(e) => { readFile(e.target.files?.[0]); e.target.value = ''; }} />
        </div>
        {pasting && (
          <div className="space-y-1.5">
            <textarea value={svgText} onChange={(e) => setSvgText(e.target.value)} rows={4} placeholder="<svg …><path d=&quot;…&quot;/></svg>" aria-label={t('SVG code')} spellCheck={false} className={cn(fieldCls, 'font-mono text-[11px]')} />
            <div className="flex justify-end gap-1.5">
              <Button size="xs" variant="ghost" onClick={() => { setPasting(false); setSvgText(''); }}>{t('Cancel')}</Button>
              <Button size="xs" onClick={() => { if (addSvg(svgText)) { setSvgText(''); setPasting(false); } }} disabled={!svgText.trim()}>{t('Add to the glyph')}</Button>
            </div>
          </div>
        )}
        {asking && (
          <div role="group" aria-label={t('Which lines the drawing spans')} data-svg-span className="rounded-lg border border-brand-300 dark:border-brand-800 bg-brand-50/60 dark:bg-brand-950/40 p-2 space-y-2">
            {asking.pages && <label className="flex items-center gap-2 text-xs text-gray-800 dark:text-gray-100">{t('Page')}<select value={asking.page} onChange={e => { const page = Number(e.target.value); setAsk({ ...asking, page, found: asking.pages[page].contours }); }} className={cn(fieldCls, '!w-20 max-md:h-10 [@media(pointer:coarse)]:h-10')}>{asking.pages.map((p, i) => <option key={p.no} value={i}>{p.no}</option>)}</select></label>}
            <p className="text-xs font-medium text-gray-800 dark:text-gray-100">{t('From which line to which does it reach?')}</p>
            <svg viewBox={`0 ${-project.hhea.ascender * 1.05} ${Math.max(project.upm * 0.9, (exactBounds(fitted)?.xMax || 0) + project.upm * 0.06)} ${(project.hhea.ascender - project.hhea.descender) * 1.1}`} className="w-full h-28 bg-white dark:bg-gray-950 rounded" role="img" aria-label={t('How it will stand')}>{[0, ...(chosen.top ? [chosen.top, chosen.bottom] : [])].map((y, i) => <line key={i} x1={-9999} x2={9999} y1={-y} y2={-y} strokeWidth={project.upm / 160} className={y ? 'stroke-brand-400' : 'stroke-gray-400'} />)}<path d={contoursToPath(fitted, 1)} transform="scale(1 -1)" className="fill-gray-900 dark:fill-gray-100" /></svg>
            <div className="flex flex-col gap-1" role="radiogroup" aria-label={t('Lines')}>{spans.map((s, i) => <label key={s.id} className="flex items-center gap-2 text-xs text-gray-800 dark:text-gray-100 [@media(pointer:coarse)]:min-h-10"><input type="radio" name="svg-span" checked={s === chosen} onChange={() => setSpan(i)} className="accent-brand-600" />{t(s.name)}{i === 0 && <span className="text-[11px] text-gray-500 dark:text-gray-400">{t('likely')}</span>}</label>)}</div>
            <div className="flex justify-end gap-1.5"><Button size="xs" variant="ghost" onClick={() => { setAsk(null); setSpan(0); }} className="[@media(pointer:coarse)]:min-h-10">{t('Cancel')}</Button><Button size="xs" onClick={bring} className="[@media(pointer:coarse)]:min-h-10">{t('Add it like this')}</Button></div>
          </div>
        )}
        <p className="text-[11px] text-gray-500 dark:text-gray-400">{t('You are asked which lines it reaches, with the likely ones for this letter first.')}</p>
      </div>
    </div>
  );
};

export default PartsPanel;
