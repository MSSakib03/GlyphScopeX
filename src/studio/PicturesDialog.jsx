// Pictures into glyphs: photos or scans of letters drawn on paper, one letter in each. The dialog
// says which glyph each one goes to (from the file's name, or typed), shows the traced outline
// between the font's lines as the settings change, and puts them all in place in one step.

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X, ImagePlus, ScanLine, ListOrdered } from 'lucide-react';
import toast from 'react-hot-toast';
import { Button, ConfirmationModal, DialogPanel } from '../components/UIComponents';
import { cn, plural } from '../utils/utils';
import { useT } from '../fontlab/i18n';
import { charOf, verticalFrame } from '../fontlab/labUtils';
import { contoursToPath } from '../fontlab/engine/outline';
import { putGlyph } from '../fontlab/engine/edits';
import { putTraced } from './tracedGlyph';
import { compileProject } from '../fontlab/engine/project';
import { readyForFont } from '../fontlab/engine/layerOps';
import { testConjuncts } from '../fontlab/engine/conjuncts';
import { getHarfBuzz } from '../utils/hb';
import { addLayer, onGlyph } from '../fontlab/engine/layers';
import { parseSvgName } from '../fontlab/engine/ligature';
import { ensureConjunct } from '../fontlab/engine/conjunctBuilder';
import { letterSpan, letterSides } from '../fontlab/engine/pictureFit';
import { placeForLetter, tracePicture } from './imageLayer';
import { PDF_ACCEPT, isPdf, pdfPicture } from './pdfFile';
import { placeImage } from '../fontlab/engine/canvasOps';
import { useEscape } from './toolHelpers';
import { oneCode } from '../editor/glyphSearch';
import { fieldCls } from './styles';
import TraceDialog from './TraceDialog';

let seq = 0;
const isDrawn = (g) => !!(g?.contours?.length || g?.components?.length);

/** What a picture is of, as text the user can change: a letter, a conjunct or a glyph's name. */
const targetText = (project, fileName) => {
  const { cp, seq: text, name } = parseSvgName(fileName);
  if (cp !== undefined) return String.fromCodePoint(cp);
  if (text) return text.replace(/[\s(_-]*\d*\)?$/u, '') || text;
  return project.glyphs.some(g => !g.removed && g.name === name) ? name : '';
};
/** The glyph (when there is one) and the character a target stands for. */
const readTarget = (project, target) => {
  const s = target.trim();
  if (!s) return null;
  const chars = [...s];
  const cp = oneCode(project, s); // (files from a Mac are named with é as e and its accent)
  if (cp !== null) { return { cp, gid: project.glyphs.findIndex(g => !g.removed && g.unicodes.includes(cp)) }; }
  const gid = project.glyphs.findIndex(g => !g.removed && g.name === s);
  if (gid >= 0) return { gid, cp: project.glyphs[gid].unicodes[0] };
  return chars.some(ch => ch.codePointAt(0) > 0x7F) ? { text: s, cp: chars[0].codePointAt(0), gid: -1 } : { bad: true };
};

/** What the font makes of texts with its own rules, by text (as the Conjuncts page asks): a conjunct it has already is not made again. */
const shapeTexts = async (project, texts) => {
  if (!texts.length) return new Map();
  await readyForFont(project);
  return new Map(testConjuncts(await getHarfBuzz(), compileProject(project), project, texts).map(x => [x.text, x]));
};

