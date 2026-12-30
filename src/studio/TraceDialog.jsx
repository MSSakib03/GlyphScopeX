// One letter from a picture: a photo or scan of a letter becomes its outline, or the pen strokes that wrote it.
// Three steps on one screen. Straighten: turn it, cut it, pull the paper's corners square. Ink: where ink ends
// and paper begins, with the outline it will make drawn over the photo as the sliders move. Trace: as an
// outline, or as strokes that stay live under the brush. The work is done off the page (traceClient.js).

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ImagePlus, ScanLine, RotateCcw } from 'lucide-react';
import toast from 'react-hot-toast';
import { cn, plural } from '../utils/utils';
import { useT } from '../fontlab/i18n';
import { charOf } from '../fontlab/labUtils';
import { runTrace, stopTrace } from '../fontlab/traceClient';
import { cropTo } from '../fontlab/engine/tracePrep';
import { contoursToPath } from '../fontlab/engine/outline';
import { masterAsProject } from '../fontlab/engine/masters';
import { addLayer, onGlyph } from '../fontlab/engine/layers';
import { keepLocked } from '../fontlab/engine/lockedLayers';
import { shapesOf } from '../fontlab/engine/live';
import { shapes } from '../fontlab/engine/shapeWorker';
import { brushOf } from '../fontlab/engine/brushes';
import { placeImage } from '../fontlab/engine/canvasOps';
import { pixelsOf, placeForLetter } from './imageLayer';
import { nextFrame } from './liveStore';
import { addTraced } from './tracedGlyph';
import { layerInHand, whyNot } from './layerEdit';
import { useEscape } from './toolHelpers';
import { keyText } from './commands';
import { newestWins, sliderLevel, WHOLE, cropPixels, isWhole, cornersOf, cornersFit, turnFor, fingerOnly, withoutKeys, placeOnPicture, placeForInk, contoursAt, pictureAt, strokesAt, pointsIn } from './traceFlow';
import { TraceShell, BigButton, Slide, Tick, Step, Note, Choice, PictureStage, CropHandles, CornerHandles } from './traceUi';
import { greyToPng } from './traceCanvas';
import { PDF_ACCEPT, isPdf, pdfPicture } from './pdfFile';

