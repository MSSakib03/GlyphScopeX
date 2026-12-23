// Trace a sheet of letters (FontLab: autotrace a scanned image into glyphs). A scan or photo of
// written letters is cut into one box per letter in reading order (any script: left to right,
// right to left, or vertical columns), and each box is traced into its character's glyph.

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X, ImagePlus } from 'lucide-react';
import toast from 'react-hot-toast';
import { Button, DialogPanel, Segmented } from '../components/UIComponents';
import { cn, plural } from '../utils/utils';
import { useT } from '../fontlab/i18n';
import { imageToMask, inkMask, segmentSheet, traceSheetBox } from '../fontlab/engine/imageTrace';
import { putGlyph, setOutline, setSpacing, setGlyphProps } from '../fontlab/engine/edits';
import { pageScale, letterSides } from '../fontlab/engine/pictureFit';
import { needsDrawing } from './glyphSets';
import { sheetLetters, useEscape } from './toolHelpers';
import { fieldCls, labelCls } from './styles';
import { keyText } from './commands';

const MAX_SIDE = 2000;

/** Decode a picture file into RGBA pixels, at most MAX_SIDE pixels on its long side. */
const decodeImage = async (file) => {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * k)); const h = Math.max(1, Math.round(bmp.height * k));
  const canvas = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h });
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); // transparent pictures: paper behind
  ctx.drawImage(bmp, 0, 0, w, h);
  bmp.close?.();
  return ctx.getImageData(0, 0, w, h);
};

/** The font's characters that have no drawing yet, in glyph order. */
const emptyChars = (project) => project.glyphs.filter(g => g.unicodes?.length && needsDrawing(g)).map(g => String.fromCodePoint(g.unicodes[0]));
// More than this fit on no sheet: the person says which ones are on it
const MANY = 300;

const roundContours = (contours) => contours.map(c => c.map(p => ({ ...p, x: Math.round(p.x), y: Math.round(p.y) })));