const ManyPictures = ({ project, apply, applyMeta, files, gid: onlyGid = null, onClose, onDone }) => {
  const t = useT();
  const frame = useMemo(() => verticalFrame(project), [project]);
  const [items, setItems] = useState([]); // { id, file, target, gid?, im, contours, error, placed, traced }
  const [smooth, setSmooth] = useState(2);
  const [auto, setAuto] = useState(true);
  const [level, setLevel] = useState(128);
  const [invert, setInvert] = useState(false);
  const [keep, setKeep] = useState(false);
  const [over, setOver] = useState(false);
  const fileRef = useRef(null);
  const only = onlyGid !== null ? project.glyphs[onlyGid] : null;

  const add = async (given) => {
    let list = given; if (given.some(isPdf)) { const made = await Promise.all(given.map(f => (isPdf(f) ? pdfPicture(f).catch((err) => { toast.error(`${f.name}: ${t(err.message)}`, { duration: 7000 }); return null; }) : f))); list = made.filter(Boolean); if (!list.length) return; }
    const pics = list.filter(f => /^image\//.test(f.type) || /\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(f.name));
    if (!pics.length) { if (list.length) toast.error(t('That is not a picture.')); return; }
    if (only) { setItems([{ id: ++seq, file: pics[0], target: charOf(only) || only.name, gid: onlyGid }]); return; }
    setItems(old => [...old, ...pics.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })).map(f => ({ id: ++seq, file: f, target: targetText(project, f.name) }))]);
  };
  const began = useRef(false);
  useEffect(() => { if (!began.current) { began.current = true; add(files || []); } }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const [shaped, setShaped] = useState({ project: null, by: new Map() });
  const seenAs = shaped.project === project ? shaped.by : null;
  const resolve = (it) => {
    if (it.gid !== undefined) return { gid: it.gid, cp: project.glyphs[it.gid].unicodes[0] ?? it.target.codePointAt(0) };
    const to = readTarget(project, it.target);
    if (!to?.text) return to;
    // the glyph it has in the font already, drawn or not
    const have = ensureConjunct(project, to.text, seenAs?.get(to.text) || null);
    return have.project === project && have.gid >= 0 ? { ...to, gid: have.gid } : to;
  };
  const texts = [...new Set(items.filter(it => it.gid === undefined).map(it => readTarget(project, it.target)?.text).filter(Boolean))];
  const textKey = texts.join(' ');
  useEffect(() => {
    if (!texts.length || texts.every(tx => seenAs?.has(tx))) return undefined;
    let live = true;
    const id = setTimeout(() => shapeTexts(project, texts).then((by) => { if (live) setShaped({ project, by }); }).catch(console.error), 150);
    return () => { live = false; clearTimeout(id); };
  }, [textKey, project]); // eslint-disable-line react-hooks/exhaustive-deps
  // what a picture's place and its outline were made from: only those whose letter or settings changed are made again
  const placeKey = (it) => `${resolve(it)?.cp}|${invert}`;
  const traceKey = (it) => `${placeKey(it)}|${smooth}|${auto ? 'auto' : level}`;
  const key = items.map(i => `${i.id}:${i.target}`).join('|');
  const busy = items.some(it => it.traced !== traceKey(it));
  useEffect(() => {
    let live = true;
    const id = setTimeout(async () => {
      for (const it of items) {
        const placed = placeKey(it); const traced = traceKey(it);
        if (it.traced === traced) continue;
        let done;
        try {
          let im = it.placed === placed ? it.im : null;
          if (!im) {
            const got = await placeForLetter(it.file, project, resolve(it)?.cp, { invert });
            if (!live) return;
            im = { src: got.src, ...(got.at || placeImage(got.width, got.height, project.hhea)) };
          }
          const contours = await tracePicture(im, { threshold: auto ? 'smart' : level, invert, smooth });
          done = { im, placed, contours, error: contours.length ? null : t('Nothing dark enough to trace. Try another threshold.') };
        } catch (err) { done = { contours: [], error: err?.message || String(err) }; }
        if (!live) return;
        setItems(old => old.map(x => (x.id === it.id ? { ...x, ...done, traced } : x)));
      }
    }, 180);
    return () => { live = false; clearTimeout(id); };
  }, [key, smooth, auto, level, invert]); // eslint-disable-line react-hooks/exhaustive-deps

  const targets = items.map(resolve);
  const ready = items.filter((it, i) => it.contours?.length && targets[i] && !targets[i].bad);
  const replacing = items.filter((it, i) => targets[i]?.gid >= 0 && isDrawn(project.glyphs[targets[i].gid])).length;
  // two pictures for one letter: the second would take the place of the first
  const spots = targets.map(x => (!x || x.bad ? null : x.gid >= 0 ? x.gid : x.text ?? `u${x.cp}`));
  const double = spots.map((s, i) => s !== null && spots.some((o, k) => k !== i && o === s));
  const doubled = double.includes(true);
  const [leaving, setLeaving] = useState(false);
  const leave = () => { if (items.length && !only) setLeaving(true); else onClose(); };
  useEscape(leave);
  const unnamed = items.filter((it, i) => !targets[i] || targets[i].bad).length;

  const fillInOrder = () => {
    const taken = new Set(targets.filter(x => x?.gid >= 0).map(x => x.gid));
    const free = project.glyphs.map((g, i) => [g, i]).filter(([g, i]) => i > 0 && !g.removed && g.unicodes.length && !isDrawn(g) && !taken.has(i) && /[\p{L}\p{N}\p{P}\p{S}\p{M}]/u.test(String.fromCodePoint(g.unicodes[0]))).map(([g]) => String.fromCodePoint(g.unicodes[0]));
    setItems(old => { let k = 0; return old.map((it, i) => (targets[i] && !targets[i].bad ? it : { ...it, target: free[k++] ?? '' })); });
  };

  const going = useRef(false); // a second click while the font is asked does nothing
  const commit = async (trace) => {
    if (going.current) return;
    going.current = true;
    let last = -1; let n = 0;
    let seen = seenAs || new Map();
    try { if (texts.some(tx => !seen.has(tx))) seen = await shapeTexts(project, texts); } catch (err) { console.error(err); } // the project's own rules still tell most
    const put = (p0) => {
      let p = p0; last = -1; n = 0;
      items.forEach((it, i) => {
        const to = targets[i];
        if (!to || to.bad || !it.im || (trace && !it.contours?.length)) return;
        let { gid } = to; const added = gid < 0 && !to.text;
        if (gid < 0 && to.text) { const res = ensureConjunct(p, to.text, seen.get(to.text)); p = res.project; gid = res.gid; if (gid < 0) return; }
        if (gid < 0) ({ project: p, gid } = putGlyph(p, { unicodes: [to.cp] }));
        // first, so that it moves with the outline when the sides are set
        if (keep || !trace) p = onGlyph(p, gid, x => addLayer(x, { kind: 'picture', ...it.im, opacity: 0.4 })); // (a picture layer more: the ones there stay)
        if (trace) p = putTraced(p, gid, it.contours, { cp: to.text ? undefined : to.cp, added });
        last = gid; n++;
      });
      return p;
    };
    going.current = false;
    put(project); // counts, and finds the glyph to show
    if (!n) return;
    const count = n; const show = last;
    (trace ? apply : applyMeta)(put, trace ? 'Traced pictures' : 'Placed pictures');
    toast.success(trace ? t('{n} traced.', { n: plural(count, 'letter') }) : t('Picture placed. Move or resize it, then press Trace.'));
    onDone(show, { traced: trace, count });
  };

  const top = frame.top; const h = frame.top - frame.bottom;
  const big = items.length === 1;
  return (
    <>
    <div className="fixed inset-0 z-[70] bg-gray-950/40 flex items-start justify-center pt-[5vh] px-3" onPointerDown={(e) => { if (e.target === e.currentTarget) leave(); }}>
      <DialogPanel role="dialog" aria-modal="true" aria-label={t('Letters from pictures')} className="w-full max-w-4xl max-h-[90dvh] flex flex-col rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 shadow-2xl"
        onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); e.stopPropagation(); setOver(false); add([...e.dataTransfer.files]); }}>
        <div className="flex items-center px-4 h-12 border-b border-gray-100 dark:border-gray-800 shrink-0">
          <h2 className="flex-1 text-sm font-semibold text-gray-900 dark:text-white">{only ? t('A picture of {n}', { n: charOf(only) || only.name }) : t('Letters from pictures')}</h2>
          <button type="button" onClick={leave} aria-label={t('Close')} className="p-1 rounded text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"><X size={16} /></button>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4">
          {!items.length ? (
            <button type="button" onClick={() => fileRef.current?.click()} className={cn('w-full rounded-xl border-2 border-dashed py-14 px-6 flex flex-col items-center gap-2 text-center', over ? 'border-brand-500 bg-brand-50 dark:bg-brand-950/40' : 'border-gray-300 dark:border-gray-700 hover:border-brand-400')}>
              <ImagePlus size={30} className="text-brand-600" />
              <span className="text-sm font-medium text-gray-900 dark:text-white">{t('Choose photos or drop them here')}</span>
              <span className="text-xs text-gray-500 dark:text-gray-400 max-w-md">{t('One letter in each picture. Name a file after its letter (ক.jpg, ক্ত.png, uni0995.png) and it finds its glyph by itself. Capitals beside small letters: A_.jpg. Signs by name: question.jpg.')}</span>
            </button>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-gray-600 dark:text-gray-300">
                <label className="flex items-center gap-1.5"><input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} className="accent-brand-600" />{t('Find the ink automatically')}</label>
                {!auto && <label className="flex items-center gap-2">{t('Threshold')}<input type="range" min={10} max={245} value={level} onChange={(e) => setLevel(Number(e.target.value))} className="w-28 accent-brand-600" /></label>}
                <label className="flex items-center gap-2">{t('Smoothing')}<input type="range" min={0} max={10} value={smooth} onChange={(e) => setSmooth(Number(e.target.value))} className="w-28 accent-brand-600" /></label>
                <label className="flex items-center gap-1.5"><input type="checkbox" checked={invert} onChange={(e) => setInvert(e.target.checked)} className="accent-brand-600" />{t('Light letters on a dark ground')}</label>
                <label className="flex items-center gap-1.5"><input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} className="accent-brand-600" />{t('Keep the picture behind the glyph')}</label>
                {busy && <span className="text-brand-700 dark:text-brand-300">{t('Tracing…')}</span>}
              </div>
              <div className={cn('grid gap-3', big ? 'grid-cols-1' : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4')}>
                {items.map((it, i) => {
                  const to = targets[i]; const span = letterSpan(project, to?.cp);
                  const pts = (it.contours || []).flat(); const w = pts.length ? Math.max(...pts.map(q => q.x)) + letterSides(project, to?.cp) : h * 0.7;
                  const vw = Math.max(w * 1.1, h * 0.8);
                  return (
                    <div key={it.id} className={cn('rounded-lg border overflow-hidden', !to || to.bad || double[i] ? 'border-amber-400' : 'border-gray-200 dark:border-gray-700')}>
                      <div className={cn('relative bg-white dark:bg-gray-950', big ? 'h-[46vh]' : 'h-36')}>
                        <svg viewBox={`${w / 2 - vw / 2} ${-top - h * 0.04} ${vw} ${h * 1.08}`} className="w-full h-full">
                          {it.im && <image href={it.im.src} x={it.im.x} y={-it.im.y} width={it.im.w} height={it.im.h} opacity={0.3} preserveAspectRatio="none" />}
                          {[0, span.top].map((y, k) => <line key={k} x1={-5000} x2={9000} y1={-y} y2={-y} className={k ? 'stroke-amber-400' : 'stroke-gray-400'} strokeWidth={h / 300} />)}
                          {it.contours?.length > 0 && <path d={contoursToPath(it.contours, 0)} transform="scale(1,-1)" className="fill-gray-900 dark:fill-gray-100" fillOpacity={0.85} />}
                        </svg>
                        {!only && <button type="button" onClick={() => setItems(old => old.filter(x => x.id !== it.id))} aria-label={t('Remove')} className="absolute top-1 right-1 p-1 rounded bg-white/80 dark:bg-gray-900/80 text-gray-500 dark:text-gray-400 hover:text-red-600"><X size={13} /></button>}
                      </div>
                      {it.error && <p className="px-2 py-1 text-[11px] text-amber-700 dark:text-amber-400">{it.error}</p>}
                      {double[i] && <p className="px-2 py-1 text-[11px] text-amber-700 dark:text-amber-400">{t('Another picture is for this letter too: change one, or remove it.')}</p>}
                      {!only && (
                        <div className="flex items-center gap-1.5 p-1.5 border-t border-gray-100 dark:border-gray-800">
                          <input value={it.target} onChange={(e) => { const v = e.target.value; setItems(old => old.map(x => (x.id === it.id ? { ...x, target: v } : x))); }} placeholder={t('Letter')} aria-label={t('The letter in {n}', { n: it.file.name })} className={cn(fieldCls, 'w-20 text-base text-center py-0.5')} />
                          <span className="flex-1 min-w-0 truncate text-[10px] text-gray-500 dark:text-gray-400" title={it.file.name}>{it.file.name}</span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
              {!only && (
                <div className="flex flex-wrap items-center gap-2">
                  <Button size="xs" variant="secondary" onClick={() => fileRef.current?.click()}><ImagePlus size={13} /> {t('More pictures')}</Button>
                  {unnamed > 0 && <Button size="xs" variant="secondary" onClick={fillInOrder}><ListOrdered size={13} /> {t('Fill the rest with the next empty letters')}</Button>}
                  {unnamed > 0 && <span className="text-xs text-amber-700 dark:text-amber-400">{t(unnamed === 1 ? '1 picture has no letter yet: type it under the picture.' : '{n} pictures have no letter yet: type it under the picture.', { n: unnamed })}</span>}
                </div>
              )}
            </>
          )}
          <input ref={fileRef} type="file" accept={`image/*,${PDF_ACCEPT}`} multiple={!only} className="hidden" onChange={(e) => { const f = [...(e.target.files || [])]; e.target.value = ''; add(f); }} />
        </div>
        <div className="flex items-center gap-2 px-4 py-3 border-t border-gray-100 dark:border-gray-800 shrink-0">
          <span className="flex-1 text-xs text-gray-500 dark:text-gray-400">{replacing > 0 && ready.length > 0 ? (replacing === 1 ? t('This glyph is drawn already; its outline will be replaced (you can undo).') : t('{n} glyphs are drawn already; their outlines will be replaced (you can undo).', { n: replacing })) : ''}</span>
          <Button variant="secondary" onClick={leave}>{t('Cancel')}</Button>
          {only && items.length > 0 && <Button variant="secondary" onClick={() => commit(false)} disabled={!items[0].im || busy}>{t('Only place it behind')}</Button>}
          <Button onClick={() => commit(true)} disabled={!ready.length || busy || doubled}><ScanLine size={15} /> {ready.length > 1 ? t('Trace {n} letters', { n: ready.length }) : t('Trace')}</Button>
        </div>
      </DialogPanel>
    </div>
    <ConfirmationModal isOpen={leaving} title={t('Close without tracing?')} message={t('The pictures and the letters typed for them are not kept.')} confirmText={t('Close')} isDangerous onConfirm={onClose} onCancel={() => setLeaving(false)} />
    </>
  );
};

/**
 * A picture for the one letter in view opens the tracing dialog for one letter (`trace`: a picture that is placed
 * behind it already; else the file, or none yet); pictures for many letters open the list above.
 * `main`, `applyMeta`: the project itself and its own apply; `master`, `hand`, `tab`: the master in view, the layer in hand, the tab's settings.
 */
const PicturesDialog = ({ main = null, master = null, hand = null, tab = null, trace = null, ...rest }) => (rest.gid !== null && rest.gid !== undefined
  ? <TraceDialog project={main || rest.project} apply={rest.applyMeta || rest.apply} gid={rest.gid} picture={trace} file={rest.files?.[0] || null} tab={tab} hand={hand} master={master} onClose={rest.onClose} onDone={rest.onDone} />
  : <ManyPictures {...rest} />);

export default PicturesDialog;