const SIDE = 1600; // the most pixels a letter's picture is read at
const isPicture = (f) => !!f && (/^image\//.test(f.type || '') || /\.(png|jpe?g|webp|gif|bmp|avif|svg)$/i.test(f.name || ''));

/** The ink's box in the prepared picture, from what was traced in a cut of it. */
const inkOf = (made) => {
  let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
  const see = (x, y, r = 0) => { if (x - r < x0) x0 = x - r; if (x + r > x1) x1 = x + r; if (y - r < y0) y0 = y - r; if (y + r > y1) y1 = y + r; };
  if (made.contours) made.contours.forEach(c => c.forEach((p) => { if (p.on !== false) see(p.x, p.y); }));
  else made.strokes.forEach(s => s.pts.forEach(p => see(p.x, p.y, (p.w || 0) / 2)));
  if (x1 <= x0 || y1 <= y0) return null;
  const { box } = made;
  return { x0: box.x0 + x0, x1: box.x0 + x1, y0: box.y1 - y1, y1: box.y1 - y0 };
};

/** The line of a pen stroke for SVG: a ring comes back to where it began, and a dot (one point) goes to itself, or nothing of it would be seen. */
const linePoints = (st) => (st.closed || st.pts.length === 1 ? [...st.pts, st.pts[0]] : st.pts).map(p => `${p.x},${p.y}`).join(' ');

const TraceDialog = ({ project, gid, picture = null, file: file0 = null, tab = null, hand = null, master = null, apply, onClose, onDone }) => {
  const t = useT();
  const view = useMemo(() => (master ? masterAsProject(project, master) : project), [project, master]);
  const g = view.glyphs[gid]; const cp = g?.unicodes?.[0]; const sign = g ? charOf(g) || g.name : '';
  const layer = g ? layerInHand(g, hand) : null; const closed = whyNot(layer);
  const drawn = !!(g?.contours?.length || g?.components?.length);

  const [file, setFile] = useState(file0);
  const [image, setImage] = useState(null); // the picture as it came: { data, width, height }
  const [found, setFound] = useState(0); // how far the engine would turn it
  const [ready, setReady] = useState(false);
  const [turn, setTurn] = useState(0); const byHand = useRef(false);
  const [corners, setCorners] = useState(null); // the paper's corners in the picture as it came, once used
  const [pull, setPull] = useState(null); // the corners while they are being put
  const [crop, setCrop] = useState(WHOLE);
  const [invert, setInvert] = useState(!!tab?.traceInvert);
  const [auto, setAuto] = useState(tab?.traceAuto !== false);
  const [level, setLevel] = useState(tab?.traceThreshold ?? 128);
  const [weight, setWeight] = useState(0);
  const [clean, setClean] = useState(true);
  const [sharp, setSharp] = useState(!!tab?.traceEdge);
  const [smooth, setSmooth] = useState(Math.min(6, tab?.traceSmooth ?? 2));
  const [mode, setMode] = useState('outline');
  const [into, setInto] = useState(closed ? 'new' : 'hand');
  const [keep, setKeep] = useState(false);
  const [prep, setPrep] = useState(null);
  const [made, setMade] = useState(null);
  const [preparing, setPreparing] = useState(false); const [tracing, setTracing] = useState(false); const [placing, setPlacing] = useState(false);
  const [error, setError] = useState(null);
  const [over, setOver] = useState(false);
  const fileRef = useRef(null);
  useEscape(() => { if (pull) setPull(null); else onClose(); });

  // the two queues: making the picture ready, and tracing it; in each only the newest request counts
  const queues = useRef(null);
  useEffect(() => {
    const q = { prep: newestWins({ delay: 70 }), trace: newestWins({ delay: 50 }) }; queues.current = q;
    return () => { q.prep.stop(); q.trace.stop(); stopTrace(); };
  }, []);

  const source = file || picture?.src || null;
  useEffect(() => {
    if (!source) return undefined;
    let live = true;
    setImage(null); setPrep(null); setMade(null); setReady(false); setError(null); setCorners(null); setPull(null); setCrop(WHOLE); byHand.current = false;
    (async () => {
      try {
        const data = await pixelsOf(source, SIDE); if (live) setImage(data);
      } catch (err) { if (live) setError(err?.message || String(err)); }
    })();
    return () => { live = false; };
  }, [source]);
  // how far the writing is turned, asked again when ink and paper change places: a turn set by hand stays
  useEffect(() => {
    if (!image) return undefined;
    let live = true;
    runTrace('look', { image, invert }).then((look) => { if (!live) return; const by = turnFor(look); setFound(by); if (!byHand.current) setTurn(by); setReady(true); }, (err) => { if (live) setError(err?.message || String(err)); });
    return () => { live = false; };
  }, [image, invert]);

  useEffect(() => {
    if (!image || !ready) return;
    setPreparing(true);
    queues.current.prep.ask(
      () => runTrace('prepare', { image, options: { invert, corners, straighten: turn ? -turn : false, despeckle: false, rules: false } }),
      (out, err) => { setPreparing(false); if (err) setError(err.message || String(err)); else { setError(null); setPrep(out); } },
    );
  }, [image, ready, invert, corners, turn]);

  const edge = sharp && mode === 'outline'; // (pen strokes have no corners to keep: the box for it is not there, and the specks go as asked)
  useEffect(() => {
    if (!prep) return;
    const box = cropPixels(crop, prep.width, prep.height);
    setTracing(true);
    queues.current.trace.ask(async () => {
      const cut = cropTo(prep.grey, prep.width, prep.height, box, 0);
      const m = await runTrace('mask', { grey: cut.data, width: cut.width, height: cut.height, level: auto ? 'auto' : level, weight, despeckle: clean && !edge });
      const out = mode === 'centre'
        ? await runTrace('centre', { mask: m.mask, width: cut.width, height: cut.height })
        : await runTrace('outline', { mask: m.mask, grey: cut.data, width: cut.width, height: cut.height, level: m.level, smooth: smooth / 2, ...(edge ? { edge: true, minArea: 4 } : {}) });
      return { prep, box, level: m.level, weight, mask: m.mask, cut, contours: out.contours || null, strokes: out.strokes || null };
    }, (out, err) => { setTracing(false); if (err) setError(err.message || String(err)); else { setError(null); setMade(out); } });
  }, [prep, crop, auto, level, weight, clean, edge, smooth, mode]);

  const asked = useRef(0); // (a PDF takes a while: a picture chosen meanwhile stays)
  const take = (list) => { const pdf = [...(list || [])].find(isPdf); if (pdf) { const mine = ++asked.current; pdfPicture(pdf).then(f => { if (mine === asked.current) setFile(f); }, err => toast.error(t(err.message), { duration: 7000 })); return; } const f = [...(list || [])].find(isPicture); if (f) { asked.current++; setFile(f); } else if (list?.length) toast.error(t('That is not a picture.')); };
  const takeRef = useRef(take); useEffect(() => { takeRef.current = take; });
  useEffect(() => {
    if (picture) return undefined;
    const onPaste = (e) => { const item = [...(e.clipboardData?.items || [])].find(i => i.type.startsWith('image/')); if (item) { e.preventDefault(); takeRef.current([item.getAsFile()]); } };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [picture]);

  const [two, setTwo] = useState(false); const blank = useMemo(() => (prep ? { data: new Uint8Array(prep.width * prep.height).fill(255), width: prep.width, height: prep.height } : null), [prep]); // the result below the picture, at the same size
  const busy = preparing || tracing || !ready;
  const fresh = made && made.prep === prep ? made : null;
  const count = fresh ? pointsIn(fresh.contours || fresh.strokes) : 0;
  const nothing = !!fresh && !busy && !count;
  const quality = prep?.quality || null;
  const going = useRef(false);

  const commit = async () => {
    if (!fresh || busy || going.current || pull) return;
    const ink = inkOf(fresh);
    if (!ink) { toast(t('Nothing dark enough to trace. Move the ink slider.'), { id: 'img' }); return; }
    if (into === 'hand' && closed) { toast(t(closed), { id: 'layer-closed' }); return; }
    going.current = true; setPlacing(true);
    try {
      const { box } = fresh;
      const at = picture ? placeOnPicture(prep, box, picture, image.width) : placeForInk(view, cp, ink);
      let contours = null; const pieces = []; let fell = false;
      if (fresh.strokes) {
        const { brush } = brushOf(tab || {}, project.upm);
        for (const item of strokesAt(fresh.strokes, at, box, brush)) {
          let band = null;
          try { band = await shapes.paint(item, shapesOf(view)); } catch { band = null; }
          if (band?.length) pieces.push({ item, band });
        }
        if (pieces.length) contours = pieces.flatMap(x => x.band);
        else { // the brush could paint nothing here: the outline of the ink instead
          fell = true;
          const out = await runTrace('outline', { mask: fresh.mask, grey: fresh.cut.data, width: fresh.cut.width, height: fresh.cut.height, level: fresh.level, smooth: smooth / 2 });
          contours = contoursAt(out.contours, at, box);
        }
      } else contours = contoursAt(fresh.contours, at, box);
      if (!contours.length) { toast(t('Nothing dark enough to trace. Move the ink slider.'), { id: 'img' }); return; }
      const behind = !picture && keep ? { kind: 'picture', src: await greyToPng(prep.grey, prep.width, prep.height, box), ...pictureAt(at, box), opacity: 0.4 } : null;
      const put = (p) => addTraced(behind ? onGlyph(p, gid, x => addLayer(x, behind)) : p, gid, contours, { pieces, into, hand, master, cp, name: t('Traced') });
      const now = put(project); if (now === project) { toast(t('The layer in hand takes no drawing. Choose a new layer.'), { id: 'layer-closed' }); return; }
      const stays = keepLocked(project, now).kept.length > 0; apply(put, master ? `Traced the picture (${master})` : 'Traced the picture');
      if (stays) return; // (a locked layer keeps its drawing, and that was said: the window stays, for another place to put it)
      await nextFrame(); // (the letter in one frame, the window that closes and the tool in the next)
      const n = pointsIn(contours);
      toast.success(fell ? t('The brush could not paint these strokes: the outline was traced instead ({n}).', { n: plural(n, 'point') }) : pieces.length ? t('Traced as {s} that stay live under the brush.', { s: plural(pieces.length, 'pen stroke') }) : t('Traced: {n}.', { n: plural(n, 'point') }), { id: 'img' });
      onDone(gid, { traced: true, count: 1 });
    } catch (err) { toast.error(err?.message || String(err), { id: 'img' }); } finally { going.current = false; setPlacing(false); }
  };

  const placeBehind = async () => {
    if (!file || going.current) return;
    going.current = true;
    try {
      const got = await placeForLetter(file, view, cp, { invert });
      const im = { src: got.src, ...(got.at || placeImage(got.width, got.height, view.hhea)) };
      apply(p => onGlyph(p, gid, x => addLayer(x, { kind: 'picture', ...im, opacity: 0.4 })), 'Placed pictures');
      toast.success(t('Picture placed. Move or resize it, then press Trace.'));
      onDone(gid, { traced: false, count: 1 });
    } catch (err) { toast.error(err?.message || String(err)); } finally { going.current = false; }
  };

  const cropNames = { nw: t('Top left corner of the cut'), n: t('Top edge of the cut'), ne: t('Top right corner of the cut'), e: t('Right edge of the cut'), se: t('Bottom right corner of the cut'), s: t('Bottom edge of the cut'), sw: t('Bottom left corner of the cut'), w: t('Left edge of the cut') };
  const cornerNames = [t('Top left corner of the paper'), t('Top right corner of the paper'), t('Bottom right corner of the paper'), t('Bottom left corner of the paper')];
  const title = picture ? t('Trace the picture of {n}', { n: sign }) : t('A picture of {n}', { n: sign });
  const status = error ? error : !source ? '' : busy ? t('Working…') : nothing ? t('Nothing dark enough to trace.') : fresh ? (fresh.strokes ? t('{s}, {n}', { s: plural(fresh.strokes.length, 'pen stroke'), n: plural(count, 'point') }) : t('{c}, {n}', { c: plural(fresh.contours.length, 'contour'), n: plural(count, 'point') })) : '';

  const footer = (
    <>
      <span data-trace-status className={cn('w-full sm:w-auto sm:flex-1 empty:hidden sm:empty:block text-xs tabular-nums', error || nothing ? 'text-amber-700 dark:text-amber-400' : 'text-gray-500 dark:text-gray-400')}>{status}</span>
      <BigButton variant="secondary" onClick={onClose}>{t('Cancel')}</BigButton>
      <BigButton onClick={commit} disabled={!fresh || busy || placing || !!pull || !count || (into === 'hand' && !!closed)}><ScanLine size={15} /> {t('Trace')}</BigButton>
    </>
  );

  if (!g) return null;
  return (
    <TraceShell name="letter" title={title} closeLabel={t('Close')} onClose={onClose} onEnter={commit} footer={footer}>
      {!source ? (
        <div className="flex-1 min-h-0 overflow-y-auto p-4" onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); take(e.dataTransfer.files); }}>
          <button type="button" onClick={() => fileRef.current?.click()} className={cn('w-full rounded-xl border-2 border-dashed py-14 px-6 flex flex-col items-center gap-2 text-center', over ? 'border-brand-500 bg-brand-50 dark:bg-brand-950/40' : 'border-gray-300 dark:border-gray-700 hover:border-brand-400')}>
            <ImagePlus size={30} className="text-brand-600" />
            <span className="text-sm font-medium text-gray-900 dark:text-white">{t('Choose a photo of {n}, or drop it here', { n: sign })}</span>
            <span className="text-xs text-gray-500 dark:text-gray-400 max-w-md">{fingerOnly() ? withoutKeys(t('One letter, dark on light, as large as the picture allows. A picture that was copied can be pasted (Ctrl+V).')) : keyText(t('One letter, dark on light, as large as the picture allows. A picture that was copied can be pasted (Ctrl+V).'))}</span>
          </button>
        </div>
      ) : (
        <div className="flex-1 min-h-0 flex flex-col md:flex-row">
          <div className={cn('relative md:h-auto', two && fresh && !pull ? 'h-[52dvh] flex flex-col' : 'h-[36dvh]', 'md:min-h-[min(36rem,62dvh)] md:flex-1 min-w-0 shrink-0 md:shrink bg-gray-100 dark:bg-gray-950 border-b md:border-b-0 md:border-r border-gray-100 dark:border-gray-800')}>
            <div className={two && fresh && !pull ? 'relative flex-1 min-h-0 border-b border-gray-300 dark:border-gray-700' : 'contents'}>
            {pull && image ? (
              <PictureStage pic={image} label={t('The picture as it came, with the four corners to put on the paper')}>
                {s => <CornerHandles w={image.width} h={image.height} s={s} corners={pull} onChange={setPull} names={cornerNames} />}
              </PictureStage>
            ) : prep ? (
              <PictureStage pic={{ data: prep.grey, width: prep.width, height: prep.height }} label={t('The picture, with the outline it will make')}>
                {(s) => {
                  const box = fresh ? fresh.box : cropPixels(crop, prep.width, prep.height); const u = 1 / s;
                  return (
                    <>
                      {fresh && (
                        <g data-trace-preview transform={`translate(${box.x0} ${box.y1}) scale(1 -1)`} className="pointer-events-none">
                          {fresh.contours && <path d={contoursToPath(fresh.contours, 1)} fillRule="nonzero" className="fill-brand-500/30 stroke-brand-600 dark:stroke-brand-400" strokeWidth={1.6 * u} />}
                          {fresh.contours && count <= 400 && fresh.contours.flatMap((c, ci) => c.filter(p => p.on !== false).map((p, pi) => <rect key={`${ci}-${pi}`} x={p.x - 2 * u} y={p.y - 2 * u} width={4 * u} height={4 * u} className="fill-white stroke-brand-700" strokeWidth={u} />))}
                          {fresh.strokes && fresh.strokes.map((st, i) => {
                            const pts = linePoints(st); const ws = st.pts.map(p => p.w).sort((a, b) => a - b); const w = ws[ws.length >> 1] || 2;
                            return <g key={i}><polyline points={pts} fill="none" strokeLinecap="round" strokeLinejoin="round" className="stroke-brand-500/35" strokeWidth={w} /><polyline points={pts} fill="none" strokeLinecap="round" strokeLinejoin="round" className="stroke-brand-700 dark:stroke-brand-300" strokeWidth={2 * u} /></g>;
                          })}
                        </g>
                      )}
                      <CropHandles w={prep.width} h={prep.height} s={s} crop={crop} onChange={setCrop} names={cropNames} />
                    </>
                  );
                }}
              </PictureStage>
            ) : (
              <div className="absolute inset-0 flex items-center justify-center text-xs text-gray-500 dark:text-gray-400">{error || t('Reading the picture…')}</div>
            )}
            </div>
            {two && fresh && !pull && (
              <div className="relative flex-1 min-h-0" data-trace-after>
                <PictureStage pic={blank} label={t('What it will be: the letter as it is traced')}>
                  {() => <g transform={`translate(${fresh.box.x0} ${fresh.box.y1}) scale(1 -1)`} className="pointer-events-none">{fresh.contours ? <path d={contoursToPath(fresh.contours, 1)} fillRule="nonzero" className="fill-gray-900" /> : fresh.strokes.map((st, i) => { const ws = st.pts.map(p => p.w).sort((a, b) => a - b); return <polyline key={i} points={linePoints(st)} fill="none" strokeLinecap="round" strokeLinejoin="round" className="stroke-gray-900" strokeWidth={ws[ws.length >> 1] || 2} />; })}</g>}
                </PictureStage>
                <span className="absolute bottom-1.5 left-2 px-1.5 rounded bg-white/90 dark:bg-gray-900/90 text-[11px] text-gray-700 dark:text-gray-200">{t('After')}</span>
              </div>
            )}
            {(preparing || tracing) && prep && <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-white/90 dark:bg-gray-900/90 text-[11px] text-brand-700 dark:text-brand-300 shadow-sm">{t('Working…')}</span>}
          </div>

          <div className="md:w-[21.5rem] shrink-0 flex-1 md:flex-none min-h-0 overflow-y-auto custom-scrollbar p-3 space-y-4">
            {prep && !pull && <button type="button" aria-pressed={two} onClick={() => setTwo(v => !v)} className="w-full h-8 [@media(pointer:coarse)]:h-10 max-md:h-10 px-2.5 rounded-lg border border-gray-300 dark:border-gray-700 text-xs font-medium text-gray-700 dark:text-gray-200">{two ? t('One picture') : t('Before and after, below each other')}</button>}
            {quality?.reason && <Note>{t('This picture may trace badly.')} {t(quality.reason)}{quality.problems.length > 1 ? ` ${quality.problems.slice(1).map(q => t(q.text)).join(' ')}` : ''}</Note>}
            <Step n={1} title={t('Straighten')} hint={found ? t('The writing was found turned by {d}° and was set level.', { d: Math.abs(found).toFixed(1) }) : t('Turn the picture until the writing lies level, and pull the dotted frame in to the letter.')}>
              {pull ? (
                <div className="space-y-2">
                  <Note tone="plain">{t('Put the four rings on the four corners of the paper. What lies between them is pulled square.')}</Note>
                  <div className="flex gap-2">
                    <BigButton size="sm" onClick={() => { setCorners(pull); setPull(null); byHand.current = true; setTurn(0); setCrop(WHOLE); }} disabled={!cornersFit(pull)}>{t('Use these corners')}</BigButton>
                    <BigButton size="sm" variant="secondary" onClick={() => setPull(null)}>{t('Back')}</BigButton>
                  </div>
                </div>
              ) : (
                <>
                  <Slide label={t('Turn')} value={turn} min={-20} max={20} step={0.1} onChange={(v) => { byHand.current = true; setTurn(v); }} show={`${turn > 0 ? '+' : ''}${turn.toFixed(1)}°`} disabled={!ready}
                    after={<button type="button" onClick={() => { byHand.current = false; setTurn(found); }} disabled={turn === found} title={t('Back to the turn that was found')} aria-label={t('Reset the turn')} className="w-10 h-10 shrink-0 flex items-center justify-center rounded-lg text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 disabled:opacity-30"><RotateCcw size={15} /></button>} />
                  <div className="flex flex-wrap gap-2">
                    <BigButton size="sm" variant="secondary" onClick={() => setPull(corners || cornersOf(image.width, image.height))} disabled={!image}>{corners ? t('Move the corners') : t('Pull the corners square')}</BigButton>
                    {corners && <BigButton size="sm" variant="secondary" onClick={() => { setCorners(null); setCrop(WHOLE); byHand.current = false; setTurn(found); }}>{t('Corners as they were')}</BigButton>}
                    {!isWhole(crop) && <BigButton size="sm" variant="secondary" onClick={() => setCrop(WHOLE)}>{t('Whole picture')}</BigButton>}
                  </div>
                </>
              )}
            </Step>

            <Step n={2} title={t('Ink')} hint={t('The coloured shape over the photo is the outline it will make.')}>
              <Tick checked={auto} onChange={(v) => { setAuto(v); if (!v && fresh) setLevel(sliderLevel(fresh.level, fresh.weight)); }}>{t('Find the ink automatically')}</Tick>
              <Slide label={t('Ink and paper')} value={auto && fresh ? sliderLevel(fresh.level, fresh.weight) : level} min={5} max={250} onChange={(v) => { setAuto(false); setLevel(v); }} />
              <Slide label={t('Ink weight')} value={weight} min={-60} max={60} onChange={setWeight} show={weight > 0 ? `+${weight}` : weight} />
              {mode === 'outline' && <Slide label={t('Smoothing')} value={smooth} min={0} max={6} onChange={setSmooth} disabled={sharp} />}
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-1 gap-x-3">
                <Tick checked={clean && !edge} onChange={setClean} disabled={edge}>{t('Leave specks out')}</Tick>
                <Tick checked={invert} onChange={setInvert}>{t('Light letters on a dark ground')}</Tick>
                {mode === 'outline' && <Tick checked={sharp} onChange={setSharp}>{t('Keep every corner (pixel art)')}</Tick>}
              </div>
            </Step>

            <Step n={3} title={t('Trace as')}>
              <Choice label={t('Trace as')} value={mode} onChange={setMode} options={[
                { value: 'outline', label: t('Outline'), hint: t('The edge of the ink') },
                { value: 'centre', label: t('Pen strokes'), hint: t('The lines the pen went: they stay live under the brush') },
              ]} />
              <p className="pt-2 text-[11px] font-medium text-gray-500 dark:text-gray-400">{t('Put it')}</p>
              <Choice label={t('Put it')} value={into} onChange={setInto} options={[
                { value: 'hand', label: layer ? t('In “{n}”', { n: layer.name }) : t('In the drawing'), hint: closed ? t(closed) : t('The layer in hand'), disabled: !!closed },
                { value: 'new', label: t('In a new layer'), hint: t('Called “Traced”') },
                ...(drawn && !picture ? [{ value: 'replace', label: t('In place of the drawing'), hint: t('What is drawn goes (you can undo)') }] : []),
              ]} />
              {!picture && <Tick checked={keep} onChange={setKeep}>{t('Keep the picture behind the letter')}</Tick>}
              {!picture && (
                <div className="pt-1 flex flex-wrap gap-2">
                  <BigButton size="sm" variant="secondary" onClick={() => fileRef.current?.click()}><ImagePlus size={14} /> {t('Another picture')}</BigButton>
                  <BigButton size="sm" variant="secondary" onClick={placeBehind} disabled={!image} title={t('Put the picture behind the letter without tracing it, to draw over it')}>{t('Only place it behind')}</BigButton>
                </div>
              )}
            </Step>
          </div>
        </div>
      )}
      <input ref={fileRef} type="file" accept={`image/*,${PDF_ACCEPT}`} className="hidden" onChange={(e) => { const f = [...(e.target.files || [])]; e.target.value = ''; take(f); }} />
    </TraceShell>
  );
};

export default TraceDialog;