const TraceSheetDialog = ({ project, apply, onClose }) => {
  const t = useT();
  useEscape(onClose);
  const [image, setImage] = useState(null); // ImageData
  const [busy, setBusy] = useState(false);
  const [autoTh, setAutoTh] = useState(true);
  const [th, setTh] = useState(128);
  const [invert, setInvert] = useState(false);
  const [direction, setDirection] = useState('ltr');
  const [square, setSquare] = useState(false);
  const [sizing, setSizing] = useState('line');
  const [upp, setUpp] = useState(2);
  const empty = useMemo(() => emptyChars(project), [project]);
  // a space between them keeps a mark apart from the letter before it
  const [chars, setChars] = useState(() => (empty.length > MANY ? '' : empty.join(' ')));
  const [dragOver, setDragOver] = useState(false);
  // a click on a box leaves it out: a smudge or a crossed-out letter must not shift the rest
  const [skipped, setSkipped] = useState(() => new Set());
  const fileRef = useRef(null);
  const canvasRef = useRef(null);

  const load = async (file) => {
    if (!file || !/^image\//.test(file.type || 'image/')) { toast.error(t('That is not a picture.')); return; }
    setBusy(true);
    try { setImage(await decodeImage(file)); setSkipped(new Set()); } catch (err) { console.error(err); toast.error(t('Could not read the picture.')); }
    setBusy(false);
  };
  const loadRef = useRef(load);
  useEffect(() => { loadRef.current = load; });

  // paste a picture from the clipboard
  useEffect(() => {
    const onPaste = (e) => {
      const item = [...(e.clipboardData?.items || [])].find(i => i.type.startsWith('image/'));
      if (item) { e.preventDefault(); loadRef.current(item.getAsFile()); }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, []);

  const vertical = direction === 'ttb' || direction === 'ttb-ltr';
  const mask = useMemo(() => (image ? autoTh ? inkMask(image, { invert }) : imageToMask(image, { threshold: th, invert }) : null), [image, autoTh, th, invert]);
  const seg = useMemo(() => (mask ? segmentSheet(mask.mask, mask.width, mask.height, { direction, square: vertical || square }) : null), [mask, direction, square, vertical]);
  const found = useMemo(() => (seg ? seg.lines.flatMap(line => line.boxes.map(box => ({ box, line, key: `${box.x0},${box.y0},${box.x1},${box.y1}` }))) : []), [seg]);
  const boxes = useMemo(() => found.filter(b => !skipped.has(b.key)), [found, skipped]);
  const toggleKey = (key) => setSkipped((s) => { const n = new Set(s); if (!n.delete(key)) n.add(key); return n; });
  const toggleBox = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * mask.width; const y = ((e.clientY - r.top) / r.height) * mask.height;
    const pad = 6 * (mask.width / r.width); // small smudges are hard to hit
    const hit = found.filter(({ box: b }) => x >= b.x0 - pad && x <= b.x1 + pad && y >= b.y0 - pad && y <= b.y1 + pad)
      .sort((p, q) => (p.box.x1 - p.box.x0) * (p.box.y1 - p.box.y0) - (q.box.x1 - q.box.x0) * (q.box.y1 - q.box.y0))[0];
    if (hit) toggleKey(hit.key);
  };
  const { letters, loose } = useMemo(() => sheetLetters(project, chars), [project, chars]);

  const asc = project.hhea?.ascender ?? Math.round(project.upm * 0.8);
  const desc = project.hhea?.descender ?? -Math.round(project.upm * 0.2);
  // one size for the whole sheet: its letters reach the heights such letters have in the font
  // (ক the headline, H the cap height), or the usual line is the ascender to descender
  const unitsPerPixel = useMemo(() => {
    if (sizing === 'fixed') return Math.max(0.01, Number(upp) || 1);
    if (!seg?.lines.length) return 1;
    const known = vertical ? null : pageScale(project, boxes.slice(0, letters.length).map(({ box, line }, i) => ({ cp: letters[i].codePointAt(0), box, baseline: line.baseline })));
    if (known) return known;
    const sizes = seg.lines.map(l => (vertical ? l.right - l.left : l.bottom - l.top)).sort((a, b) => a - b);
    const px = sizes[sizes.length >> 1] || 1;
    return (vertical ? project.upm : asc - desc) / px;
  }, [sizing, upp, seg, boxes, letters, vertical, project, asc, desc]);

  // preview: the picture as ink, with each letter's box numbered
  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv || !mask) return;
    const { width: w, height: h } = mask;
    const k = Math.min(1, 640 / w, 360 / h);
    const dpr = window.devicePixelRatio || 1;
    cv.width = Math.round(w * k * dpr); cv.height = Math.round(h * k * dpr);
    cv.style.width = `${Math.round(w * k)}px`; cv.style.height = `${Math.round(h * k)}px`;
    const ctx = cv.getContext('2d');
    const img = new ImageData(w, h);
    for (let i = 0; i < w * h; i++) { const v = mask.mask[i] ? 30 : 255; img.data[i * 4] = v; img.data[i * 4 + 1] = v; img.data[i * 4 + 2] = v; img.data[i * 4 + 3] = 255; }
    const tmp = Object.assign(document.createElement('canvas'), { width: w, height: h });
    tmp.getContext('2d').putImageData(img, 0, 0);
    ctx.setTransform(k * dpr, 0, 0, k * dpr, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(tmp, 0, 0);
    const lw = 1.5 / k;
    ctx.lineWidth = lw;
    ctx.font = `${Math.round(11 / k)}px sans-serif`;
    seg?.lines.forEach(line => {
      if (line.baseline != null) {
        ctx.strokeStyle = 'rgba(16,185,129,0.8)'; ctx.setLineDash([4 / k, 3 / k]);
        ctx.beginPath(); ctx.moveTo(line.left, line.baseline); ctx.lineTo(line.right, line.baseline); ctx.stroke();
        ctx.setLineDash([]);
      }
    });
    found.filter(b => skipped.has(b.key)).forEach(({ box }) => {
      ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.fillRect(box.x0, box.y0, box.x1 - box.x0, box.y1 - box.y0);
      ctx.strokeStyle = 'rgba(239,68,68,0.9)';
      ctx.strokeRect(box.x0, box.y0, box.x1 - box.x0, box.y1 - box.y0);
      ctx.beginPath(); ctx.moveTo(box.x0, box.y0); ctx.lineTo(box.x1, box.y1); ctx.moveTo(box.x1, box.y0); ctx.lineTo(box.x0, box.y1); ctx.stroke();
    });
    boxes.forEach(({ box }, i) => {
      const extra = i >= letters.length;
      ctx.strokeStyle = extra ? 'rgba(156,163,175,0.9)' : 'rgba(99,102,241,0.95)';
      ctx.strokeRect(box.x0, box.y0, box.x1 - box.x0, box.y1 - box.y0);
      const label = `${i + 1}${letters[i] ? ` ${letters[i]}` : ''}`;
      const tw = ctx.measureText(label).width + 4 / k;
      const lh = 14 / k;
      ctx.fillStyle = extra ? 'rgba(156,163,175,0.9)' : 'rgba(79,70,229,0.95)';
      ctx.fillRect(box.x0, box.y0 - lh, tw, lh);
      ctx.fillStyle = '#fff';
      ctx.fillText(label, box.x0 + 2 / k, box.y0 - 3 / k);
    });
  }, [mask, seg, boxes, found, skipped, letters]);

  const count = Math.min(boxes.length, letters.length);
  const drawn = useMemo(() => new Set(project.glyphs.filter(g => !g.removed && (g.contours?.length || g.components?.length)).flatMap(g => g.unicodes)), [project]);
  const replacing = letters.slice(0, count).filter(ch => drawn.has(ch.codePointAt(0))).length;

  const trace = () => {
    if (!mask || !count) return;
    const middle = (asc + desc) / 2;
    let set = 0;
    const put = (p0) => {
      let p = p0; set = 0;
      for (let i = 0; i < count; i++) {
        const cp = letters[i].codePointAt(0);
        let gid = p.glyphs.findIndex(g => !g.removed && g.unicodes?.includes(cp));
        if (gid < 0) ({ project: p, gid } = putGlyph(p, { unicodes: [cp] }));
        const { box, line } = boxes[i];
        const sb = letterSides(p, cp);
        const r = traceSheetBox(mask.mask, mask.width, mask.height, box, line, { unitsPerPixel, sidebearing: sb, advance: p.upm, middle, labels: seg.labels });
        if (!r.contours.length) continue;
        p = setOutline(p, gid, { contours: roundContours(r.contours), components: [] });
        p = line.vertical ? setGlyphProps(p, gid, { advance: r.advance }) : setSpacing(p, gid, { lsb: sb, rsb: sb });
        set++;
      }
      return p;
    };
    const res = put(project); const n = set;
    if (!n) { toast(t('Nothing in these boxes could be traced.')); return; }
    apply((p) => (p === project ? res : put(p)), t('Trace a sheet of letters'));
    toast.success(t('{n} traced.', { n: plural(n, 'letter') }));
    onClose();
  };

  const dirOptions = [
    { value: 'ltr', label: t('Left to right') },
    { value: 'rtl', label: t('Right to left') },
    { value: 'ttb', label: t('Vertical, right to left') },
    { value: 'ttb-ltr', label: t('Vertical, left to right') },
  ];

  return (
    <div className="fixed inset-0 z-[70] bg-gray-950/40 flex items-start justify-center pt-[6vh] px-3" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <DialogPanel role="dialog" aria-modal="true" aria-label={t('Trace a sheet of letters')} className="w-full max-w-3xl max-h-[88dvh] flex flex-col rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 shadow-2xl">
        <div className="flex items-center px-4 h-11 border-b border-gray-100 dark:border-gray-800 shrink-0">
          <h2 className="flex-1 text-sm font-semibold text-gray-900 dark:text-white">{t('Trace a sheet of letters')}</h2>
          <button type="button" onClick={onClose} aria-label={t('Close')} className="p-1 rounded text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"><X size={16} /></button>
        </div>
        <div className="p-4 space-y-3 overflow-y-auto">
          <p className="text-xs text-gray-500 dark:text-gray-400">{t('A scan or photo of letters written in rows (or columns), dark on light. Each letter becomes the outline of its character, in order.')}</p>
          <div
            onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => { e.preventDefault(); setDragOver(false); load(e.dataTransfer.files?.[0]); }}
            className={cn('rounded-lg border-2 border-dashed flex flex-col items-center justify-center gap-2 p-3 min-h-[140px] bg-gray-50 dark:bg-gray-950',
              dragOver ? 'border-brand-400' : 'border-gray-200 dark:border-gray-700')}
          >
            {mask ? <canvas ref={canvasRef} role="img" aria-label={t('The sheet, with a box round each letter')} onClick={toggleBox} title={t('Click a box to leave it out, or to take it back')} className="max-w-full rounded border border-gray-200 dark:border-gray-800 cursor-pointer" /> : (
              <>
                <ImagePlus size={24} className="text-gray-500 dark:text-gray-400" />
                <p className="text-xs text-gray-500 dark:text-gray-400 text-center">{busy ? t('Reading the picture…') : keyText(t('Drop a picture here, paste it (Ctrl+V), or pick a file.'))}</p>
              </>
            )}
            <div className="flex items-center gap-2">
              <Button variant="secondary" size="sm" onClick={() => fileRef.current?.click()}>{mask ? t('Another picture') : t('Pick a picture')}</Button>
              {mask && <span className="text-[11px] text-gray-500 dark:text-gray-400">{t('{w} × {h} pixels', { w: mask.width, h: mask.height })} · {t('Click a box to leave it out')}</span>}
            </div>
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => { load(e.target.files?.[0]); e.target.value = ''; }} />
          </div>

          {found.length > 0 && (
            <fieldset>
              <legend className={labelCls}>{t('Boxes to trace')}</legend>
              <div className="mt-1 max-h-24 overflow-y-auto custom-scrollbar flex flex-wrap gap-x-3 gap-y-1 text-xs text-gray-600 dark:text-gray-300">
                {found.map((b) => {
                  const at = boxes.indexOf(b);
                  return <label key={b.key} className="flex items-center gap-1"><input type="checkbox" checked={at >= 0} onChange={() => toggleKey(b.key)} />{at >= 0 ? `${at + 1} ${letters[at] ?? ''}` : t('left out')}</label>;
                })}
              </div>
            </fieldset>
          )}

          <div className="grid sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <span className={labelCls}>{t('Ink')}</span>
              <div className="flex items-center gap-2">
                <label className="flex items-center gap-1 text-xs text-gray-600 dark:text-gray-300"><input type="checkbox" checked={autoTh} onChange={(e) => { setAutoTh(e.target.checked); if (mask) setTh(mask.threshold ?? 128); }} />{t('Automatic')}</label>
                <input type="range" min={1} max={255} value={autoTh && mask ? mask.threshold ?? 128 : th} disabled={autoTh} onChange={(e) => setTh(Number(e.target.value))} aria-label={t('Threshold')} className="flex-1" />
                <span className="w-8 text-right text-[11px] text-gray-500 dark:text-gray-400 tabular-nums">{autoTh && mask ? mask.threshold ?? '—' : th}</span>
              </div>
              <label className="flex items-center gap-1 text-xs text-gray-600 dark:text-gray-300"><input type="checkbox" checked={invert} onChange={(e) => setInvert(e.target.checked)} />{t('Light letters on a dark ground')}</label>
            </div>
            <div className="space-y-1">
              <span className={labelCls}>{t('Reading order')}</span>
              <Segmented size="xs" ariaLabel={t('Rows')} options={dirOptions.slice(0, 2)} value={direction} onChange={setDirection} />
              <Segmented size="xs" ariaLabel={t('Columns')} options={dirOptions.slice(2)} value={direction} onChange={setDirection} />
              {!vertical && <label className="flex items-center gap-1 text-xs text-gray-600 dark:text-gray-300"><input type="checkbox" checked={square} onChange={(e) => setSquare(e.target.checked)} />{t('Square characters in parts (Chinese, Japanese, Korean)')}</label>}
            </div>
          </div>

          <div className="space-y-1">
            <span className={labelCls}>{t('Size')}</span>
            <Segmented size="xs" ariaLabel={t('Size')} value={sizing} onChange={setSizing} options={[
              { value: 'line', label: vertical ? t('Column width = the em') : t('Fit to the font’s lines') },
              { value: 'fixed', label: t('Fixed units per pixel') },
            ]} />
            {sizing === 'fixed'
              ? <input type="number" min={0.01} step={0.1} value={upp} onChange={(e) => setUpp(e.target.value)} aria-label={t('Units per pixel')} className={cn(fieldCls, 'w-28')} />
              : seg?.lines.length ? <p className="text-[11px] text-gray-500 dark:text-gray-400">{t('{u} units per pixel', { u: unitsPerPixel.toFixed(2) })}</p> : null}
          </div>

          <label className="block">
            <span className={labelCls}>{t('The characters on the sheet, in order')}</span>
            <textarea rows={2} value={chars} onChange={(e) => setChars(e.target.value)} placeholder="abc কখগ ابت 永字 ᠠᠡᠢ" className={cn(fieldCls, 'mt-1 text-sm')} />
          </label>
          {empty.length > MANY && !chars.trim() && <p className="text-xs text-gray-500 dark:text-gray-400">{t('{n} characters of this font have no drawing yet: type the ones on this sheet.', { n: empty.length.toLocaleString() })}</p>}
          {loose && <p className="text-xs text-amber-600 dark:text-amber-400">{t('A mark typed after a letter counts as a box of its own.')}</p>}
          {replacing > 0 && <p className="text-xs text-amber-600 dark:text-amber-400">{t(replacing === 1 ? '1 letter is drawn already; its outline will be replaced (you can undo).' : '{n} letters are drawn already; their outlines will be replaced (you can undo).', { n: replacing })}</p>}
          {mask && (
            <p className={cn('text-xs', boxes.length === letters.length ? 'text-gray-500 dark:text-gray-400' : 'text-amber-600 dark:text-amber-400')}>
              {t('{b} found on the sheet; {c} typed.', { b: plural(boxes.length, 'letter'), c: plural(letters.length, 'character') })}
              {boxes.length !== letters.length && ` ${t('The first {n} will be traced. Click a box that is no letter to leave it out, or correct the characters.', { n: count })}`}
            </p>
          )}
        </div>
        <div className="flex justify-end gap-2 px-4 py-3 border-t border-gray-100 dark:border-gray-800 shrink-0">
          <Button variant="secondary" onClick={onClose}>{t('Cancel')}</Button>
          <Button onClick={trace} disabled={!count}>{count ? t('Trace {n}', { n: plural(count, 'letter') }) : t('Trace')}</Button>
        </div>
      </DialogPanel>
    </div>
  );
};

export default TraceSheetDialog;
