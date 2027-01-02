// Trace a sheet of letters. A scan or photo of many written letters; the writer says which letters are on it
// (typed, pasted or from a quick text), the engine finds the shapes and proposes a letter for each, and a review
// screen shows the straightened sheet with a box round every letter before anything goes into the font: retype a
// box, join two, cut one, leave one out, move a row's baseline. Then all are placed in one step. The reading is
// done off the page (traceClient.js); columns read downwards still go the older way (imageTrace.js).

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ImagePlus, Scissors, EyeOff, Eye, Undo2, ChevronLeft, ChevronRight, Camera } from 'lucide-react';
import toast from 'react-hot-toast';
import { Segmented } from '../components/UIComponents';
import { cn, plural } from '../utils/utils';
import { useT } from '../fontlab/i18n';
import { runTrace, stopTrace } from '../fontlab/traceClient';
import { traceSheetBox } from '../fontlab/engine/imageTrace';
import { putGlyph } from '../fontlab/engine/edits';
import { keepLocked } from '../fontlab/engine/lockedLayers';
import { pageScale } from '../fontlab/engine/pictureFit';
import { SCRIPT_BY_ID, mainScriptOf } from '../fontlab/engine/scripts';
import { TAKES, putTake, putTraced, sidesFor } from './tracedGlyph';
import { pixelsOf } from './imageLayer';
import { PDF_ACCEPT, isPdf, pdfPicture } from './pdfFile';
import { useEscape } from './toolHelpers';
import { fieldCls } from './styles';
import { keyText } from './commands';
import SheetWall from './SheetWall';
import { cornersFit, cornersOf, fingerOnly, newestWins, sheetLabel, sliderLevel } from './traceFlow';
import { dragOn } from './traceCanvas';
import { TraceShell, BigButton, Slide, Tick, Step, Note, Working, PictureStage, CornerHandles } from './traceUi';
import { withColumnOps, columnCut, sheetVerdict, boxKey, wholeOf, sheetText, sheetPresets, NO_EDITS, reviewOf, countLine, retypeItem, leaveOutItem, mergeItems, splitItem, putBackItem, isChanged, moveBase, keepEdits, sheetScale, partJobs, lettersToPlace, placedSay, columnSheet, typedLetter } from './traceReview';

const MAX_SIDE = 2000;
let lastText = ''; // what was typed for the sheet before this one, while the app is open
const roundContours = (contours) => contours.map(c => c.map(p => ({ ...p, x: Math.round(p.x), y: Math.round(p.y) })));
const coarse = () => typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches;

const FONTS = /\.(ttf|otf|ttc|woff2?)$/i;
/** Why a file is no picture that can be read here, in words; null when it is one. */
const notPicture = (file) => {
  if (!file) return 'That is not a picture.';
  if (/^image\//.test(file.type || '') || /\.(png|jpe?g|webp|gif|bmp|avif|svg)$/i.test(file.name || '')) return null;
  if (/\.pdf$/i.test(file.name || '')) return 'A PDF cannot be read here. Take a picture of the page (a screenshot does), or export it as a PNG.';
  if (FONTS.test(file.name || '')) return '“{n}” is a font, not a picture of letters. Open it from the Studio’s first page.';
  return '“{n}” is not a picture. PNG, JPG, WebP or SVG will do.';
};

/** The box one letter is typed in. What an input method is still putting together (shui for 水) stays as it is until it is done: only then is it a letter. */
const LetterField = ({ value, onLetter, onEnter, ...rest }) => {
  const [half, setHalf] = useState(null); const to = useRef(null); const done = (v, put = onLetter) => { setHalf(null); put(v); }; // (it goes to the box it was begun for)
  return <input {...rest} value={half ?? value} onChange={(e) => { if (e.nativeEvent.isComposing) setHalf(e.target.value); else done(e.target.value); }} onCompositionStart={() => { to.current = onLetter; }} onCompositionEnd={(e) => done(e.currentTarget.value, to.current || onLetter)}
    onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); e.stopPropagation(); onEnter(); } }} />;
};

