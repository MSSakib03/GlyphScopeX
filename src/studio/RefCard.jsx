// A reference picture on a card beside the letter (T33): a page of an old book, a sign, a sketch to look at while one draws. It
// floats over the window, is moved by its top bar and made larger at its corner, and can be laid pale under the letter in hand.
// The picture is kept with the project; where the card stands is kept in this browser. `openRefCard()` (refPicture.js) opens it from anywhere.

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { GripHorizontal, ImagePlus, Layers, Trash2, X } from 'lucide-react';
import { cn } from '../utils/utils';
import { useT } from '../fontlab/i18n';
import { addLayer, onGlyph } from '../fontlab/engine/layers';
import { sourceOf } from '../fontlab/engine/source';
import { placeImage } from '../fontlab/engine/canvasOps';
import { placeForLetter } from './imageLayer';
import { glyphWord } from './glyphWords';
import { REF_EVENT, keepPlace, kept, setRefPicture, shrink } from './refPicture';

const btn = 'h-8 w-8 [@media(pointer:coarse)]:h-10 [@media(pointer:coarse)]:w-10 max-md:h-10 max-md:w-10 inline-flex items-center justify-center rounded text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 disabled:opacity-40';
const RefCard = ({ project, apply, current }) => {
  const t = useT(); const pic = sourceOf(project).settings?.refPicture || null; const [open, setOpen] = useState(() => !!pic && kept().open !== false); const [at, setAt] = useState(() => kept()); const file = useRef(null); const hold = useRef(null);
  useEffect(() => { const on = () => setOpen(o => { keepPlace({ open: !o }); return !o; }); window.addEventListener(REF_EVENT, on); return () => window.removeEventListener(REF_EVENT, on); }, []);
  const g = current !== null && current !== undefined ? project.glyphs[current] : null;
  const box = useMemo(() => { const W = typeof window === 'undefined' ? 1200 : window.innerWidth; const H = typeof window === 'undefined' ? 800 : window.innerHeight; const w = Math.max(140, Math.min(at.w || (W < 640 ? 150 : 260), W - 16)); return { w, x: Math.max(4, Math.min(at.x ?? (W < 640 ? W - w - 8 : W - w - 320), W - 60)), y: Math.max(4, Math.min(at.y ?? (W < 640 ? 150 : 170), H - 60)) }; }, [at]);
  const take = async (f) => { if (!f) return; try { const got = await shrink(f); apply(p => setRefPicture(p, got), 'Reference picture', { record: false }); setOpen(true); keepPlace({ open: true }); } catch (e) { toast.error(e?.message || t('That picture could not be read.')); } };
  const start = (kind) => (e) => { if (e.button) return; e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); hold.current = { kind, x: e.clientX, y: e.clientY, box }; };
  const move = (e) => { const s = hold.current; if (!s) return; const dx = e.clientX - s.x; const dy = e.clientY - s.y; setAt(s.kind === 'move' ? { x: s.box.x + dx, y: s.box.y + dy, w: s.box.w } : { x: s.box.x, y: s.box.y, w: s.box.w + dx }); };
  const end = () => { if (hold.current) { hold.current = null; keepPlace(box); } };
  const nudge = (e) => { const d = { ArrowLeft: [-16, 0], ArrowRight: [16, 0], ArrowUp: [0, -16], ArrowDown: [0, 16] }[e.key]; if (!d) return; e.preventDefault(); e.stopPropagation(); const next = { ...box, x: box.x + d[0], y: box.y + d[1] }; setAt(next); keepPlace(next); };
  const under = useCallback(async () => {
    try { const blob = await (await fetch(pic.src)).blob(); const got = await placeForLetter(new File([blob], 'reference', { type: blob.type }), project, g.unicodes?.[0]); const im = { src: got.src, ...(got.at || placeImage(got.width, got.height, project.hhea)) }; apply(p => onGlyph(p, current, x => addLayer(x, { kind: 'picture', ...im, opacity: 0.25 })), 'Laid the reference under the letter'); toast.success(t('It lies pale under {n}. Its layer moves, hides and removes it.', { n: glyphWord(project, g) }), { id: 'ref' }); }
    catch (e) { toast.error(e?.message || t('That picture could not be read.')); }
  }, [pic, project, g, current, apply, t]);
  if (!open) return null; const acts = pic && <><button type="button" onClick={under} disabled={!g} aria-label={t('Lay it under the letter')} title={t('Lay it pale under the letter')} className={btn}><Layers size={15} /></button><button type="button" onClick={() => apply(p => setRefPicture(p, null), 'Reference picture', { record: false })} aria-label={t('Take the picture away')} title={t('Take the picture away')} className={btn}><Trash2 size={15} /></button></>;
  return (
    <section aria-label={t('Reference picture')} data-ref-card className="fixed z-30 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-lg overflow-hidden" style={{ left: box.x, top: box.y, width: box.w }}>
      <div className="flex items-center border-b border-gray-200 dark:border-gray-800">
        <button type="button" onPointerDown={start('move')} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onKeyDown={nudge} aria-label={t('Move the card: drag it, or use the arrow keys')} title={t('Drag to move')} className="flex-1 min-w-0 h-8 [@media(pointer:coarse)]:h-10 max-md:h-10 flex items-center justify-center text-gray-400 cursor-move touch-none"><GripHorizontal size={16} /></button>
        {box.w >= 200 && acts}
        <button type="button" onClick={() => { setOpen(false); keepPlace({ open: false }); }} aria-label={t('Close the card')} title={t('Close the card. The picture is kept')} className={btn}><X size={15} /></button>
      </div>
      {pic ? <img src={pic.src} alt={t('Reference')} draggable={false} className="block w-full h-auto max-h-[70vh] object-contain bg-white select-none" /> : (
        <button type="button" onClick={() => file.current?.click()} onDragOver={e => e.preventDefault()} onDrop={(e) => { e.preventDefault(); e.stopPropagation(); take(e.dataTransfer.files?.[0]); }} className={cn('w-full px-3 py-8 flex flex-col items-center gap-2 text-center text-xs text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800')}><ImagePlus size={22} className="text-brand-600" />{t('Choose a picture to look at while you draw')}</button>
      )}
      {pic && box.w < 200 && <div className="flex border-t border-gray-200 dark:border-gray-800">{acts}</div>}
      {pic && <span role="presentation" onPointerDown={start('size')} onPointerMove={move} onPointerUp={end} onPointerCancel={end} title={t('Drag to resize')} className="absolute right-0 bottom-0 h-7 w-7 [@media(pointer:coarse)]:h-10 [@media(pointer:coarse)]:w-10 cursor-nwse-resize touch-none"><span className="absolute right-1 bottom-1 h-3 w-3 border-r-2 border-b-2 border-gray-500" /></span>}
      <input ref={file} type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; take(f); }} />
    </section>
  );
};

export default RefCard;