/** `onLineUp`: opens the page where the letters placed are lined up beside each other. */
const TraceSheetDialog = ({ project, apply, onClose, onLineUp = null, onOpenGlyph = null }) => {
  const t = useT();
  const [image, setImage] = useState(null); // the picture as it came
  const [reading, setReading] = useState(false);
  const [text, setText] = useState('');
  const [direction, setDirection] = useState(() => (SCRIPT_BY_ID[mainScriptOf(project)]?.dir === 'rtl' ? 'rtl' : 'ltr'));
  const [square, setSquare] = useState(false);
  const [straight, setStraight] = useState(true);
  const [auto, setAuto] = useState(true);
  const [level, setLevel] = useState(128);
  const [weight, setWeight] = useState(0);
  const [invert, setInvert] = useState(false);
  const [rules, setRules] = useState(true);
  const [upp, setUpp] = useState('');
  const [corners, setCorners] = useState(null); const [pull, setPull] = useState(null); // the paper's corners in the picture as it came: used, and while they are put
  const [colOps, setColOps] = useState([]); // joins and cuts made by hand in columns and squares
  const [again, setAgain] = useState('new'); const [takes, setTakes] = useState(true); // letters drawn already, and letters that stand on the sheet again
  const [side, setSide] = useState(false); // the picture as it came, in place of the read one
  const [prep, setPrep] = useState(null);
  const [sheet, setSheet] = useState(null); // the engine's answer for `prep` and the text
  const [edits, setEdits] = useState(NO_EDITS);
  const [stage, setStage] = useState('setup'); // 'setup' | 'review'
  const [sel, setSel] = useState(null); // the key of the box in hand
  const [carry, setCarry] = useState(null); // a box being dragged onto another: { key, dx, dy }
  const [preparing, setPreparing] = useState(false); const [finding, setFinding] = useState(false);
  const [work, setWork] = useState(null); // placing: { text, done, total }
  const [error, setError] = useState(null);
  const [over, setOver] = useState(false);
  const zone = useRef(null); const camRef = useRef(null); const [aim, setAim] = useState(null); // the place a picture is dropped on, or chosen for: what is written on it
  const fileRef = useRef(null); const letterRef = useRef(null); const stopped = useRef(false);

  const vertical = direction === 'ttb' || direction === 'ttb-ltr'; const columns = vertical || square;
  const whole = useMemo(() => wholeOf(project), [project]);
  const typed = useMemo(() => sheetText(text, whole), [text, whole]);
  const presets = useMemo(() => sheetPresets(project), [project]);
  const listKey = typed.list.join('\u0001');

  const queues = useRef(null); const cutFor = useRef(null); // { prep, direction, cut }: the boxes of a sheet in columns or squares
  useEffect(() => {
    const q = { prep: newestWins({ delay: 90 }), letters: newestWins({ delay: 120 }) }; queues.current = q;
    return () => { q.prep.stop(); q.letters.stop(); stopTrace(); };
  }, []);

  /** `said`: the letters that are on it, where the place it was dropped on says so. Of two pictures given one after the other the last one counts, however long the first takes. */
  const asked = useRef(0);
  const load = async (given, said = null) => {
    const mine = ++asked.current; const late = () => mine !== asked.current;
    let file = given; if (isPdf(given)) { setReading(true); try { file = await pdfPicture(given); } catch (err) { if (late()) return; setReading(false); toast.error(t(err.message), { duration: 7000 }); return; } if (late()) return; setReading(false); }
    const why = notPicture(file); if (why) { toast.error(t(why, { n: file?.name || '' }), { duration: 6000 }); return; }
    if (said !== null) setText(said);
    setReading(true); setError(null);
    try { const data = await pixelsOf(file, MAX_SIDE); if (late()) return; setPrep(null); setSheet(null); setEdits(NO_EDITS); setColOps([]); setCorners(null); setPull(null); setSel(null); setStage('setup'); setImage(data); } catch (err) { if (late()) return; console.error(err); toast.error(t('Could not read the picture.')); }
    setReading(false);
  };
  const loadRef = useRef(load); useEffect(() => { loadRef.current = load; });
  useEffect(() => {
    const onPaste = (e) => { const item = [...(e.clipboardData?.items || [])].find(i => i.type.startsWith('image/')); if (item) { e.preventDefault(); loadRef.current(item.getAsFile()); } };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, []);

  // the picture made ready: straightened, the light made even, ink told from paper
  useEffect(() => {
    if (!image) return;
    setPreparing(true);
    queues.current.prep.ask(
      () => runTrace('prepare', { image, options: { invert, corners, straighten: straight ? 'auto' : false, level: auto ? 'auto' : level, weight, rules } }),
      (out, err) => { setPreparing(false); if (err) setError(err.message || String(err)); else { setError(null); setPrep({ ...out, weight }); } },
    );
  }, [image, invert, corners, straight, auto, level, weight, rules]);

  // the shapes on it, each with the letter proposed for it
  const outKey = columns ? `${edits.out.join('|')} ${JSON.stringify(colOps)}` : '';
  useEffect(() => {
    if (!prep) return;
    if (columns) { // the older way of cutting: the picture is cut once for a direction; the letters and what was done by hand are laid over that
      const lay = (cut) => { const seg = withColumnOps(cut, colOps, direction === 'rtl'); setSheet({ ...columnSheet(seg, typed.letters, edits.out), seg, prep, key: listKey }); }; const had = cutFor.current;
      if (had?.prep === prep && had.direction === direction) { queues.current.letters.drop(); setFinding(false); lay(had.cut); return; }
      setFinding(true);
      queues.current.letters.ask(
        () => runTrace('columns', { mask: prep.mask, width: prep.width, height: prep.height, direction }),
        (cut, err) => { setFinding(false); if (err) { setError(err.message || String(err)); return; } setError(null); cutFor.current = { prep, direction, cut }; lay(cut); },
      );
      return;
    }
    setFinding(true);
    queues.current.letters.ask(
      () => runTrace('letters', { prep: { mask: prep.mask, width: prep.width, height: prep.height, level: prep.level }, text: typed.list, rtl: direction === 'rtl', trace: false, cuts: true }),
      (out, err) => { setFinding(false); if (err) { setError(err.message || String(err)); return; } setError(null); setSheet({ ...out, prep, key: listKey }); setEdits(e => keepEdits(e, out)); },
    );
  }, [prep, listKey, direction, columns, outKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const busy = preparing || finding;
  const current = sheet && sheet.prep === prep && sheet.key === listKey && !!sheet.columns === columns ? sheet : null;
  const review = useMemo(() => (current ? reviewOf(current, edits) : null), [current, edits]);
  const line = review ? countLine(review) : null;
  const inHand = review && sel ? review.items.find(it => it.key === sel) || null : null;
  const drawn = useMemo(() => new Set(project.glyphs.filter(g => !g.removed && (g.contours?.length || g.components?.length)).flatMap(g => g.unicodes)), [project]);
  const toPlace = review ? review.items.filter(it => it.letter && !it.out && !it.twice) : []; const others = review ? review.items.filter(it => it.letter && !it.out && it.twice).length : 0;
  const verdict = current && review && !busy ? sheetVerdict(review, current) : null;
  const replacing = toPlace.filter(it => drawn.has(it.letter.codePointAt(0))).length;
  const reviewing = stage === 'review' && !!review;
  const leave = () => { if (work) return; if (pull) setPull(null); else if (reviewing) { setStage('setup'); setSel(null); } else onClose(); };
  useEscape(leave);

  const change = (fn) => setEdits(e => fn(e));
  const pick = (key) => { setSel(key); if (key && !coarse()) setTimeout(() => letterRef.current?.select(), 0); };
  const step = (by) => { if (!review?.items.length) return; const i = inHand ? inHand.index : -1; const n = review.items.length; pick(review.items[((i + by) % n + n) % n].key); };
  const retype = (it, value) => change(e => retypeItem(e, review, it.index, typedLetter(value, whole)));
  const merge = (from, onto) => {
    if (current.columns) { if (from.row === onto.row) { setColOps(l => [...l, { join: [from, onto].map(it => boxKey(current.boxes[it.atoms[0].box])) }]); setSel(null); } else toast(t('These two are in different rows.'), { id: 'sheet-cut' }); return; } const next = mergeItems(edits, review, from.index, onto.index); setEdits(next); const made = reviewOf(current, next).items.find(it => it.atoms.some(a => onto.atoms.some(b => b.key === a.key))); setSel(made?.key || null); };
  const split = (it) => {
    if (current.columns) { const b = current.boxes[it.atoms[0].box]; const axis = vertical ? 'y' : 'x'; const at = columnCut(current.seg, b.source, axis, prep.mask, prep.width); if (at === null) toast(t('This box is too narrow to cut.'), { id: 'sheet-cut' }); else { setColOps(l => [...l, { cut: boxKey(b), axis, at }]); setSel(null); } return; } const next = splitItem(edits, current, review, it.index); if (next === edits) { toast(t('This box is too narrow to cut.'), { id: 'sheet-cut' }); return; } setEdits(next); const made = reviewOf(current, next).items[it.index]; setSel(made?.key || null); };
  const putBack = (it) => { const next = putBackItem(edits, review, it.index); setEdits(next); setSel(null); };

  const toReview = () => {
    if (!image) { fileRef.current?.click(); return; }
    if (!typed.letters.length) { toast(t('Type the letters that are on the sheet first.'), { id: 'sheet-text' }); return; }
    if (!review || busy || pull) return;
    lastText = text; setStage('review'); setSel(null);
  };

  const place = async () => {
    if (!review || work || busy) return;
    if (!toPlace.length) { toast(t('No box has a letter yet.'), { id: 'sheet-text' }); return; }
    stopped.current = false;
    const asc = project.hhea?.ascender ?? Math.round(project.upm * 0.8); const desc = project.hhea?.descender ?? -Math.round(project.upm * 0.2);
    const fixed = Number(upp) > 0 ? Number(upp) : 0;
    let letters = []; let skipped = [];
    try {
      if (columns) {
        // the older way: each box traced here, a few at a time so the page goes on answering
        const seg = current.seg; const sizes = seg.lines.map(l => (vertical ? l.right - l.left : l.bottom - l.top)).sort((a, b) => a - b);
        const known = vertical ? null : pageScale(project, toPlace.map(it => ({ cp: it.letter.codePointAt(0), box: it, baseline: it.base })));
        const scale = fixed || known || (vertical ? project.upm : asc - desc) / (sizes[sizes.length >> 1] || 1);
        for (let i = 0; i < toPlace.length; i++) {
          if (stopped.current) throw new Error('stopped');
          const it = toPlace[i]; const box = current.boxes[it.atoms[0].box]; const cp = it.letter.codePointAt(0);
          const r = traceSheetBox(prep.mask, prep.width, prep.height, box.source, box.line.vertical ? box.line : { ...box.line, baseline: it.base }, { unitsPerPixel: scale, sidebearing: sidesFor(project, cp).lsb, advance: project.upm, middle: (asc + desc) / 2, labels: seg.labels });
          if (r.contours.length) letters.push({ letter: it.letter, cp, contours: roundContours(r.contours), vertical: !!box.line.vertical, advance: r.advance }); else skipped.push({ letter: it.letter, why: 'empty' });
          setWork({ text: t('Tracing {a} of {b}', { a: i + 1, b: toPlace.length }), done: i + 1, total: toPlace.length });
          await new Promise((go) => { setTimeout(go, 0); });
        }
        review.items.forEach((it) => { if (it.out) skipped.push({ letter: null, why: 'left out' }); else if (!it.letter) skipped.push({ letter: null, why: 'no letter' }); else if (it.twice) skipped.push({ letter: it.letter, why: 'twice' }); });
      } else {
        const scale = fixed || sheetScale(project, review); const total = current.boxes.length;
        setWork({ text: t('Tracing the letters…'), done: 0, total });
        const traced = await runTrace('letters', { prep: { mask: prep.mask, grey: prep.grey, width: prep.width, height: prep.height, level: prep.level }, text: typed.list, rtl: direction === 'rtl', trace: 'outline', smooth: 1, unitsPerPixel: scale, cuts: true },
          { onProgress: (p) => { if (p.step === 'trace' && (p.done === p.total || p.done % 4 === 0)) setWork({ text: t('Tracing {a} of {b}', { a: p.done, b: p.total }), done: p.done, total: p.total }); } });
        const parts = new Map();
        for (const job of partJobs(review, traced, prep, { takes })) { const out = await runTrace('outline', job.args); parts.set(job.key, out.contours); }
        ({ letters, skipped } = lettersToPlace(review, traced, parts, { takes }));
      }
    } catch (err) {
      setWork(null);
      if (!stopped.current) { console.error(err); toast.error(err?.message || String(err)); }
      return;
    }
    if (stopped.current) { setWork(null); return; }
    if (!letters.length) { setWork(null); toast(t('Nothing in these boxes could be traced.')); return; }
    const one = (p0, l) => {
      let p = p0; let gid = p.glyphs.findIndex(g => !g.removed && g.unicodes?.includes(l.cp)); const added = gid < 0;
      if (added) ({ project: p, gid } = putGlyph(p, { unicodes: [l.cp] }));
      const put = (q, i) => putTraced(q, i, l.contours, l.vertical !== undefined ? { cp: l.cp, added, vertical: l.vertical, advance: l.advance } : { cp: l.cp, added, sides: { lsb: l.lsb, rsb: l.rsb, touch: l.touch } });
      // (a letter that is on the sheet again becomes a version of the one placed)
      return putTake(p, gid, put, l.take ? 'old' : again, { name: l.take ? 'Another from the sheet' : 'From the sheet' }).project;
    };
    // the font with the letters in it is made a few letters at a time; then one step puts it there
    let made = project;
    for (let i = 0; i < letters.length; i++) { made = one(made, letters[i]); if (i % 3 === 2) { await new Promise((go) => { setTimeout(go, 0); }); if (stopped.current) { setWork(null); return; } } }
    const stay = new Set(keepLocked(project, made).kept.flatMap(k => project.glyphs[k.gid].unicodes)); const placed = letters.filter(l => !stay.has(l.cp)); // (letters with a locked layer keep their drawing: `apply` says so)
    const more = placed.filter(l => l.take).length; const n = placed.length - more;
    try { performance.mark('trace-sheet-placed'); } catch { /* an old browser */ }
    apply(p => (p === project ? made : letters.reduce(one, p)), sheetLabel(n));
    setWork(null); if (!placed.length) return;
    toast.success(t(placedSay(n, review, skipped, more)), { duration: 9000 });
    setWall([...new Set(placed.map(l => l.cp))]); // (what was made of the sheet is looked through before the window closes)
  };
  const [wall, setWall] = useState(null); const wallGids = useMemo(() => (wall || []).map(cp => project.glyphs.findIndex(g => !g.removed && g.unicodes?.includes(cp))).filter(i => i > 0), [wall, project]);
  const cancelWork = () => { stopped.current = true; stopTrace(); setWork(null); };

  const dirOptions = [
    { value: 'ltr', label: t('Left to right') }, { value: 'rtl', label: t('Right to left') },
    { value: 'ttb', label: t('Columns, from the right') }, { value: 'ttb-ltr', label: t('Columns, from the left') },
  ];
  const addPreset = (p) => setText(old => (old.trim() ? `${old.replace(/\s+$/, '')}\n${p.text}` : p.text));

  // --- the sheet, with a box round every letter -----------------------------------------------------------
  const boxKeyDown = (it) => (e) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); step(1); } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); step(-1); }
    else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); change(ed => leaveOutItem(ed, review, it.index)); }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); pick(it.key); letterRef.current?.focus(); }
    else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && e.key.trim()) { e.preventDefault(); retype(it, e.key); }
  };
  const boxDown = (it) => (e) => {
    const svg = e.currentTarget.ownerSVGElement; const r = svg.getBoundingClientRect(); const s = r.width / prep.width;
    const x0 = (e.clientX - r.left) / s; const y0 = (e.clientY - r.top) / s; const can = !it.out;
    dragOn(e, {
      s,
      onMove: (dx, dy) => { if (can) setCarry({ key: it.key, dx, dy }); },
      onEnd: (moved) => {
        const c = carryRef.current; setCarry(null);
        if (!moved || !can || !c) { pick(it.key); return; }
        const x = x0 + c.dx; const y = y0 + c.dy; const pad = 6 / s;
        const onto = review.items.filter(o => o.key !== it.key && !o.out && x >= o.x0 - pad && x <= o.x1 + pad && y >= o.y0 - pad && y <= o.y1 + pad).sort((p, q) => (p.x1 - p.x0) * (p.y1 - p.y0) - (q.x1 - q.x0) * (q.y1 - q.y0))[0];
        if (onto) merge(it, onto); else pick(it.key);
      },
    });
  };
  const carryRef = useRef(null); useEffect(() => { carryRef.current = carry; });
  const baseDown = (row) => (e) => { const from = edits.bases?.[row.index] || 0; const svg = e.currentTarget.ownerSVGElement; const s = svg.getBoundingClientRect().width / prep.width; dragOn(e, { s, onMove: (dx, dy) => change(ed => moveBase(ed, row.index, from + dy)) }); };
  const baseKey = (row) => (e) => { const d = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0; if (!d) return; e.preventDefault(); change(ed => moveBase(ed, row.index, (ed.bases?.[row.index] || 0) + d * (e.shiftKey ? 5 : 1))); };

  const tone = (it) => (work && !columns && it.atoms.some(a => a.box < work.done) ? 'done' : it.out ? 'out' : !it.letter ? 'none' : it.twice ? 'twice' : it.low ? 'low' : 'fine');
  const STROKE = { done: 'stroke-emerald-600', out: 'stroke-red-500', none: 'stroke-gray-400', twice: 'stroke-amber-500', low: 'stroke-amber-500', fine: 'stroke-brand-600 dark:stroke-brand-400' };
  const LABEL = { done: 'bg-emerald-700 text-white', out: 'bg-red-600 text-white', none: 'bg-[#5b6678] text-white', twice: 'bg-amber-500 text-gray-950', low: 'bg-amber-500 text-gray-950', fine: 'bg-brand-600 text-onpress' };

  const drawing = (s) => {
    if (!review) return null; const u = 1 / s; const first = inHand ? inHand.key : review.items[0]?.key;
    return (
      <>
        {review.rows.map((row) => {
          const y = (x) => row.base.a + row.base.b * x + row.moved;
          return (
            <g key={`row${row.index}`} data-row={row.index} role={reviewing ? 'slider' : undefined} tabIndex={reviewing ? 0 : undefined} aria-label={reviewing ? t('Baseline of row {n}', { n: row.index + 1 }) : undefined} aria-valuenow={reviewing ? Math.round(row.moved) : undefined}
              onPointerDown={reviewing ? baseDown(row) : undefined} onKeyDown={reviewing ? baseKey(row) : undefined} className={cn('outline-none group', reviewing ? 'cursor-ns-resize' : 'pointer-events-none')}>
              {reviewing && <line x1={row.x0} y1={y(row.x0)} x2={row.x1} y2={y(row.x1)} stroke="transparent" strokeWidth={22 * u} />}
              <line x1={row.x0 - 12 * u} y1={y(row.x0)} x2={row.x1 + 12 * u} y2={y(row.x1)} className="stroke-emerald-500 group-focus-visible:stroke-amber-500" strokeWidth={(row.moved ? 2.2 : 1.5) * u} strokeDasharray={`${6 * u} ${4 * u}`} />
              {reviewing && <rect x={row.x0 - 26 * u} y={y(row.x0) - 7 * u} width={14 * u} height={14 * u} rx={3 * u} className="fill-emerald-500 stroke-white" strokeWidth={1.5 * u} />}
            </g>
          );
        })}
        {review.items.map((it) => {
          const k = tone(it); const on = reviewing && sel === it.key; const moving = carry?.key === it.key; const w = it.x1 - it.x0; const h = it.y1 - it.y0; const pad = Math.max(0, (20 * u - Math.min(w, h)) / 2);
          return (
            <g key={it.key} data-box={it.index} data-letter={it.letter || ''} data-tone={k} role={reviewing ? 'button' : undefined} tabIndex={reviewing ? (it.key === first ? 0 : -1) : undefined} aria-pressed={reviewing ? on : undefined}
              aria-label={reviewing ? (it.out ? t('Box {n}: left out', { n: it.index + 1 }) : it.letter ? t('Box {n}: {l}', { n: it.index + 1, l: it.letter }) : t('Box {n}: no letter', { n: it.index + 1 })) : undefined}
              onPointerDown={reviewing ? boxDown(it) : undefined} onKeyDown={reviewing ? boxKeyDown(it) : undefined} onFocus={reviewing ? () => setSel(it.key) : undefined}
              className={cn('outline-none', reviewing ? 'cursor-pointer' : 'pointer-events-none')}>
              {it.out && <rect x={it.x0} y={it.y0} width={w} height={h} className="fill-white/70" />}{k === 'done' && <rect x={it.x0} y={it.y0} width={w} height={h} className="fill-emerald-500/20" />}
              <rect x={it.x0 - pad} y={it.y0 - pad} width={w + 2 * pad} height={h + 2 * pad} fill="transparent" />
              <rect x={it.x0 - 2 * u} y={it.y0 - 2 * u} width={w + 4 * u} height={h + 4 * u} rx={2 * u} className={cn(STROKE[k], on ? 'fill-brand-500/15' : 'fill-transparent')} strokeWidth={(on ? 3 : 1.6) * u} strokeDasharray={k === 'none' ? `${4 * u} ${3 * u}` : undefined} />
              {it.out && <path d={`M${it.x0} ${it.y0}L${it.x1} ${it.y1}M${it.x1} ${it.y0}L${it.x0} ${it.y1}`} className="stroke-red-500" strokeWidth={1.5 * u} />}
              {it.atoms.length === 1 && it.atoms[0].part > 0 && <line x1={it.atoms[0].from} y1={it.y0 - 6 * u} x2={it.atoms[0].from} y2={it.y1 + 6 * u} className="stroke-fuchsia-500" strokeWidth={2 * u} />}
              {moving && <rect x={it.x0 + carry.dx} y={it.y0 + carry.dy} width={w} height={h} rx={2 * u} className="fill-brand-500/25 stroke-brand-600" strokeWidth={2 * u} strokeDasharray={`${4 * u} ${3 * u}`} />}
            </g>
          );
        })}
      </>
    );
  };
  const labels = (s) => (review ? review.items.map((it) => {
    const k = tone(it); if (!reviewing && k === 'none' && !typed.letters.length) return null;
    return <span key={it.key} aria-hidden="true" className={cn('absolute pointer-events-none px-1 min-w-[1.1rem] h-[1.15rem] rounded-t text-xs leading-[1.15rem] text-center font-medium whitespace-nowrap', LABEL[k], reviewing && sel === it.key && 'ring-2 ring-white')} style={{ left: Math.max(0, Math.round(it.x0 * s - 2)), top: Math.round(it.y0 * s - 2) - 18 }}>{it.out ? '×' : it.letter || '?'}</span>;
  }) : null);

  const quality = prep?.quality || null;
  const found = current ? current.boxes.length : 0;
  const footer = work ? <Working text={work.text} done={work.done} total={work.total} onCancel={cancelWork} cancelLabel={t('Cancel')} /> : reviewing ? (
    <>
      <span className="w-full sm:w-auto sm:flex-1 empty:hidden sm:empty:block text-xs text-gray-500 dark:text-gray-400">{replacing > 0 && again === 'replace' ? t(replacing === 1 ? '1 letter is drawn already: its drawing will be replaced (you can undo).' : '{n} letters are drawn already: their drawings will be replaced (you can undo).', { n: replacing }) : ''}</span>
      <BigButton variant="secondary" onClick={leave}><ChevronLeft size={15} /> {t('Back')}</BigButton>
      <BigButton onClick={place} disabled={!toPlace.length || busy} data-place>{t('Place {n}', { n: plural(toPlace.length, 'letter') })}</BigButton>
    </>
  ) : (
    <>
      <span data-trace-status className="w-full sm:w-auto sm:flex-1 empty:hidden sm:empty:block text-xs text-gray-500 dark:text-gray-400">{error || (image && !current ? t('Reading the sheet…') : current ? t('{b} found on the sheet; {c} typed.', { b: plural(found, 'shape'), c: plural(typed.letters.length, 'letter') }) : '')}</span>
      <BigButton variant="secondary" onClick={onClose}>{t('Cancel')}</BigButton>
      <BigButton onClick={toReview} disabled={!!image && (!review || busy || !!pull || !typed.letters.length)}>{image ? t('Check the letters') : t('Pick a picture')} {image && <ChevronRight size={15} />}</BigButton>
    </>
  );

  if (wall && wallGids.length) return <SheetWall project={project} apply={apply} gids={wallGids} onOpen={onOpenGlyph} onLineUp={onLineUp} onClose={onClose} />;
  return (
    <TraceShell name="sheet" title={reviewing ? t('Check the letters') : t('Trace a sheet of letters')} closeLabel={t('Close')} onClose={() => { if (!work) onClose(); }} onEnter={reviewing ? place : toReview} footer={footer}>
      <div className="flex-1 min-h-0 flex flex-col md:flex-row">
        <div className={cn('relative md:h-auto md:min-h-[min(36rem,62dvh)] md:flex-1 min-w-0 shrink-0 md:shrink bg-gray-100 dark:bg-gray-950 border-b md:border-b-0 md:border-r border-gray-100 dark:border-gray-800', reviewing ? 'h-[46dvh]' : 'h-[30dvh]')}
          onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); load(e.dataTransfer.files?.[0]); }}>
          {pull && image ? (
            <PictureStage pic={image} label={t('The picture as it came, with the four corners to put on the paper')}>{s => <CornerHandles w={image.width} h={image.height} s={s} corners={pull} onChange={setPull} names={[t('Top left corner of the paper'), t('Top right corner of the paper'), t('Bottom right corner of the paper'), t('Bottom left corner of the paper')]} />}</PictureStage>
          ) : prep && side && image ? (
            <PictureStage pic={image} label={t('The picture as it came')} pad={24}>{() => null}</PictureStage>
          ) : prep ? (
            <PictureStage pic={{ data: prep.grey, width: prep.width, height: prep.height }} label={t('The sheet, with a box round each letter')} pad={24} html={labels}>{drawing}</PictureStage>
          ) : (
            <button type="button" onClick={() => fileRef.current?.click()} className={cn('absolute inset-3 rounded-xl border-2 border-dashed flex flex-col items-center justify-center gap-2 px-6 text-center', over ? 'border-brand-500 bg-brand-50 dark:bg-brand-950/40' : 'border-gray-300 dark:border-gray-700 hover:border-brand-400')}>
              <ImagePlus size={28} className="text-brand-600" />
              <span className="text-sm font-medium text-gray-900 dark:text-white">{reading || image ? t('Reading the picture…') : t('Choose a scan or photo of the sheet')}</span>
              {!reading && !image && <span className="text-xs text-gray-500 dark:text-gray-400 max-w-sm">{fingerOnly() ? t('Letters written in rows, dark on light. Pick a picture, or take a photo of the sheet.') : keyText(t('Letters written in rows, dark on light. Drop the picture here, paste it (Ctrl+V), or pick a file.'))}</span>}
            </button>
          )}
          {busy && prep && <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-white/90 dark:bg-gray-900/90 text-[11px] text-brand-700 dark:text-brand-300 shadow-sm">{t('Working…')}</span>}
        </div>

        <div className="md:w-[22rem] shrink-0 flex-1 md:flex-none min-h-0 overflow-y-auto custom-scrollbar p-3 space-y-4">
          {reviewing ? (
            <>
              <p data-count-line role="status" className={cn('text-sm font-medium', line.ok ? 'text-gray-900 dark:text-white' : 'text-amber-700 dark:text-amber-400')}>{t(line.text)}</p>
              <div className="rounded-lg border border-gray-200 dark:border-gray-700 p-2.5 space-y-2" data-box-editor>
                {inHand ? (
                  <>
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-gray-600 dark:text-gray-300 shrink-0">{t('Box {n}', { n: inHand.index + 1 })}</span>
                      <LetterField ref={letterRef} data-own-enter value={inHand.out ? '' : inHand.letter || ''} disabled={inHand.out} onLetter={v => retype(inHand, v)} onEnter={() => step(1)}
                        aria-label={t('The letter in box {n}', { n: inHand.index + 1 })} placeholder="?" className={cn(fieldCls, 'w-16 h-10 text-lg text-center')} />
                      <span className="flex-1 min-w-0 text-[11px] leading-snug text-gray-500 dark:text-gray-400">{inHand.out ? t('Left out: it goes into no glyph.') : inHand.twice ? t(takes && !current.columns ? 'This letter is on the sheet already: this one is kept as a version of it.' : 'This letter is on the sheet already: the first one is used.') : inHand.typed ? t('Typed by you.') : inHand.merged ? t('Joined by you.') : inHand.split ? t('Cut by you.') : !inHand.letter ? t('No letter yet: type one, or leave it out.') : inHand.low ? t('Not sure: please check.') : t('Type another letter to change it.')}</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <BigButton size="sm" variant="secondary" onClick={() => split(inHand)} disabled={inHand.out || inHand.atoms.length !== 1} title={t('This box holds two letters: cut it where it has the least ink')}><Scissors size={14} /> {t('Split')}</BigButton>
                      <BigButton size="sm" variant="secondary" onClick={() => change(ed => leaveOutItem(ed, review, inHand.index))} disabled={inHand.atoms[0].note === 'left out'}>{inHand.out ? <><Eye size={14} /> {t('Take it in')}</> : <><EyeOff size={14} /> {t('Leave out')}</>}</BigButton>
                      {isChanged(inHand) && <BigButton size="sm" variant="secondary" onClick={() => putBack(inHand)}><Undo2 size={14} /> {t('Put back')}</BigButton>}
                    </div>
                  </>
                ) : <p className="text-xs text-gray-500 dark:text-gray-400">{t('Tap a box to change its letter, cut it in two or leave it out.')}</p>}
              </div>
              {review.missing.length > 0 && (
                <div>
                  <p className="text-[11px] font-medium text-gray-500 dark:text-gray-400">{t('Not found on the sheet')}</p>
                  <p className="mt-1 flex flex-wrap gap-1" data-missing>{review.missing.slice(0, 60).map(m => <span key={m.at} className="min-w-[1.5rem] px-1 h-6 rounded border border-dashed border-amber-400 text-sm leading-6 text-center text-amber-800 dark:text-amber-300">{m.letter}</span>)}</p>
                </div>
              )}
              {(replacing > 0 || (others > 0 && !current.columns)) && <div className="rounded-lg border border-gray-200 dark:border-gray-700 p-2.5 space-y-2" data-takes>
                {replacing > 0 && <><p className="text-xs font-medium text-gray-800 dark:text-gray-100">{t(replacing === 1 ? '1 of these letters is drawn already' : '{n} of these letters are drawn already', { n: replacing })}</p>
                  <div role="radiogroup" aria-label={t('Letters that are drawn already')} className="space-y-1">{TAKES.map(o => <label key={o.id} className="flex items-start gap-2 min-h-10 [@media(pointer:fine)]:min-h-0 py-0.5 text-xs text-gray-700 dark:text-gray-200"><input type="radio" name="sheet-again" checked={again === o.id} onChange={() => setAgain(o.id)} className="mt-0.5 text-brand-600 accent-brand-600" /><span><span className="font-medium">{t(o.name)}</span><span className="block text-[11px] text-gray-500 dark:text-gray-400">{t(o.about)}</span></span></label>)}</div></>}
                {others > 0 && !current.columns && <Tick checked={takes} onChange={setTakes}>{t(others === 1 ? 'Keep the letter that is on the sheet again as a version' : 'Keep the {n} letters that are on the sheet again as versions', { n: others })}</Tick>}
              </div>}
              <BigButton size="sm" variant="secondary" aria-pressed={side} onClick={() => setSide(v => !v)}><Eye size={14} /> {side ? t('Show the boxes') : t('Show the picture as it came')}</BigButton>
              <Note tone="plain">{current.columns ? t('The boxes take the letters in reading order. Drag a box onto the one it belongs to; cut one that holds two. A box that is no letter: leave it out, and the ones after it move up.') : t('Drag a box onto another to join them (the dot of an i, a part that stands by itself). Drag a green line to move a row’s baseline. Amber boxes are the ones to check.')}</Note>
              {(colOps.length > 0 || edits !== NO_EDITS) && (colOps.length > 0 || edits.merges.length > 0 || Object.keys(edits.splits).length > 0 || edits.out.length > 0 || Object.keys(edits.typed).length > 0 || Object.keys(edits.bases).length > 0) && <BigButton size="sm" variant="secondary" onClick={() => { setEdits(NO_EDITS); setColOps([]); setSel(null); }}><Undo2 size={14} /> {t('Undo all my changes')}</BigButton>}
            </>
          ) : pull ? (
            <Step n={3} title={t('Pull the page square')}>
              <Note tone="plain">{t('Put the four rings on the four corners of the paper. What lies between them is pulled square.')}</Note>
              <div className="flex flex-wrap gap-1.5 pt-2"><BigButton size="sm" onClick={() => { setCorners(pull); setPull(null); }} disabled={!cornersFit(pull)}>{t('Use these corners')}</BigButton><BigButton size="sm" variant="secondary" onClick={() => setPull(null)}>{t('Cancel')}</BigButton></div>
            </Step>
          ) : (
            <>
              {!image && <Step title={t('What is on your page?')} hint={fingerOnly() ? t('Pick what is written on it, then the picture.') : t('Drop the picture on what is written on it, or press one and pick the file.')}>
                <div className="grid grid-cols-2 gap-1.5" data-zones>{[...presets, { id: 'else', label: 'Anything else', text: null }].map(p => <button type="button" key={p.id} data-zone={p.id} onClick={() => { zone.current = p.text; fileRef.current?.click(); }} onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); setAim(p.id); }} onDragLeave={() => setAim(null)} onDrop={(e) => { e.preventDefault(); e.stopPropagation(); setAim(null); setOver(false); load(e.dataTransfer.files?.[0], p.text); }}
                  className={cn('min-h-12 rounded-lg border-2 border-dashed px-2 text-xs font-medium', aim === p.id ? 'border-brand-500 bg-brand-50 dark:bg-brand-950/40 text-brand-800 dark:text-brand-200' : 'border-gray-300 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:border-brand-400')}>{t(p.label)}</button>)}</div>
                <BigButton size="sm" variant="secondary" className="[@media(pointer:fine)]:hidden mt-2" onClick={() => camRef.current?.click()}><Camera size={14} /> {t('Take a photo of the page')}</BigButton>
              </Step>}
              {verdict && <Note>{t('This does not look like a sheet filled in as typed.')} {t(verdict)}</Note>}
              {quality?.reason && <Note>{t('This picture may trace badly.')} {t(quality.reason)}</Note>}
              <Step n={1} title={t('What is written on the sheet?')} hint={t('Type or paste the letters as they stand on it, row by row. One line of text for each row keeps a slip inside its row.')}>
                <textarea rows={3} value={text} onChange={(e) => setText(e.target.value)} dir="auto" aria-label={t('The letters on the sheet, in order')} placeholder={t('For example: a b c d e f')} className={cn(fieldCls, 'text-base leading-relaxed min-h-[4.5rem]')} />
                <div className="flex flex-wrap gap-1.5 pt-1" role="group" aria-label={t('Quick texts')}>
                  {presets.map(p => <button type="button" key={p.id} onClick={() => addPreset(p)} className="min-h-10 [@media(pointer:fine)]:min-h-8 px-2.5 rounded-full border border-gray-200 dark:border-gray-700 text-xs text-gray-700 dark:text-gray-200 hover:border-brand-400 hover:text-brand-700 dark:hover:text-brand-300">{t(p.label)}</button>)}
                  {lastText && lastText !== text && <button type="button" onClick={() => setText(lastText)} className="min-h-10 [@media(pointer:fine)]:min-h-8 px-2.5 rounded-full border border-gray-200 dark:border-gray-700 text-xs text-gray-700 dark:text-gray-200 hover:border-brand-400">{t('As the last sheet')}</button>}
                  {text && <button type="button" onClick={() => setText('')} className="min-h-10 [@media(pointer:fine)]:min-h-8 px-2.5 rounded-full text-xs text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-100">{t('Clear')}</button>}
                </div>
                {typed.loose && <p className="text-[11px] text-amber-700 dark:text-amber-400">{t('A mark typed straight after a letter counts as a box of its own.')}</p>}
              </Step>
              <Step n={2} title={t('Reading order')}>
                <div className="space-y-1 [&_button]:min-h-10 [@media(pointer:fine)]:[&_button]:min-h-7">
                  <Segmented size="xs" ariaLabel={t('Rows')} options={dirOptions.slice(0, 2)} value={direction} onChange={setDirection} />
                  <Segmented size="xs" ariaLabel={t('Columns')} options={dirOptions.slice(2)} value={direction} onChange={setDirection} />
                </div>
                {!vertical && <Tick checked={square} onChange={setSquare}>{t('Square characters in parts (Chinese, Japanese, Korean)')}</Tick>}
              </Step>
              <Step n={3} title={t('Ink and paper')} hint={image ? null : t('Sliders for a pale or uneven scan: they show their work once a picture is chosen.')}>
                <Tick checked={auto} onChange={(v) => { setAuto(v); if (!v && prep) setLevel(sliderLevel(prep.level, prep.weight)); }}>{t('Find the ink automatically')}</Tick>
                <Slide label={t('Ink and paper')} value={auto && prep ? sliderLevel(prep.level, prep.weight) : level} min={5} max={250} onChange={(v) => { setAuto(false); setLevel(v); }} />
                <Slide label={t('Ink weight')} value={weight} min={-60} max={60} onChange={setWeight} show={weight > 0 ? `+${weight}` : weight} />
                <Tick checked={straight} onChange={setStraight}>{prep?.angle ? t('Straighten the page (it was turned {d}°)', { d: Math.abs(prep.angle).toFixed(1) }) : t('Straighten the page')}</Tick>
                <div className="flex flex-wrap gap-1.5 py-1"><BigButton size="sm" variant="secondary" onClick={() => setPull(corners || cornersOf(image.width, image.height))} disabled={!image}>{corners ? t('Move the corners') : t('Pull the corners square')}</BigButton>{corners && <BigButton size="sm" variant="secondary" onClick={() => setCorners(null)}>{t('Corners as they were')}</BigButton>}</div>
                <Tick checked={rules} onChange={setRules}>{t('Take ruled lines out')}</Tick>
                <Tick checked={invert} onChange={setInvert}>{t('Light letters on a dark ground')}</Tick>
                <label className="flex items-center gap-2 min-h-10 text-xs text-gray-700 dark:text-gray-200">
                  <span className="flex-1">{t('Font units for one pixel (empty: fit to the font’s lines)')}</span>
                  <input type="number" min={0.01} step={0.1} value={upp} onChange={(e) => setUpp(e.target.value)} aria-label={t('Units per pixel')} className={cn(fieldCls, 'w-20 h-9')} />
                </label>
              </Step>
              {image && <BigButton size="sm" variant="secondary" onClick={() => fileRef.current?.click()}><ImagePlus size={14} /> {t('Another picture')}</BigButton>}
            </>
          )}
        </div>
      </div>
      <input ref={fileRef} type="file" accept={`image/*,${PDF_ACCEPT}`} className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; const said = zone.current; zone.current = null; if (f) load(f, said); }} onCancel={() => { zone.current = null; }} />
      <input ref={camRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) load(f); }} />
    </TraceShell>
  );
};

export default TraceSheetDialog;
